import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign up | Twiggy Genie" };

export default function SignupPage() {
  return (
    <main className="page narrow">
      <AuthForm mode="signup" />
    </main>
  );
}
