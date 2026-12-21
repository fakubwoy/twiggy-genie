import { getDb } from "@/db/client";
import { profilePatch, updateProfile } from "@/domain/users";
import { json, readJson, requireUser, route } from "@/lib/http";
import { publicUser } from "@/lib/user-view";

export const GET = route(async (request: Request) => json({ user: publicUser(await requireUser(request)) }));

// Partial update: the profile page sends the whole form, an API client can send one field.
export const PATCH = route(async (request: Request) => {
  const user = await requireUser(request);
  const input = await readJson(request, profilePatch);
  return json({ user: publicUser(await updateProfile(getDb(), user.id, input)) });
});
