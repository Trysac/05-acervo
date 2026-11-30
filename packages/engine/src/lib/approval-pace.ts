export const FAST_APPROVAL_COUNT = 3;
export const FAST_APPROVAL_WINDOW_MS = 10_000;

/** True when the last FAST_APPROVAL_COUNT approvals happened within the window. */
export function isApprovingTooFast(timestamps: number[]): boolean {
  if (timestamps.length < FAST_APPROVAL_COUNT) return false;
  const recent = timestamps.slice(-FAST_APPROVAL_COUNT);
  const first = recent[0] ?? 0;
  const last = recent[recent.length - 1] ?? 0;
  return last - first <= FAST_APPROVAL_WINDOW_MS;
}
