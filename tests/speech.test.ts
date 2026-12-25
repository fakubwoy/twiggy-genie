import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_AUDIO_BYTES, spokenText, transcribe } from "@/agent/speech";
import { HttpError } from "@/lib/http";

afterEach(() => vi.unstubAllGlobals());
const audio = new Uint8Array([1, 2, 3]).buffer;

async function status(promise: Promise<unknown>) {
  const err = await promise.then(() => null, (e: unknown) => e);
  return err instanceof HttpError ? err.status : err;
}

describe("speech to text", () => {
  it("drops what the model writes when nobody spoke", () => {
    expect(spokenText({ segments: [{ text: " Thank you.", no_speech_prob: 0.95 }] })).toBe("");
    expect(spokenText({ segments: [{ text: " two dosas", no_speech_prob: 0.01 }, { text: " you", no_speech_prob: 0.9 }] })).toBe("two dosas");
    expect(spokenText({})).toBe("");
  });

  it("sends the recording with a matching file name and returns the words", async () => {
    let form: FormData | undefined;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      form = init.body as FormData;
      return Response.json({ segments: [{ text: " haan, order kar do", no_speech_prob: 0.02 }] });
    });
    expect(await transcribe(audio, "audio/mp4;codecs=mp4a.40.2", "key")).toBe("haan, order kar do");
    expect((form!.get("file") as File).name).toBe("speech.mp4");
  });

  it("refuses other files, empty or huge recordings and a missing key before calling Groq", async () => {
    vi.stubGlobal("fetch", () => {
      throw new Error("must not be called");
    });
    expect(await status(transcribe(audio, "text/html", "key"))).toBe(415);
    expect(await status(transcribe(new ArrayBuffer(0), "audio/webm", "key"))).toBe(400);
    expect(await status(transcribe(new ArrayBuffer(MAX_AUDIO_BYTES + 1), "audio/webm", "key"))).toBe(413);
    expect(await status(transcribe(audio, "audio/webm", ""))).toBe(503);
  });

  it("gives a plain message when Groq fails", async () => {
    vi.stubGlobal("fetch", async () => new Response("rate limited", { status: 429 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await status(transcribe(audio, "audio/webm", "key"))).toBe(502);
  });
});
