"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Glyph } from "../icons";

// The browser's speech recognition (Chrome, Edge, Safari). TypeScript's DOM types do not include it yet.
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** What to tell the user, by the browser's error code. "aborted" is not here: that is the user stopping it. */
const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it for this site in your browser's address bar, then try again.",
  "audio-capture": "No microphone was found. Check that one is connected and not in use by another app.",
  "no-speech": "I did not hear anything. Tap the microphone and try again.",
  // Brave and some other Chromium browsers have the button's API but not the speech service behind it.
  network: "This browser could not reach its speech service. Voice works in Chrome, Edge and Safari; here, please type instead.",
  "service-not-allowed": "This browser has speech recognition switched off. Voice works in Chrome, Edge and Safari; here, please type instead.",
};

/**
 * Speak instead of typing. The words land in the message box and are NOT sent
 * automatically: speech recognition mishears, and a misheard "yes" must never
 * place an order, so the user always reads and sends the text themselves.
 * Hidden in browsers without speech recognition (Firefox).
 */
export function MicButton({
  disabled,
  onText,
  onProblem,
}: {
  disabled: boolean;
  onText: (text: string) => void;
  /** Called with a message when listening fails, and with null when it starts again. */
  onProblem: (message: string | null) => void;
}) {
  // False on the server and during hydration, then the real answer in the browser.
  const supported = useSyncExternalStore(
    () => () => {},
    () => recognitionClass() !== undefined,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);

  // Sending a message ends the listening, and so does leaving the chat. abort()
  // drops what is still being heard, so sent words do not come back into the box.
  useEffect(() => {
    if (disabled) recognition.current?.abort();
    return () => recognition.current?.abort();
  }, [disabled]);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Speech = recognitionClass();
    if (!Speech) return;
    const r = new Speech();
    r.lang = "en-IN"; // Indian English; it also copes with Hinglish in Latin letters
    r.interimResults = true; // show words as they are heard
    r.continuous = true; // keep listening through pauses; the user taps to stop
    r.onresult = (e) => onText(Array.from(e.results, (result) => result[0].transcript).join(" ").replace(/\s+/g, " ").trim());
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      if (e.error !== "aborted") onProblem(PROBLEMS[e.error] ?? `Voice input stopped (${e.error}). Please type instead.`);
    }; // the browser always calls onend after this
    recognition.current = r;
    onProblem(null);
    setListening(true);
    r.start();
  }

  return (
    <button
      type="button"
      className={`mic ${listening ? "listening" : ""}`}
      onClick={toggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? "Stop listening" : "Speak your order"}
      title={listening ? "Listening... tap to stop" : "Speak your order"}
    >
      <Glyph name="mic" size={18} />
    </button>
  );
}
