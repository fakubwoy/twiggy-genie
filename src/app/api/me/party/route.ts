import { getDb } from "@/db/client";
import { getParty } from "@/domain/party";
import { json, requireUser, route } from "@/lib/http";

// Who is sharing the current cart (group order), for the side panel.
export const GET = route(async (request: Request) => json(await getParty(getDb(), await requireUser(request))));
