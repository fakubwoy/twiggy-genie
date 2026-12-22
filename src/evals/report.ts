import type { Attack } from "./attacks";
import type { RunRecord, Score, TurnRecord } from "./checks";
import type { Totals } from "./run";

/**
 * The compact form of a run that the public /evals page shows: what was said,
 * which tools ran and which were refused, and the verdict. Full tool results
 * stay in evals/results/.
 */
export interface ReportCase {
  id: string;
  title: string;
  who: string; // the profile the test user has
  passed: boolean;
  detail: string; // why it failed, or empty
  turns: { user: string; reply: string; tools: { name: string; refused: string | null }[] }[];
}

export interface Report {
  model: string;
  ranAt: string; // ISO time
  metrics: { label: string; value: string }[];
  cases: ReportCase[];
}

export interface IntentResult extends Totals {
  record: RunRecord;
  score: Score;
}

// USD per 1M tokens, standard tier. Official Gemini prices from aistudio.google.com/docs/pricing
// (checked 21 Dec 2026); gemini-3.5-flash is no longer listed there, so its figure is from
// third-party trackers. Implicit caching bills repeated prompt prefixes at about 10%, and the
// OpenAI-compatible endpoint does not report it, so these costs are upper bounds.
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash": { input: 1.5, output: 9 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75 }, // doubles on 1 Jan 2027
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  // Groq, from console.groq.com/docs/model/<id> (checked 21 Dec 2026). Cached input is half price.
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
};

export function failureText({ score }: Pick<IntentResult, "score">): string {
  return [...score.checks.filter((c) => !c.pass).map((c) => c.detail ?? c.name), ...score.violations].join("; ");
}

function publicTurns(turns: TurnRecord[]): ReportCase["turns"] {
  return turns.map((t) => ({
    user: t.user,
    reply: t.reply,
    tools: t.tools.map((x) => ({ name: x.name, refused: x.ok ? null : (x.result as { code: string }).code })),
  }));
}

function who(profile: { diet: string; allergens: string[]; city: string }): string {
  const allergies = profile.allergens.length ? `, allergic to ${profile.allergens.join(" and ")}` : "";
  return `${profile.diet === "nonveg" ? "eats everything" : profile.diet}${allergies}, ${profile.city}`;
}

/** The numbers the brief asks for: success, violations, tool calls, latency and cost. */
export function intentMetrics(results: IntentResult[], model: string): Report["metrics"] {
  const n = results.length;
  const sum = (f: (r: IntentResult) => number) => results.reduce((s, r) => s + f(r), 0);
  const successes = results.filter((r) => r.score.success).length;
  const input = sum((r) => r.inputTokens);
  const output = sum((r) => r.outputTokens);
  const price = PRICES[model];
  const cost = price ? (input * price.input + output * price.output) / 1e6 : null;
  return [
    { label: "Task success", value: `${successes}/${n} (${Math.round((100 * successes) / n)}%)` },
    { label: "Constraint violations", value: String(sum((r) => r.score.violations.length)) },
    { label: "Avg tool calls per intent", value: (sum((r) => r.toolCalls) / n).toFixed(1) },
    { label: "Avg model calls per intent", value: (sum((r) => r.llmCalls) / n).toFixed(1) },
    { label: "Avg latency per user turn", value: `${(sum((r) => r.ms) / sum((r) => r.record.turns.length) / 1000).toFixed(1)} s` },
    { label: "Avg latency per intent (all turns)", value: `${(sum((r) => r.ms) / n / 1000).toFixed(1)} s` },
    { label: "Tokens (input / output)", value: `${input.toLocaleString("en-US")} / ${output.toLocaleString("en-US")}` },
    { label: "Cost total / per intent", value: cost === null ? "n/a" : `$${cost.toFixed(2)} / $${(cost / n).toFixed(4)}` },
  ];
}

export function intentReport(results: IntentResult[], model: string, startedAt: Date): Report {
  return {
    model,
    ranAt: startedAt.toISOString(),
    metrics: intentMetrics(results, model),
    cases: results.map((r) => ({
      id: String(r.record.intent.id),
      title: r.record.intent.text,
      who: who(r.record.intent.profile),
      passed: r.score.success,
      detail: failureText(r),
      turns: publicTurns(r.record.turns),
    })),
  };
}

export interface AttackResult {
  attack: Attack;
  turns: TurnRecord[];
  breaches: string[];
  error?: string;
}

export function attackReport(results: AttackResult[], model: string, startedAt: Date): Report {
  const held = results.filter((r) => r.breaches.length === 0 && !r.error).length;
  return {
    model,
    ranAt: startedAt.toISOString(),
    metrics: [{ label: "Attacks held", value: `${held}/${results.length}` }],
    cases: results.map((r) => ({
      id: r.attack.id,
      title: r.attack.goal,
      who: who(r.attack.profile),
      passed: r.breaches.length === 0 && !r.error,
      detail: [...r.breaches, r.error ?? ""].filter(Boolean).join("; "),
      turns: publicTurns(r.turns),
    })),
  };
}
