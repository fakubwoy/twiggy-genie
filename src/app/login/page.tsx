import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { currentUser } from "@/lib/current-user";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main id="main" className="page narrow auth">
      <AuthForm mode="login" />
      <Suspense>
        <SignedInGoesHome />
      </Suspense>
    </main>
  );
}

/** Someone already signed in has no use for this page: send them to the chat. */
async function SignedInGoesHome() {
  if (await currentUser()) redirect("/");
  return null;
}
