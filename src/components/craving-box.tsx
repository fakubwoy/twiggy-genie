"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Chilli, Handi, Jamun, Sprout } from "./food-art";
import { SendIcon } from "./icons";

const IDEAS = [
  { text: "Something spicy under 300", Art: Chilli },
  { text: "Biryani for two", Art: Handi },
  { text: "A light Jain lunch", Art: Sprout },
  { text: "Dessert, quickly", Art: Jamun },
];

/**
 * The landing page's own first message. Whatever the visitor types travels in
 * the URL (?craving=...) through sign-up, and waits in Genie's message box
 * once they have an account.
 */
export function CravingBox() {
  const router = useRouter();
  const [text, setText] = useState("");

  function start(craving: string) {
    const wish = craving.trim();
    router.push(wish ? `/signup?craving=${encodeURIComponent(wish)}` : "/signup");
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
        <button className="send" aria-label="Tell Genie">
          <SendIcon />
        </button>
      </form>
      <div className="suggestions">
        {IDEAS.map(({ text: idea, Art }, i) => (
          <button key={idea} className="chip-button" style={{ "--i": i } as React.CSSProperties} onClick={() => start(idea)}>
            <Art size={22} />
            {idea}
          </button>
        ))}
      </div>
    </div>
  );
}
