/**
 * A wa.me link that opens WhatsApp with the approved draft (R16). Bolete never sends: the user
 * presses send in WhatsApp. A 9-digit Peruvian mobile gets the 51 country code.
 */
export function waLink(text: string, phone?: string): string {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("9")) digits = `51${digits}`;
  const to = digits.length >= 10 && digits.length <= 15 ? digits : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
