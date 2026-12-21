import { getDb } from "@/db/client";
import { getCart } from "@/domain/cart";
import { json, requireUser, route } from "@/lib/http";

export const GET = route(async (request: Request) => json(await getCart(getDb(), await requireUser(request))));
