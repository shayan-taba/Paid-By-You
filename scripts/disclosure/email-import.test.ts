import { describe, expect, it } from "vitest";
import { decodeCsv, matchContact, planEmails, readContacts, type Mp } from "./email-import";

const names = [
  { mpId: "abel", value: "Abel, Steve" },
  { mpId: "costley", value: "Costley, Tim" },
  { mpId: "ferris", value: "Ferris, Tākuta" },
  { mpId: "lyndon", value: "Lyndon, Hūhana" },
  { mpId: "sepuloni", value: "Sepuloni, Carmel Jean" },
  { mpId: "gone", value: "Gone, Ada" },
  { mpId: "oc-greg", value: "O'Connor, Greg" },
  { mpId: "oc-damien", value: "O'Connor, Damien" },
];

describe("decodeCsv", () => {
  it("reads Windows-1252 when the bytes aren't UTF-8", () => {
    expect(decodeCsv(new Uint8Array([0x52, 0xe9, 0x6e, 0xe9]))).toBe("Réné");
  });
  it("keeps UTF-8 as it is", () => {
    expect(decodeCsv(new TextEncoder().encode("Tākuta"))).toBe("Tākuta");
  });
});

describe("readContacts", () => {
  it("uses the Contact and Parliament Email columns", () => {
    const text =
      'Contact,Salutation/Title ,Job Title,Electorate,Party,Parliament Email\n"Abel, Steve",,List Member,,Green Party,Steve.Abel@parliament.govt.nz\n';
    expect(readContacts(text)).toEqual([
      { line: 2, name: "Abel, Steve", email: "Steve.Abel@parliament.govt.nz" },
    ]);
  });
  it("refuses a file without those columns", () => {
    expect(() => readContacts("Name,Email\nA,b\n")).toThrow(/Contact/);
  });
});

describe("matchContact", () => {
  it("matches a name exactly", () => {
    expect(matchContact("Abel, Steve", names)).toEqual({ mpId: "abel" });
  });
  it("lets a ? stand for a letter with a macron", () => {
    expect(matchContact("Ferris, T?kuta", names)).toEqual({ mpId: "ferris" });
    expect(matchContact("Lyndon, H?hana", names)).toEqual({ mpId: "lyndon" });
  });
  it("matches on surname and first given name", () => {
    expect(matchContact("Sepuloni, Carmel", names)).toEqual({ mpId: "sepuloni" });
  });
  it("doesn't confuse two MPs with one surname", () => {
    expect(matchContact("O'Connor, Greg", names)).toEqual({ mpId: "oc-greg" });
  });
  it("says when nobody fits", () => {
    expect(matchContact("Nobody, Anyone", names)).toEqual({ problem: "no match" });
  });
});

describe("planEmails", () => {
  const mps: Mp[] = [
    { id: "abel", slug: "steve-abel", email: null, sitting: true },
    { id: "costley", slug: "tim-costley", email: "tim.costley@parliament.govt.nz", sitting: true },
    { id: "ferris", slug: "takuta-ferris", email: "old@parliament.govt.nz", sitting: true },
    { id: "gone", slug: "ada-gone", email: null, sitting: false },
    { id: "lyndon", slug: "huhana-lyndon", email: null, sitting: true },
    { id: "new", slug: "new-mp", email: null, sitting: true },
  ];
  const row = (name: string, email: string) => ({ line: 2, name, email });
  const plan = planEmails(
    [
      row("Abel, Steve", "Steve.Abel@parliament.govt.nz"),
      row("Abel, Steve", "steve.abel@parliament.govt.nz"),
      row("Costley, Tim", "Tim.Costley@parliament.govt.nz"),
      row("Ferris, T?kuta", "Takuta.Ferris@parliament.govt.nz"),
      row("Gone, Ada", "Ada.Gone@parliament.govt.nz"),
      row("Lyndon, H?hana", "huhana@gmail.com"),
      row("Nobody, Anyone", "a@parliament.govt.nz"),
    ],
    names,
    mps,
  );

  it("fills a blank address, in lower case, once", () => {
    expect(plan.set).toEqual([
      { slug: "steve-abel", email: "steve.abel@parliament.govt.nz", name: "Abel, Steve" },
    ]);
  });
  it("leaves a matching address alone", () => {
    expect(plan.same).toEqual(["tim-costley"]);
  });
  it("never replaces a different address", () => {
    expect(plan.differs).toEqual([
      {
        slug: "takuta-ferris",
        current: "old@parliament.govt.nz",
        file: "takuta.ferris@parliament.govt.nz",
      },
    ]);
  });
  it("skips MPs who have left, and addresses outside Parliament", () => {
    expect(plan.notSitting.map((n) => n.slug)).toEqual(["ada-gone"]);
    expect(plan.badAddress.map((b) => b.name)).toEqual(["Lyndon, H?hana"]);
  });
  it("lists unmatched names and sitting MPs still without an address", () => {
    expect(plan.unmatched).toEqual([{ name: "Nobody, Anyone", why: "no match" }]);
    expect(plan.stillMissing).toEqual(["huhana-lyndon", "new-mp"]);
  });
});
