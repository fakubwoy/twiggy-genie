import { MAX_AUDIO_BYTES, transcribe } from "@/agent/speech";
import { HttpError, json, requireUser, route } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// POST /api/transcribe with a short recording as the body. Answers {"text": "..."}.
// The audio is passed on to Groq and not stored here.
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  // Each request costs money. Live text sends about one every 1.5 seconds of
  // speech, so these allow roughly ten long recordings in five minutes.
  rateLimit(`voice:burst:${user.id}`, 200, 5 * 60_000);
  rateLimit(`voice:address:${clientIp(request)}`, 2000, 24 * 60 * 60_000);
  if (Number(request.headers.get("content-length")) > MAX_AUDIO_BYTES) throw new HttpError(413, "The recording is too long.");
  const text = await transcribe(await request.arrayBuffer(), request.headers.get("content-type") ?? "");
  return json({ text });
});
