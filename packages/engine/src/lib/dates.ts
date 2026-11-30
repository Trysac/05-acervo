const DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** "2026-11-27" -> "vie 27/11". Unknown shapes pass through. */
export function formatDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DAYS[d.getUTCDay()]} ${m[3]}/${m[2]}`;
}
