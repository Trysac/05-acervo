import { describe, expect, it } from "vitest";
import { findOpenPromises, parseChatExport } from "@/engine";
import seedChat from "@/data/seed/andina-chat.txt?raw";

describe("open promises (R14)", () => {
  it("finds the seed's last unanswered promise and skips the one Celia followed up", () => {
    const open = findOpenPromises(parseChatExport(seedChat));
    expect(open.map((p) => [p.lineNo, p.author, p.quote])).toEqual([
      [21, "Celia", "Reviso y te aviso."],
    ]);
    expect(open[0]!.confidence).toBe("supuesto");
    expect(open[0]!.draftEs).toContain("Celia");
  });
  it("keeps a promise open when only other people write after it", () => {
    const chat = [
      "27/11/2026, 7:45 - Celia: Confirmo la ruta y te aviso.",
      "27/11/2026, 8:00 - Rosa: ¿Y?",
      "27/11/2026, 8:05 - Celia: <Multimedia omitido>",
    ].join("\n");
    expect(findOpenPromises(parseChatExport(chat)).map((p) => p.lineNo)).toEqual([1]);
  });
  it("ignores messages with no promise", () => {
    expect(findOpenPromises(parseChatExport("27/11/2026, 7:45 - Celia: Anotado."))).toEqual([]);
  });
});
