"use client";

import { useRouter } from "next/navigation";
import { leaveFirstMessage } from "@/lib/first-message";

/**
 * Asks Genie for the same dishes instead of copying the old order. Prices, the
 * profile or the restaurant's opening may have changed since, and this way the
 * usual checks, the bill and the yes all happen again.
 */
export function OrderAgain({ restaurant, items }: { restaurant: string; items: { name: string; quantity: number }[] }) {
  const router = useRouter();
  const dishes = items.map((i) => `${i.quantity} ${i.name}`).join(", ");
  return (
    <button
      className="button small ghost"
      onClick={() => {
        leaveFirstMessage(`Order again from ${restaurant}: ${dishes}`);
        router.push("/");
      }}
    >
      Order again<span className="sr-only"> from {restaurant}</span>
    </button>
  );
}
