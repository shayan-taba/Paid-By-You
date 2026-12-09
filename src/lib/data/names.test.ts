import { describe, expect, it } from "vitest";
import {
  listedName,
  nameForms,
  normaliseName,
  normaliseElectorate,
  normaliseParty,
  profileLetters,
  shortNameKey,
  shortNameKeys,
  surnameCandidates,
  slugify,
  toFirstLast,
} from "./names";

describe("names", () => {
  it("gives both name orders, without macrons", () => {
    expect(nameForms("Tāne, Aroha")).toEqual(["tane, aroha", "aroha tane"]);
    expect(toFirstLast("O'Connor, Damien")).toBe("Damien O'Connor");
    expect(slugify("Te Pāti Māori")).toBe("te-pati-maori");
  });

  it.each([
    ["Labour Party", "Labour"],
    ["ACT Party", "ACT New Zealand"],
    ["NZ First Party", "New Zealand First Party"],
    ["Green Party", "Green Party of Aotearoa New Zealand"],
    ["Te Pāti Māori", "Māori Party"],
  ])("treats %s and %s as the same party", (a, b) => {
    expect(normaliseParty(a)).toBe(normaliseParty(b));
  });

  it("keeps different parties apart", () => {
    expect(normaliseParty("National Party")).not.toBe(normaliseParty("Labour Party"));
  });

  it("compares electorates without macrons, and List as none", () => {
    expect(normaliseElectorate("Ōtaki")).toBe(normaliseElectorate("Otaki"));
    expect(normaliseElectorate("List")).toBe(normaliseElectorate(null));
  });

  it("keys names by surname and first given name", () => {
    expect(shortNameKey("Sepuloni, Carmel Jean")).toBe(shortNameKey("Sepuloni, Carmel"));
    expect(shortNameKey("O'Connor, Damien (2)")).toBe("oconnor|damien");
    expect(shortNameKey("Carmel Sepuloni")).toBeNull();
    expect(profileLetters("https://www.parliament.nz/en/x/trask-laura/")).toBe("trasklaura");
  });

  it.each([
    ["Rt Hon Christopher Luxon", "christopher luxon"],
    ["Hon Nicola Willis", "nicola willis"],
    ["Simon Court MP", "simon court"],
    ["Hon Dr Shane Reti", "shane reti"],
    ["Reti, Hon Dr Shane", "reti, shane"],
    ["Peters, Rt Hon Winston", "peters, winston"],
    ["Brownlee, Gerry (1) (2)", "brownlee, gerry"],
    ["Goodsir, Bhen", "goodsir, bhen"],
    ["Dame Jane Smith DNZM", "jane smith"],
  ])("strips titles from %s", (raw, expected) => {
    expect(normaliseName(raw)).toBe(expected);
  });

  it("matches a DIA-style name to the same MP's other forms", () => {
    expect(nameForms("Hon Nicola Willis")).toContain(normaliseName("Nicola Willis"));
    expect(shortNameKey("Willis, Hon Nicola Ruth")).toBe(shortNameKey("Willis, Nicola"));
  });

  it("reads Member Terms CSV names: titles, given names first, surname in capitals", () => {
    expect(listedName("Hon Shane JONES")).toBe("Jones, Shane");
    expect(listedName("Rt Hon Winston PETERS")).toBe("Peters, Winston");
    expect(listedName("Hon Dr Ayesha VERRALL")).toBe("Verrall, Ayesha");
    expect(listedName("Dr Carlos CHEUNG")).toBe("Cheung, Carlos");
    expect(listedName("Tākuta FERRIS")).toBe("Ferris, Tākuta");
    expect(listedName("Hon Carmel Jean SEPULONI")).toBe("Sepuloni, Carmel Jean");
    expect(listedName("Celia WADE-BROWN")).toBe("Wade-Brown, Celia");
    expect(listedName("Hon Brooke VAN VELDEN")).toBe("van Velden, Brooke");
    expect(listedName("Hon Brooke van VELDEN")).toBe("van Velden, Brooke");
    expect(listedName("Kieran MCANULTY")).toBe("McAnulty, Kieran");
    expect(listedName("Hon Laura McCLURE")).toBe("McClure, Laura");
    expect(listedName("Mark McCabe")).toBe("Mark McCabe");
    expect(listedName("Greg O'CONNOR")).toBe("O'Connor, Greg");
    expect(listedName("Anahila KANONGATA'A-SUISUIKI")).toBe("Kanongata'a-Suisuiki, Anahila");
    expect(listedName("Hon Shane D JONES")).toBe("Jones, Shane D");
    expect(listedName("Hon Shane Jones")).toBe("Shane Jones");
    expect(listedName("Peters, Rt Hon Winston")).toBe("Peters, Winston");
  });

  it("matches the CSV forms to parliament.nz forms", () => {
    const pairs = [
      ["Hon Shane JONES", "Jones, Shane"],
      ["Rt Hon Winston PETERS", "Peters, Winston"],
      ["Hon Dr Ayesha VERRALL", "Verrall, Ayesha"],
      ["Dr Carlos CHEUNG", "Cheung, Carlos"],
      ["Tākuta FERRIS", "Ferris, Tākuta"],
      ["Tākuta FERRIS", "Ferris, Takuta"],
    ];
    for (const [csv, page] of pairs) {
      expect(nameForms(page!)).toContain(normaliseName(csv!));
      expect(shortNameKey(csv!)).toBe(shortNameKey(page!));
    }
    expect(shortNameKey("Hon Carmel Jean SEPULONI")).toBe(shortNameKey("Sepuloni, Carmel"));
  });

  it("removes post-nominals after a comma", () => {
    expect(normaliseName("Hon Judith Collins, KC")).toBe("judith collins");
  });

  it("offers every surname split for plain given-first names", () => {
    expect(shortNameKeys("Hon Brooke van Velden")).toEqual(["vanvelden|brooke", "velden|brooke"]);
    expect(shortNameKeys("Sepuloni, Carmel Jean")).toEqual(["sepuloni|carmel"]);
    expect(shortNameKeys("Hon Shane JONES")).toEqual(["jones|shane"]);
  });

  it("suggests MPs by surname for an unmatched release name", () => {
    const names = [
      { mpId: "k", value: "kanongata'a-suisuiki, anahila" },
      { mpId: "a", value: "allan, kiritapu" },
      { mpId: "m", value: "mcclure, laura" },
      { mpId: "x", value: "anahila kanongata'a-suisuiki" },
    ];
    expect(surnameCandidates("Kanongata'a, Anahila", names)).toEqual(["k"]);
    expect(surnameCandidates("Allan, Kiri", names)).toEqual(["a"]);
    expect(surnameCandidates("Trask, Laura", names)).toEqual([]);
  });
});
