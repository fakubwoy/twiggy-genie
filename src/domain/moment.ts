import { CITY_CENTERS } from "./geo";

/**
 * "The moment": what time of day it is for the user and what the weather is
 * doing in their city. Genie uses it to make suggestions that fit (something
 * hot when it rains, breakfast food in the morning), and the empty chat shows
 * it as ready-made ideas.
 */

export type Mealtime = "breakfast" | "lunch" | "snack" | "dinner" | "late night";
export type Sky = "rainy" | "hot" | "cool" | "pleasant";

export interface Weather {
  temperature: number; // degrees Celsius, rounded
  sky: Sky;
}

export interface Moment {
  mealtime: Mealtime;
  weather: Weather | null; // null when the weather service did not answer
  line: string; // one sentence for the screen
  ideas: Idea[];
}

/** Meal of the hour in India (IST is UTC+5:30, no daylight saving). */
export function mealtime(now: Date): Mealtime {
  const minutesIST = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440; // 330 = 5 h 30 min
  const hour = Math.floor(minutesIST / 60);
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 15 && hour < 19) return "snack";
  if (hour >= 19 && hour < 23) return "dinner";
  return "late night";
}

/** Turns a temperature and a WMO weather code (51 and above mean drizzle, rain, showers or storms) into one word. */
export function describeSky(temperature: number, weatherCode: number, precipitation: number): Sky {
  if (weatherCode >= 51 || precipitation > 0) return "rainy";
  if (temperature >= 32) return "hot";
  if (temperature <= 18) return "cool";
  return "pleasant";
}

const CACHE_MS = 30 * 60_000;
const cache = new Map<string, { at: number; weather: Weather | null }>();

/**
 * Current weather for a city from Open-Meteo (free, no API key). Only the
 * city's coordinates are sent. Cached for 30 minutes per city, and any failure
 * or a slow answer simply means "no weather": ordering never waits on it.
 */
export async function weatherFor(city: string, now = Date.now()): Promise<Weather | null> {
  const center = CITY_CENTERS[city];
  if (!center || process.env.GENIE_WEATHER === "off") return null;
  const hit = cache.get(city);
  if (hit && now - hit.at < CACHE_MS) return hit.weather;

  let weather: Weather | null = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}&current=temperature_2m,precipitation,weather_code`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      const { current } = (await res.json()) as { current: { temperature_2m: number; precipitation: number; weather_code: number } };
      weather = {
        temperature: Math.round(current.temperature_2m),
        sky: describeSky(current.temperature_2m, current.weather_code, current.precipitation),
      };
    }
  } catch {
    // offline, timed out or an unexpected reply: carry on without weather
  }
  cache.set(city, { at: now, weather });
  return weather;
}

/** A request to offer as a chip. `needs` names the dishes it is about; without it the idea suits everyone. */
export interface Idea {
  text: string;
  art: string;
  needs?: RegExp;
}

const MEAL_IDEAS: Record<Mealtime, Idea[]> = {
  breakfast: [
    { text: "Idli or dosa for breakfast", art: "dosa", needs: /idli|dosa/i },
    { text: "A light upma to start the day", art: "upma", needs: /upma/i },
  ],
  lunch: [
    { text: "A proper lunch thali", art: "thali", needs: /thali/i },
    { text: "Biryani for lunch", art: "biryani", needs: /biryani/i },
  ],
  snack: [
    { text: "Evening chaat", art: "chaat", needs: /chaat|puri/i },
    { text: "Vada pav and something sweet", art: "pav", needs: /vada pav/i },
  ],
  dinner: [
    { text: "A comforting dal and rice dinner", art: "dal", needs: /dal makhani/i },
    { text: "Butter chicken tonight", art: "curry", needs: /butter chicken/i },
  ],
  "late night": [
    { text: "Something quick, it's late", art: "roll" },
    { text: "A late night dessert", art: "jamun", needs: /jamun|rasmalai|brownie|custard/i },
  ],
};

// Fill up the row when the hour's own ideas do not fit this user.
const ALWAYS: Idea[] = [
  { text: "Something spicy under 300", art: "chilli" },
  { text: "Biryani for two", art: "biryani", needs: /biryani/i },
  { text: "What is good right now?", art: "handi" },
  { text: "Something sweet", art: "jamun", needs: /jamun|rasmalai|brownie|custard/i },
  { text: "Chole bhature, the proper way", art: "bhature", needs: /chole bhature/i },
  { text: "A crisp dosa", art: "dosa", needs: /dosa/i },
];

/** At most four ideas this user can really order: a vegetarian is never offered butter chicken. */
export function fittingIdeas(ideas: Idea[], dishNames: string[]): { text: string; art: string }[] {
  const seen = new Set<string>();
  return ideas
    .filter((i) => {
      if (i.needs && !dishNames.some((n) => i.needs!.test(n))) return false;
      if (seen.has(i.art)) return false; // one biryani idea is enough
      seen.add(i.art);
      return true;
    })
    .slice(0, 4)
    .map(({ text, art }) => ({ text, art }));
}

const SKY_IDEA: Record<Sky, Idea | null> = {
  rainy: { text: "Something hot and crispy for the rain", art: "samosa" },
  hot: { text: "Something light and cool, it's hot out", art: "salad" },
  cool: { text: "Something warm and filling, it's chilly", art: "handi" },
  pleasant: null,
};

const SKY_LINE: Record<Sky, string> = {
  rainy: "It's raining",
  hot: "It's a hot one",
  cool: "It's a chilly one",
  pleasant: "Nice weather",
};

export function describeMoment(city: string, weather: Weather | null, now: Date): Moment {
  const meal = mealtime(now);
  const skyIdea = weather ? SKY_IDEA[weather.sky] : null;
  const line = weather
    ? `${SKY_LINE[weather.sky]} in ${city}, ${weather.temperature}°C, around ${meal} time.`
    : `Around ${meal} time in ${city}.`;
  return { mealtime: meal, weather, line, ideas: [...(skyIdea ? [skyIdea] : []), ...MEAL_IDEAS[meal], ...ALWAYS] };
}

/** The one line added to Genie's instructions. */
export function momentForPrompt(city: string, weather: Weather | null, now: Date): string {
  const sky = weather ? ` Weather in ${city}: ${weather.temperature}°C, ${weather.sky}.` : "";
  return `It is ${mealtime(now)} time.${sky}`;
}
