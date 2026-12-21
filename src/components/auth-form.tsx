"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sendJson } from "@/lib/api-client";
import { Chai, Handi, Samosa } from "./food-art";
import { ProfileFields, profileBody, type ProfileValues } from "./profile-fields";

const EMPTY_PROFILE: ProfileValues = { name: "", city: "Bengaluru", address: "", diet: "veg", allergens: [], budget: "" };

/** Sign-in and sign-up share one form; sign-up adds the profile fields. */
export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await sendJson("/api/auth/login", { email, password });
      else await sendJson("/api/auth/signup", { email, password, ...profileBody(profile) });
      // Carry a craving typed on the landing page (?craving=...) through to the chat.
      const craving = new URLSearchParams(window.location.search).get("craving");
      router.push(craving ? `/?craving=${encodeURIComponent(craving)}` : "/");
      router.refresh(); // the header is a server component; refresh so it shows the user
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <div className="card-head">
        <div>
          <h1>{mode === "login" ? "Welcome back" : "Pull up a chair"}</h1>
          <p className="hint">
            {mode === "login" ? "Your table is ready. Sign in to order with Genie." : "Tell us your food rules once. Genie follows them every time."}
          </p>
        </div>
        {mode === "login" ? (
          <Chai size={72} />
        ) : (
          <span className="head-scene" aria-hidden>
            <Samosa size={40} />
            <Handi size={72} />
          </span>
        )}
      </div>
      <label className="field">
        <span>Email</span>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </label>
      <label className="field">
        <span>Password</span>
        <input
          type="password"
          required
          minLength={mode === "signup" ? 8 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
        />
      </label>
      {mode === "signup" && <ProfileFields values={profile} onChange={setProfile} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button" disabled={busy}>
        {busy ? <span className="spinner" aria-label="Please wait" /> : mode === "login" ? "Sign in" : "Create account"}
      </button>
      {mode === "login" && (
        // The demo account is public (it is in the README), so reviewers can get in with one click.
        <button
          type="button"
          className="button ghost"
          onClick={() => {
            setEmail("demo@twiggy-genie.test");
            setPassword("genie-demo-2026");
          }}
        >
          Fill in the demo account
        </button>
      )}
      <p className="hint center">
        {mode === "login" ? (
          <>
            New here? <Link href="/signup">Create an account</Link>
          </>
        ) : (
          <>
            Have an account? <Link href="/login">Sign in</Link>
          </>
        )}
      </p>
    </form>
  );
}
