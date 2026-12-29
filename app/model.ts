export type Pin = { lon: number; lat: number; place: string };
export const letters = "ABCD";
export const pinColors = ["#d84c39", "#007c73", "#a9387d", "#a55b11"];
export type Person = Pin & {
  name: string;
  days: number;
  limit: number;
  arrive: string;
  changes: number;
  modes: string[];
};
export type Query = {
  scheduled_metro_only?: boolean;
  people: Person[];
  budget: number;
  bhk: number;
  rank: string;
  weights: number[];
  home: number;
  buffer: number;
  radius: number;
  day: string;
  over: boolean;
  multiplier: number;
};
export type Rent = {
  typical: number;
  low: number;
  high: number;
  date: string;
  confidence: string;
  source: string;
  type: string;
};
export type Area = {
  station: string;
  name: string;
  id: string;
  lon: number;
  lat: number;
  rents: Record<number, Rent>;
};
export type Catalog = {
  areas: Area[];
  today: string;
  start: string;
  end: string;
  stops: Record<string, [string, number, number]>;
};
export type Leg = {
  points?: [number, number][];
  normal?: {
    start: string;
    end: string;
    label: string;
    trip: string;
    towards: string;
    fits: boolean;
    leave?: string;
  } | null;
  label: string;
  kind: string;
  mode: string;
  start: string;
  end: string;
  seconds: number;
  board: string;
  alight: string;
  board_id: string;
  alight_id: string;
  towards: string;
  trip: string;
  frequency: string;
};
export type Result = {
  id: string;
  worst: number;
  weekly: number;
  price: number | null;
  rent: Rent | null;
  status: string;
  parts?: number[];
  score?: number;
  journeys: {
    seconds: number;
    deadline: string;
    samples: number;
    legs: Leg[];
  }[];
};
export type ResponseData = {
  results: Result[];
  reason: string;
  hidden: number;
};
export const presets: Pin[] = [
  ["Bandra Kurla Complex", 72.869, 19.06],
  ["Lower Parel", 72.827, 18.995],
  ["Andheri East", 72.866, 19.112],
  ["Powai", 72.907, 19.118],
  ["Nariman Point", 72.8246, 18.925],
  ["IIT Bombay", 72.913, 19.133],
  ["SEEPZ", 72.874, 19.126],
  ["Mindspace, Airoli", 72.994, 19.153],
  ["NESCO, Goregaon", 72.855, 19.15],
  ["Kamala Mills", 72.827, 18.995],
  ["Fort", 72.835, 18.932],
  ["Colaba", 72.832, 18.916],
  ["Hiranandani Gardens", 72.909, 19.117],
  ["Vikhroli West", 72.923, 19.111],
  ["Wagle Estate", 72.951, 19.195],
  ["Worli", 72.816, 19.011],
].map(([place, lon, lat]) => ({
  place: String(place),
  lon: Number(lon),
  lat: Number(lat),
}));
export const person = (i: number): Person => ({
  ...presets[i],
  name: i ? "Person " + (i + 1) : "You",
  arrive: "09:30",
  limit: 60,
  changes: 2,
  days: 5,
  modes: ["rail", "metro", "bus"],
});
export const defaults: Query = {
  people: [person(0), person(1)],
  budget: 70000,
  bhk: 2,
  rank: "Balanced",
  weights: [40, 30, 30],
  home: 8,
  buffer: 3,
  radius: 400,
  day: "",
  over: false,
  multiplier: 1.3,
};
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export const minutes = (s: number) => Math.ceil(s / 60) + " min";
export const price = (a: Area, q: Query) => a.rents[q.bhk]?.typical;
export const localTrain = "Local train";
export const unit = (a: Area) =>
  a.station.startsWith("rail:") ? localTrain : "Metro";
export const names = ["Longest commute", "Weekly group total", "Typical rent"];
export const schedule =
  "https://www.mumbaimetrotimes.com/mumbai-metro-timings/";
export const rentSource = "https://www.ghar4.rent/rent/mumbai";
export function readShared(): Query | null {
  const hash = location.hash.slice(1);
  if (!hash.startsWith("plan=")) return null;
  const q = JSON.parse(decodeURIComponent(hash.slice(5)));
  const numeric = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (
    !q ||
    !Array.isArray(q.people) ||
    q.people.length < 2 ||
    q.people.length > 4 ||
    q.people.some(
      (p: Person) =>
        !p ||
        typeof p.name !== "string" ||
        typeof p.place !== "string" ||
        !Array.isArray(p.modes) ||
        !p.modes.every((m) => ["bus", "metro", "rail", "walk"].includes(m)) ||
        ![p.lon, p.lat, p.days, p.limit, p.changes].every(numeric) ||
        p.lon < 72 ||
        p.lon > 74 ||
        p.lat < 18 ||
        p.lat > 21 ||
        typeof p.arrive !== "string",
    ) ||
    ![q.home, q.buffer, q.radius, q.multiplier, q.budget, q.bhk].every(
      numeric,
    ) ||
    typeof q.day !== "string" ||
    !["Balanced", "Fastest", "Fairest", "Cheapest"].includes(q.rank) ||
    !Array.isArray(q.weights) ||
    q.weights.length !== 3 ||
    !q.weights.every(numeric)
  )
    throw Error("Invalid plan link");
  // Older plans may include private amounts. Never reuse or re-share these.
  delete q.quotes;
  return q;
}
