import { describe, expect, it } from "vitest";
import { waLink } from "@/lib/whatsapp";

describe("WhatsApp link (R16)", () => {
  it("opens WhatsApp with the draft and lets the user pick the chat", () => {
    expect(waLink("Hola, ¿mañana 12 cajas?")).toBe(
      "https://wa.me/?text=Hola%2C%20%C2%BFma%C3%B1ana%2012%20cajas%3F",
    );
  });
  it("goes straight to the client when the row has a phone", () => {
    expect(waLink("Hola", "+51 987 654 321")).toBe("https://wa.me/51987654321?text=Hola");
    expect(waLink("Hola", "987-654-321")).toBe("https://wa.me/51987654321?text=Hola");
  });
  it("ignores a phone that is not a number", () => {
    expect(waLink("Hola", "pedir a Celia")).toBe("https://wa.me/?text=Hola");
  });
});
