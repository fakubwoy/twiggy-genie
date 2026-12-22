import { describeMoment, weatherFor } from "@/domain/moment";
import { json, requireUser, route } from "@/lib/http";

// Time of day and weather in the user's city, with a few fitting ideas for the empty chat.
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  return json(describeMoment(user.city, await weatherFor(user.city), new Date()));
});
