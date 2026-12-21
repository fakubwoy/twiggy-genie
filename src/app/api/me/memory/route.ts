import { getDb } from "@/db/client";
import { listNotes, usuals } from "@/domain/memory";
import { json, requireUser, route } from "@/lib/http";

// What Genie remembers about the signed-in user: saved notes and usual orders.
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const db = getDb();
  return json({ notes: await listNotes(db, user), usuals: await usuals(db, user) });
});
