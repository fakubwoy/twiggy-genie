"use client";

import { useRouter } from "next/navigation";
import { sendJson } from "@/lib/api-client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="link-button"
      onClick={async () => {
        await sendJson("/api/auth/logout", {});
        router.push("/login");
        router.refresh(); // re-render server components so the header forgets the user
      }}
    >
      Sign out
    </button>
  );
}
