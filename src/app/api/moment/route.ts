import { getDb } from "@/db/client";
import { orderableDishNames } from "@/domain/catalog";
import { describeMoment, fittingIdeas, weatherFor } from "@/domain/moment";
import { json, requireUser, route } from "@/lib/http";

// Time of day and weather in the user's city, with a few ideas for the empty chat that this user can really order.
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const [weather, dishes] = await Promise.all([weatherFor(user.city), orderableDishNames(getDb(), user)]);
  const { ideas, ...moment } = describeMoment(user.city, weather, new Date());
  return json({ ...moment, ideas: fittingIdeas(ideas, dishes) });
});
