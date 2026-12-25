"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Glyph } from "../icons";

export type VoiceState = "idle" | "listening" | "writing";

const MAX_SECONDS = 30; // stops a forgotten recording

function microphoneProblem(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError") return "The microphone is blocked. Allow it for this site in your browser's settings, then try again.";
  if (name === "NotFoundError") return "No microphone was found. Check that one is connected.";
  return "The microphone could not be started. Check that no other app is using it.";
}

/**
 * Speak instead of typing: tap to record, tap again to stop. The server turns
 * the recording into text (src/agent/speech.ts), so this needs no speech
 * recognition from the browser. The words land in the message box and are NOT
 * sent automatically: a misheard "yes" must never place an order, so the user
 * always reads and sends the text themselves.
 */
export function MicButton({
  state,
  disabled,
  onState,
  onText,
  onProblem,
}: {
  state: VoiceState;
  disabled: boolean;
  onState: (state: VoiceState) => void;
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
  // Counts recordings. Sending a message or leaving the chat raises it, and
  // whatever an older recording still delivers is then thrown away.
  const current = useRef(0);

  useEffect(() => {
    const drop = () => {
      current.current++;
      if (recorder.current?.state === "recording") recorder.current.stop();
      onState("idle");
    };
    if (disabled) drop();
    return drop;
  }, [disabled, onState]);

  if (!supported) return null;

  async function start() {
    if (starting.current) return;
    starting.current = true;
    const id = ++current.current;
    onProblem(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream.getTracks().forEach((t) => t.stop()); // turns the browser's recording light off
      if (id !== current.current) return release();
      const rec = new MediaRecorder(stream);
      const parts: Blob[] = [];
      const limit = setTimeout(() => rec.stop(), MAX_SECONDS * 1000);
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = () => {
        clearTimeout(limit);
        release();
        // Firefox names the audio type only on the data, not on the recorder.
        if (id === current.current) write(id, new Blob(parts, { type: parts[0]?.type }));
      };
      rec.start();
      recorder.current = rec;
      onState("listening");
    } catch (err) {
      onProblem(microphoneProblem(err));
    } finally {
      starting.current = false;
    }
  }

  async function write(id: number, audio: Blob) {
    onState("writing");
    try {
      const res = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": audio.type }, body: audio });
      const data = await res.json().catch(() => ({}));
      if (id !== current.current) return;
      if (!res.ok) onProblem(data.error?.message ?? "I could not write that down. Please try again or type it.");
      else if (data.text) onText(data.text);
      else onProblem("I did not hear anything. Tap the microphone and try again.");
    } catch {
      if (id === current.current) onProblem("I could not reach the server. Please try again.");
    }
    if (id === current.current) onState("idle");
  }

  const label = { idle: "Speak your order", listening: "Stop and write it down", writing: "Writing it down" }[state];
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
