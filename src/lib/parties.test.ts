import { describe, expect, it } from "vitest";
import { findParty, partyColour, partyConfig, partyName } from "./parties";
import { normaliseParty } from "./data/names";

describe("parties", () => {
  it("maps the names used in the files to one entry", () => {
    expect(partyName("New Zealand National Party")).toBe("National");
    expect(partyName("Green Party of Aotearoa New Zealand")).toBe("Green");
    expect(partyName("ACT New Zealand")).toBe("ACT");
    expect(partyName("Te Pāti Māori")).toBe("Te Pāti Māori");
    expect(partyName("The Opportunity Party (TOP)")).toBe("Opportunity");
    expect(partyName("Independent")).toBe("Independent");
  });

  it("falls back to the published name and grey", () => {
    expect(partyName("Some New Party")).toBe("Some New Party");
    expect(partyColour("Some New Party")).toBe(partyConfig.fallbackColour);
    expect(partyName(null)).toBe("No party");
  });

  it("has no match claimed by two parties", () => {
    const seen = new Map<string, string>();
    for (const p of partyConfig.parties) {
      for (const m of p.matches) {
        const key = normaliseParty(m);
        expect(seen.get(key) ?? p.name, `${m} is in ${seen.get(key)} and ${p.name}`).toBe(p.name);
        seen.set(key, p.name);
      }
    }
    expect(findParty("Labour")?.colour).toBe("#D82A20");
  });
});
