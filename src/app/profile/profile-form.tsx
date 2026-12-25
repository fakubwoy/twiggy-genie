"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProfileFields, profileBody, type ProfileValues } from "@/components/profile-fields";
import { Thali } from "@/components/food-art";
import { Glyph } from "@/components/icons";
import { sendJson } from "@/lib/api-client";
import type { PublicUser } from "@/lib/current-user";

function toValues(user: PublicUser): ProfileValues {
  return {
    name: user.name ?? "",
    city: user.city,
    address: user.address,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.default_budget == null ? "" : String(user.default_budget),
  };
}

export function ProfileForm({ user }: { user: PublicUser }) {
  const router = useRouter();
  const [values, setValues] = useState(() => toValues(user));
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const { user: saved } = await sendJson<{ user: PublicUser }>("/api/me", profileBody(values), "PATCH");
      // Show what the server stored (allergens come back normalised, e.g. "milk" becomes "dairy").
      setValues(toValues(saved));
      setVersion((v) => v + 1); // remount the fields so the free-text allergen box picks up the new list
      setStatus({ ok: true, text: "Saved. Genie uses this from your next message." });
      router.refresh();
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={save}>
      <div className="card-head">
        <div>
          <h1>Your profile</h1>
          <p className="hint">{user.guest ? "A guest account, kept in this browser for 7 days." : `Signed in as ${user.email}`}</p>
        </div>
        <Thali size={72} />
      </div>
      <ProfileFields key={version} values={values} onChange={setValues} />
      {status && !status.ok && (
        <p className="error" role="alert">
          {status.text}
        </p>
      )}
      <div className="preview-actions">
        <button className="button" disabled={busy}>
          {busy ? <span className="spinner" aria-label="Saving" /> : "Save profile"}
        </button>
        {/* key remounts the message so its entrance replays on every save */}
        {status?.ok && (
          <span key={version} className="saved" role="status">
            <Glyph name="check" size={15} /> {status.text}
          </span>
        )}
      </div>
    </form>
  );
}
