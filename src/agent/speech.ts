import { HttpError } from "@/lib/http";

/**
 * Speech to text through Groq. The browser only records, so voice works in
 * every browser; the ones with built-in speech recognition are few.
 *
 * whisper-large-v3 and not the cheaper turbo: on test recordings turbo garbled
 * Hinglish and invented words out of silence. Groq bills at least 10 seconds
 * per file at $0.111 an hour, so one recording costs about $0.0003.
 */
const URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3";

// The prompt shows the model the style we want: dish names, and Hinglish in
// Latin letters. It leaves out any "yes, order it", so unclear audio is not
// nudged towards a yes.
const STYLE =
  "Food order in Indian English or Hinglish: Jain thali, paneer tikka, butter chicken, biryani, schezwan rice, peanut allergy. Mujhe do plate dosa chahiye, teen sau ke andar, zyada teekha nahi.";

// What browsers record: WebM in Chrome, Edge and Brave, Ogg or WebM in Firefox, MP4 in Safari.
const EXTENSION: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" };
export const MAX_AUDIO_BYTES = 2_000_000; // a 30 second recording is well under 1 MB

interface Transcription {
  segments?: { text: string; no_speech_prob: number }[];
}

/**
 * Whisper writes "Thank you." when nobody speaks; it also reports how likely it
 * is that there was no speech. On test recordings silence scored above 0.9 and a
 * quiet "nahi, rehne do" 0.6, so the line sits between them.
 */
export function spokenText(t: Transcription): string {
  return (t.segments ?? [])
    .filter((s) => s.no_speech_prob < 0.8)
    .map((s) => s.text)
    .join("")
    .trim();
}

export async function transcribe(audio: ArrayBuffer, contentType: string, apiKey = process.env.GROQ_API_KEY): Promise<string> {
  const type = contentType.split(";")[0].trim().toLowerCase(); // "audio/webm;codecs=opus" -> "audio/webm"
  const extension = EXTENSION[type];
  if (!extension) throw new HttpError(415, "Send WebM, Ogg or MP4 audio.");
  if (audio.byteLength === 0) throw new HttpError(400, "The recording is empty.");
  if (audio.byteLength > MAX_AUDIO_BYTES) throw new HttpError(413, "The recording is too long.");
  if (!apiKey) throw new HttpError(503, "Voice input is not set up on this server. Please type instead.");

  const form = new FormData();
  form.set("file", new Blob([audio], { type }), `speech.${extension}`);
  form.set("model", MODEL);
  form.set("language", "en"); // keeps Hinglish in Latin letters, which the yes check and search understand
  form.set("prompt", STYLE);
  form.set("response_format", "verbose_json"); // includes no_speech_prob
  const res = await fetch(URL, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(15_000),
  }).catch((err) => {
    console.error("speech:", err);
    return null;
  });
  if (!res?.ok) {
    if (res) console.error("speech:", res.status, (await res.text()).slice(0, 300));
    throw new HttpError(502, "I could not write that down just now. Please try again or type it.");
  }
  return spokenText(await res.json());
}
