"use client";

import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import { Glyph } from "../icons";

export type VoiceState = "idle" | "listening" | "writing";

const MAX_SECONDS = 30; // stops a forgotten recording
const LIVE_EVERY_MS = 1500; // how often the words so far are written down while you speak
const SPEECH_LEVEL = 0.01; // loudness (0 to 1) that counts as somebody talking

function microphoneProblem(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError") return "The microphone is blocked. Allow it for this site in your browser's settings, then try again.";
  if (name === "NotFoundError") return "No microphone was found. Check that one is connected.";
  return "The microphone could not be started. Check that no other app is using it.";
}

/** Sends a recording to the server. Throws with a message for the user. */
async function writeDown(audio: Blob): Promise<string> {
  const res = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": audio.type }, body: audio }).catch(() => {
    throw new Error("I could not reach the server. Please try again.");
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message ?? "I could not write that down. Please try again or type it.");
  return data.text;
}

/** Tells whether somebody has spoken since the last time it was asked, so silence is not sent (or paid for). */
function speechMeter(stream: MediaStream) {
  const context = new AudioContext();
  context.resume().catch(() => {}); // it fails only when the recording ends first
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let heard = false;
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    if (loudness > SPEECH_LEVEL) heard = true;
  }, 100);
  return {
    heardSpeech() {
      // A browser may keep the meter paused (Firefox does at times). Then it reads
      // silence, so assume speech rather than never showing any words.
      const answer = heard || context.state !== "running";
      heard = false;
      return answer;
    },
    close() {
      clearInterval(timer);
      void context.close();
    },
  };
}

/**
 * Speak instead of typing. While you talk, the recording so far is sent to the
 * server (src/agent/speech.ts) every moment and the words appear in the message
 * box; the whole recording is written down once more at the end, because later
 * words often correct earlier ones. This needs no speech recognition from the
 * browser. Nothing is sent to Genie automatically: a misheard "yes" must never
 * place an order, so the user always reads and sends the text themselves.
 */
export function MicButton({
  state,
  disabled,
  onState,
  onText,
  onProblem,
}: {
  /** Owned by the chat. Setting it to "idle" from there (the user starts typing) drops the recording. */
  state: VoiceState;
  disabled: boolean;
  onState: (state: VoiceState) => void;
  /** Everything heard in this recording so far, replacing the text of the call before. */
  onText: (text: string) => void;
  /** A message when something went wrong, or null when a new recording starts. */
  onProblem: (message: string | null) => void;
}) {
  // False on the server and during hydration, then the real answer in the browser.
  // Browsers offer the microphone only on https (and localhost).
  const supported = useSyncExternalStore(
    () => () => {},
    () => typeof MediaRecorder !== "undefined" && navigator.mediaDevices !== undefined,
    () => false,
  );
  const recorder = useRef<MediaRecorder | null>(null);
  const starting = useRef(false); // true while the browser asks for permission
  // Counts recordings. Dropping one raises it, and whatever that recording
  // still delivers is then ignored.
  const current = useRef(0);

  function drop() {
    current.current++;
    if (recorder.current?.state === "recording") recorder.current.stop();
  }
  // Sending a message, or typing, ends the listening. So does leaving the chat.
  const goIdle = useEffectEvent(() => onState("idle"));
  useEffect(() => {
    if (disabled) goIdle();
    if (disabled || state === "idle") drop();
  }, [disabled, state]);
  useEffect(() => drop, []);

  if (!supported) return null;

  async function start() {
    if (starting.current) return;
    starting.current = true;
    const id = ++current.current;
    const wanted = () => id === current.current;
    onProblem(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream.getTracks().forEach((t) => t.stop()); // turns the browser's recording light off
      if (!wanted()) return release();

      const rec = new MediaRecorder(stream);
      const meter = speechMeter(stream);
      const limit = setTimeout(() => rec.stop(), MAX_SECONDS * 1000);
      const parts: Blob[] = [];
      // Firefox names the audio type only on the data, not on the recorder.
      const soFar = () => new Blob(parts, { type: parts[0]?.type });
      let shown = ""; // the words in the box from this recording
      let asking = false; // one live request at a time, so answers cannot overtake each other
      let ended = false;

      rec.ondataavailable = async (e) => {
        parts.push(e.data);
        if (ended || asking || !wanted() || rec.state !== "recording" || !meter.heardSpeech()) return;
        asking = true;
        // A failed live update is not worth a message: the next one, or the final one, makes up for it.
        const text = await writeDown(soFar()).catch(() => "");
        asking = false;
        if (text && !ended && wanted()) onText((shown = text));
      };
      rec.onstop = async () => {
        ended = true;
        clearTimeout(limit);
        meter.close();
        release();
        if (!wanted()) return;
        onState("writing");
        try {
          const text = await writeDown(soFar());
          if (!wanted()) return;
          if (text) onText(text);
          else if (!shown) onProblem("I did not hear anything. Tap the microphone and try again.");
        } catch (err) {
          if (wanted() && !shown) onProblem((err as Error).message);
        }
        if (wanted()) onState("idle");
      };

      rec.start(LIVE_EVERY_MS); // hands over a piece of audio this often
      recorder.current = rec;
      onState("listening");
    } catch (err) {
      onProblem(microphoneProblem(err));
    } finally {
      starting.current = false;
    }
  }

  const label = { idle: "Speak your order", listening: "Stop listening", writing: "Writing it down" }[state];
  return (
    <button
      type="button"
      className={`mic ${state}`}
      onClick={() => (state === "listening" ? recorder.current?.stop() : start())}
      disabled={disabled || state === "writing"}
      aria-label={label}
      title={label}
    >
      {state === "writing" ? <span className="spinner" aria-hidden /> : <Glyph name="mic" size={18} />}
    </button>
  );
}
