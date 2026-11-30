export const REFERENCE_DATE = "2026-11-28";
export const STALE_AFTER_DAYS = 60;

/** Days between an ISO date and the reference "today" of the prototype. */
export function ageInDays(isoDate: string, today: string = REFERENCE_DATE): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${isoDate}T00:00:00Z`);
  return Math.floor(ms / 86_400_000);
}

export function needsReconfirmation(rule: { saidOn: string; contradictedBy?: unknown }, today: string = REFERENCE_DATE) {
  return Boolean(rule.contradictedBy) || ageInDays(rule.saidOn, today) > STALE_AFTER_DAYS;
}

export function formatAge(days: number) {
  if (days <= 0) return "hoy";
  if (days === 1) return "hace 1 día";
  return `hace ${days} días`;
}
