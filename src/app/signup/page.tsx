import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign up" };

export default function SignupPage() {
  return (
    <main id="main" className="page narrow">
      <AuthForm mode="signup" />
    </main>
  );
}
