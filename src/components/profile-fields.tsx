"use client";

import { useState } from "react";
import { KNOWN_ALLERGENS } from "@/domain/diet";
import { CITY_CENTERS } from "@/domain/geo";
import { CurryLeaf, Drumstick, Egg, Sprout } from "./food-art";
import { Glyph, hasGlyph } from "./icons";

export type ProfileValues = {
  name: string;
  city: string;
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: string; // kept as text while editing; empty means "no default budget"
};

const DIETS = [
  { value: "veg", label: "Vegetarian", hint: "No meat, fish or egg", Art: CurryLeaf },
  { value: "eggetarian", label: "Eggetarian", hint: "Vegetarian plus egg", Art: Egg },
  { value: "jain", label: "Jain", hint: "Vegetarian, no root vegetables", Art: Sprout },
  { value: "nonveg", label: "Non-veg", hint: "Everything", Art: Drumstick },
] as const;

const ALLERGEN_LABELS: Record<string, string> = { tree_nut: "tree nuts", peanut: "peanuts", shellfish: "shellfish" };

/** The profile inputs shared by the sign-up form and the profile page. */
export function ProfileFields({ values, onChange }: { values: ProfileValues; onChange: (v: ProfileValues) => void }) {
  const set = <K extends keyof ProfileValues>(key: K, value: ProfileValues[K]) => onChange({ ...values, [key]: value });
  const isKnown = (a: string) => (KNOWN_ALLERGENS as readonly string[]).includes(a);
  // Free text for allergens that are not one of the checkboxes (e.g. "mushroom"). Kept as its own
  // text so typing a comma is not undone, and copied into values.allergens on every keystroke so a
  // submit with Enter never loses it.
  const [otherText, setOtherText] = useState(() => values.allergens.filter((a) => !isKnown(a)).join(", "));

  const toggleAllergen = (code: string) =>
    set("allergens", values.allergens.includes(code) ? values.allergens.filter((a) => a !== code) : [...values.allergens, code]);

  return (
    <>
      <p className="eyebrow section-label">Food rules</p>
      <fieldset className="field">
        <legend>Diet</legend>
        <div className="choices">
          {DIETS.map((d) => (
            <label key={d.value} className="choice">
              <input type="radio" name="diet" checked={values.diet === d.value} onChange={() => set("diet", d.value)} />
              <d.Art size={34} />
              <span>
                {d.label}
                <small>{d.hint}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Allergies</legend>
        <p className="hint">Genie will never add a dish with these, even if you ask it to.</p>
        <div className="chips">
          {KNOWN_ALLERGENS.map((code) => (
            <label key={code} className="chip">
              <input type="checkbox" checked={values.allergens.includes(code)} onChange={() => toggleAllergen(code)} />
              {hasGlyph(code) && <Glyph name={code} size={15} />}
              <span>{ALLERGEN_LABELS[code] ?? code}</span>
            </label>
          ))}
        </div>
        <input
          aria-label="Other allergies"
          placeholder="Other, comma separated (e.g. mushroom, sesame)"
          value={otherText}
          onChange={(e) => {
            setOtherText(e.target.value);
            const typed = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
            set("allergens", [...values.allergens.filter(isKnown), ...typed]);
          }}
        />
      </fieldset>
      <p className="eyebrow section-label">Delivery</p>
      <label className="field">
        <span>Name</span>
        <input value={values.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoComplete="name" />
      </label>

      <div className="row">
        <label className="field">
          <span>City</span>
          <select value={values.city} onChange={(e) => set("city", e.target.value)}>
            {Object.keys(CITY_CENTERS).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Default budget (Rs)</span>
          <input
            type="number"
            min={1}
            inputMode="numeric"
            placeholder="None"
            value={values.budget}
            onChange={(e) => set("budget", e.target.value)}
          />
        </label>
      </div>

      <label className="field">
        <span>Delivery address</span>
        <textarea
          rows={2}
          required
          minLength={3}
          maxLength={300}
          value={values.address}
          onChange={(e) => set("address", e.target.value)}
          autoComplete="street-address"
        />
      </label>

    </>
  );
}

/** Converts the form values to the JSON body the API expects. */
export function profileBody(v: ProfileValues) {
  return {
    name: v.name,
    city: v.city,
    address: v.address,
    diet: v.diet,
    allergens: v.allergens,
    budget: v.budget.trim() === "" ? null : Number(v.budget),
  };
}
