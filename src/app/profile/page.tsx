import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { currentUser } from "@/lib/current-user";
import { ProfileForm } from "./profile-form";
import { McpTokenCard } from "./mcp-token-card";

export const metadata: Metadata = { title: "Profile | Twiggy Genie" };

export default function ProfilePage() {
  return (
    <main className="page narrow">
      <Suspense fallback={<div className="card">Loading your profile...</div>}>
        <Profile />
      </Suspense>
    </main>
  );
}

async function Profile() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <>
      <ProfileForm user={user} />
      <McpTokenCard />
    </>
  );
}
