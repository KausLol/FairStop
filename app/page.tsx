import { connection } from "next/server";
import FairStop from "./FairStop";
import type { Catalog } from "./model";
import { readOverview } from "./overview";

async function localCatalog(): Promise<Catalog | null> {
  // The hosted Python function is reached through /api/catalog in the client.
  if (process.env.VERCEL) return null;
  await connection();
  try {
    const res = await fetch("http://127.0.0.1:8010/catalog", {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const catalog: Catalog = await res.json();
    if (catalog.today && catalog.stops && Array.isArray(catalog.areas))
      return catalog;
  } catch (error) {
    console.warn(
      "Local timetable unavailable, retrying through /api/catalog",
      error,
    );
  }
  return null;
}

export default async function Page() {
  const [initial, overview] = await Promise.all([
    localCatalog(),
    readOverview(),
  ]);
  return <FairStop initial={initial} overview={overview} />;
}
