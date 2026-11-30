import type { Contradiction } from "@/data/ledger";
import { totalAtRisk } from "@/lib/money";

/** R34: one finished review, as kept on the device. */
export type ReviewEntry = {
  /** ISO time the review was found. */
  at: string;
  items: number;
  /** S/ at risk; null when no item had a price. */
  atRisk: number | null;
  /** Where it was read from, e.g. the chat file name. */
  source: string;
};

export const MAX_REVIEWS = 30;

export function reviewEntry(items: Contradiction[], at: string, source: string): ReviewEntry {
  return { at, items: items.length, atRisk: totalAtRisk(items), source };
}

/** Appends a review, keeping the newest 30. */
export const addReview = (list: ReviewEntry[], e: ReviewEntry) => [...list, e].slice(-MAX_REVIEWS);

export const newestFirst = (list: ReviewEntry[]) =>
  [...list].sort((a, b) => b.at.localeCompare(a.at));

/** S/ at risk over time, oldest first, without the reviews that had no figure. */
export const trend = (list: ReviewEntry[]) =>
  [...list]
    .sort((a, b) => a.at.localeCompare(b.at))
    .flatMap((e) => (e.atRisk === null ? [] : [e.atRisk]));

/** R46: 4 fictional past reviews for the sample demo, with a falling S/ trend; never saved. */
export function sampleReviews(today: string): ReviewEntry[] {
  const day = (back: number) => {
    const d = new Date(`${today}T09:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - back);
    return d.toISOString();
  };
  return [
    { at: day(7), items: 5, atRisk: 4820, source: "Datos de ejemplo" },
    { at: day(5), items: 4, atRisk: 3650, source: "Datos de ejemplo" },
    { at: day(3), items: 4, atRisk: 2910, source: "Datos de ejemplo" },
    { at: day(1), items: 3, atRisk: 2040, source: "Datos de ejemplo" },
  ];
}
