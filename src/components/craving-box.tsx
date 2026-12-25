"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { sendJson } from "@/lib/api-client";
import { leaveFirstMessage } from "@/lib/first-message";
import { Chilli, Curry, Handi, Jamun } from "./food-art";
import { SendIcon } from "./icons";

// Guests start in Bengaluru, and each of these can be ordered there on every diet.
const IDEAS = [
  { text: "Something spicy under 300", Art: Chilli },
  { text: "Paneer for two", Art: Curry },
  { text: "A good dessert", Art: Jamun },
  { text: "Surprise me", Art: Handi },
];

const DIETS = [
  { value: "nonveg", label: "Everything" },
  { value: "eggetarian", label: "Veg and egg" },
  { value: "veg", label: "Veg" },
  { value: "jain", label: "Jain" },
] as const;

/**
 * The landing page is the chat's first message: say what you want and you are
 * talking to Genie, with a guest account made on the way. Diet is asked here
 * because it is the one rule Genie should never have to guess.
 */
export function CravingBox() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [diet, setDiet] = useState<(typeof DIETS)[number]["value"]>("nonveg");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(craving: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendJson("/api/auth/guest", { diet });
      leaveFirstMessage(craving);
      router.refresh(); // the same page now renders the chat, because there is a session
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="craving">
      <form
        className="craving-box"
        onSubmit={(e) => {
          e.preventDefault();
          start(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={200}
          placeholder="What are you in the mood for?"
          aria-label="What are you in the mood for?"
        />
        <button className="send" aria-label="Tell Genie" disabled={busy}>
          {busy ? <span className="spinner" /> : <SendIcon />}
        </button>
      </form>
      <fieldset className="craving-diet">
        <legend>I eat</legend>
        {DIETS.map((d) => (
          <label key={d.value} className="chip">
            <input type="radio" name="diet" checked={diet === d.value} onChange={() => setDiet(d.value)} />
            <span>{d.label}</span>
          </label>
        ))}
      </fieldset>
      <div className="suggestions">
        {IDEAS.map(({ text: idea, Art }, i) => (
          <button key={idea} className="chip-button" style={{ "--i": i } as React.CSSProperties} onClick={() => start(idea)} disabled={busy}>
            <Art size={22} />
            {idea}
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
