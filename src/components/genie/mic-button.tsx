"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Glyph } from "../icons";

// The browser's speech recognition (Chrome, Edge, Safari). TypeScript's DOM types do not include it yet.
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/**
 * Speak instead of typing. The words land in the message box and are NOT sent
 * automatically: speech recognition mishears, and a misheard "yes" must never
 * place an order, so the user always reads and sends the text themselves.
 * Hidden in browsers without speech recognition (Firefox).
 */
export function MicButton({ disabled, onText }: { disabled: boolean; onText: (text: string) => void }) {
  // False on the server and during hydration, then the real answer in the browser.
  const supported = useSyncExternalStore(
    () => () => {},
    () => recognitionClass() !== undefined,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);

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
    r.continuous = false; // stop by itself after a pause
    r.onresult = (e) => onText(Array.from(e.results, (result) => result[0].transcript).join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false); // for example the microphone permission was refused
    recognition.current = r;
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
