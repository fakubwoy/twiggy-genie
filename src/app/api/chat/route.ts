import { randomUUID } from "node:crypto";
import { z } from "zod";
import { loadHistory, runGenieTurn, type GenieEvent } from "@/agent/genie";
import { toTranscript } from "@/agent/transcript";
import { getDb } from "@/db/client";
import { json, readJson, requireUser, route } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// One Genie turn can take several model calls; allow up to a minute on serverless hosts.
export const maxDuration = 60;

const body = z.object({
  conversation_id: z.uuid().optional(),
  message: z.string().trim().min(1).max(1000),
});

/**
 * Sends one message to Genie. The response is a stream of newline-delimited
 * JSON events (text deltas, tool calls, tool results, done), so the browser
 * can show the answer and the tool trace as they happen.
 */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  // Every message costs model calls, so cap them per user: a burst limit and a daily one.
  rateLimit(`chat:burst:${user.id}`, 20, 5 * 60_000);
  rateLimit(`chat:day:${user.id}`, 200, 24 * 60 * 60_000);
  // And per address, because anyone can start over with a new guest account.
  rateLimit(`chat:address:${clientIp(request)}`, 600, 24 * 60 * 60_000);
  const input = await readJson(request, body);
  const conversationId = input.conversation_id ?? randomUUID();
  const db = getDb();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: GenieEvent | { type: "conversation"; id: string }) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          open = false; // the browser went away; the turn still finishes and is saved
        }
      };
      emit({ type: "conversation", id: conversationId });
      try {
        await runGenieTurn({ db, user, conversationId, text: input.message, emit });
      } catch (err) {
        console.error(err);
        emit({ type: "error", message: "Genie hit a problem talking to the model. Please try again." });
      }
      if (open) controller.close();
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
});

/** The stored conversation, for showing it again after a reload. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("conversation_id"));
  if (!id.success) return json({ items: [] });
  return json({ items: toTranscript(await loadHistory(getDb(), user.id, id.data)) });
});
