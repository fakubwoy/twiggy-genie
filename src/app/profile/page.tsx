import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { currentUser } from "@/lib/current-user";
import { SITE_URL } from "@/lib/site";
import { ProfileForm } from "./profile-form";
import { McpTokenCard } from "./mcp-token-card";
import { MemoryCard } from "./memory-card";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <main id="main" className="page narrow">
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
      <MemoryCard />
      <McpTokenCard url={`${SITE_URL}/mcp`} />
    </>
  );
}
