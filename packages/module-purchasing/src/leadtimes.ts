import type { ChatMessage } from "@acervo/engine";
import type { Item } from "./inventory";

export interface LeadTimeQuote {
  messageId: string;
  lineNo: number;
  author: string;
  sku: string;
  quote: string;
  days: number;
}

export function findLeadTimeQuotes(_msgs: ChatMessage[], _items: Item[]): LeadTimeQuote[] {
  throw new Error("not implemented");
}
