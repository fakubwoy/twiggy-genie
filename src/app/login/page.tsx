import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign in | Twiggy Genie" };

export default function LoginPage() {
  return (
    <main className="page narrow auth">
      <AuthForm mode="login" />
    </main>
  );
}
