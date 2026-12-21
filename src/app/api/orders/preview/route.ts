import { getDb } from "@/db/client";
import { previewOrder } from "@/domain/checkout";
import { json, requireUser, route } from "@/lib/http";

export const POST = route(async (request: Request) => json(await previewOrder(getDb(), await requireUser(request))));
