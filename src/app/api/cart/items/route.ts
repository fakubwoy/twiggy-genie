import { getDb } from "@/db/client";
import { addToCart } from "@/domain/cart";
import { addToCartInput, toAddToCart } from "@/domain/inputs";
import { json, readJson, requireUser, route } from "@/lib/http";

// POST /api/cart/items {"dish_id":"D0001","quantity":1,"mode":"add"}
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  const input = await readJson(request, addToCartInput);
  return json(await addToCart(getDb(), user, toAddToCart(input)));
});
