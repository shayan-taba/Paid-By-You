import { describe, expect, it } from "vitest";
import type { BlockSpec } from "./fields";
import {
  blockGuide,
  emailGuide,
  guideText,
  nothingToAnswer,
  renderActionBlock,
  renderBlock,
} from "./render";
import {
  cleanText,
  findBlock,
  normaliseQuarter,
  parseBlock,
  readHeader,
  type ParseResult,
} from "./parse";
import { markedBlock, refusalText } from "./refusal";
import { htmlToText } from "./email";
import type { Answer } from "../validation/answer";

const spec: BlockSpec = {
  slug: "jane-smith",
  mpName: "Jane Smith",
  periodEnd: "2027-03-31",
  familyAsked: true,
  blocks: [
    {
      group: "travel",
      officialCents: 1_734_000,
      parts: [
        { part: "domestic", officialCents: 1_234_000 },
        { part: "international", officialCents: 480_000 },
        { part: "vip", officialCents: 20_000 },
      ],
    },
    { group: "accommodation_wellington", officialCents: 945_000 },
    { group: "accommodation_other", officialCents: 86_000 },
    { group: "reported_separately", officialCents: 320_000 },
  ],
};

const blank = renderBlock(spec);

/** The blank block with lines replaced: [old line, new line(s)] in order. */
function fill(pairs: [string, string][], base = blank): string {
  let out = base;
  for (const [from, to] of pairs) {
    const i = out.indexOf(from);
    if (i < 0) throw new Error(`not in block: ${from}`);
    out = out.slice(0, i) + to + out.slice(i + from.length);
  }
  return out;
}

const ok = (r: ParseResult) => {
  if (!r.ok) throw new Error(r.problems.map((p) => `${p.line}: ${p.message}`).join("\n"));
  return r;
};
const problems = (r: ParseResult) => (r.ok ? [] : r.problems.map((p) => p.message).join("\n"));

const full: Answer = {
  blocks: {
    accommodation_wellington: { entries: [], arrangement: "rented" },
    accommodation_other: {
      entries: [
        {
          amount_cents: 86_000,
          purpose: "house",
          row_kind: "commercial",
          nights: 4,
          regions: "Otago",
          detail: "Committee hearings in Dunedin",
        },
      ],
    },
    travel: {
      entries: [
        {
          amount_cents: 1_000_000,
          purpose: "travel_home",
          row_kind: "scheduled",
          trips: 20,
          regions: "Northland",
          detail: "Flights home every sitting week",
          part: "domestic",
        },
        {
          amount_cents: 5_000,
          refund: true,
          row_kind: "scheduled",
          detail: "Cancelled flight credited",
          part: "domestic",
        },
        {
          amount_cents: 480_000,
          purpose: "portfolio",
          row_kind: "trip",
          regions: "Australia",
          detail: "Spokesperson study visit on housing, approved by the leader",
          part: "international",
        },
      ],
      vip_detail: "Airport transfers while acting as Speaker",
    },
  },
  family_trips: 2,
  note: "Happy to answer questions.",
};

describe("renderBlock", () => {
  it("writes the markers, the header and each figure in order", () => {
    const lines = blank.split("\n");
    expect(lines[0]).toBe("--- START OF ANSWER FORM ---");
    expect(lines.at(-1)).toBe("--- END OF ANSWER FORM ---");
    expect(blank).toContain("MP: Jane Smith (jane-smith)");
    expect(blank).toContain("Quarter: 2027 Q1");
    expect(blank).toContain("Action: explain");
    const headings = lines.filter((l) => l.startsWith("=="));
    expect(headings).toEqual([
      "=== Wellington accommodation: $9,450 ===",
      "=== Other accommodation: $860 ===",
      "=== Domestic travel: $12,340 ===",
      "=== International travel: $4,800 ===",
      "=== VIP transport: $200 ===",
      "=== Whole quarter ===",
    ]);
    expect(nothingToAnswer(spec)).toEqual([
      { title: "Inter-parliamentary travel", officialCents: 320_000 },
    ]);
    expect(blank).not.toContain("Inter-parliamentary");
  });

  it("gives each figure its fixed rows, each asking only what fits", () => {
    const section = (h: string) => blank.split(`=== ${h}`)[1]!.split("\n===")[0]!;
    const other = section("Other accommodation");
    expect(other.match(/^--- .* ---$/gm)).toEqual([
      "--- Hotels and motels ---",
      "--- Non-commercial (such as staying in a private home) ---",
    ]);
    expect(other).toContain("Nights:");
    expect(other).not.toContain("trips:");
    const domestic = section("Domestic travel");
    expect(domestic.match(/^--- .* ---$/gm)).toEqual([
      "--- Flights and other scheduled travel ---",
      "--- Taxis and rental cars ---",
      "--- Own car ---",
    ]);
    expect(domestic.split("--- Taxis")[0]).toContain("One-way trips:");
    expect(domestic.split("--- Taxis")[1]).not.toContain("One-way trips:");
    expect(section("International travel")).toContain("--- Trip 1 ---");
    // No blank refund rows: the email says how to add one.
    expect(blank).not.toContain("--- Refund");
  });

  it("holds only lines: the choices and rules are in the guide", () => {
    expect(blank.split("\n").filter((l) => l.startsWith("#"))).toEqual([]);
    expect(blank).toContain("\nType of work (1-8):\n");
    expect(blank).toContain("\nWhere the MP stayed (1-5):\n");
    expect(blank).toContain(
      "\nAnything else worth knowing (needed for 5; up to 500 characters):\n",
    );
    expect(blank).toContain("\nIn your own words (needed; up to 500 characters):\n");
    expect(blank).toContain("\nIn your own words (needed for 8; up to 500 characters):\n");
    expect(blank).toContain("\nNote for readers (up to 500 characters):\n");
    expect(blank).toContain("--- Trip 2 ---");
    const email = guideText(emailGuide(spec, "https://paidbyyou.nz/about/answering"));
    expect(email).toContain(
      "TYPE OF WORK (1-8)\n  1 Travel between Wellington and home\n  2 Electorate or constituency work",
    );
    expect(email).toContain("  5 Party work in Parliament (such as caucus)");
    expect(email).toContain("  8 Other (your own words needed)");
    expect(email).toContain(
      "Everything else about the answer form is at https://paidbyyou.nz/about/answering.",
    );
    const full = guideText(blockGuide(spec));
    expect(full).toContain("Every line is optional unless its label says needed.");
    expect(full).toContain("Under or over, your answer is still published");
    expect(full).toContain("Don't start a line of your words with --- or ===.");
    expect(full).toContain('"In your own words", "Anything else worth knowing"');
  });

  it("has no block for the web form's question set", () => {
    expect(() => renderBlock({ ...spec, questionSet: 1 })).toThrow("web form");
  });

  it("a blank block publishes nothing", () => {
    const r = parseBlock(blank, spec);
    expect(problems(r)).toContain("Nothing is filled in");
  });
});

describe("round trip", () => {
  it("a filled block parses back to the same answer", () => {
    const text = renderBlock(spec, full);
    const r = ok(parseBlock(text, spec));
    expect(r.action).toBe("explain");
    if (r.action === "explain") expect(r.answer).toEqual(full);
  });

  it("decline and withdraw need no answer", () => {
    const decline = renderActionBlock(spec, "decline");
    expect(decline.split("\n")).toHaveLength(5);
    expect(ok(parseBlock(decline, spec)).action).toBe("decline");
    const w = ok(parseBlock(renderActionBlock(spec, "withdraw", "Sent in error"), spec));
    expect(w).toMatchObject({ action: "withdraw", note: "Sent in error" });
  });
});

describe("lenient on typing", () => {
  const typed = fill([
    ["Where the MP stayed (1-5):", "where the mp stayed - A place the MP rents"],
    ["=== Domestic travel: $12,340 ===\n", "=== Domestic travel: $12,340 ===\n"],
  ]);

  it("accepts words for choices, any case, a dash for the colon", () => {
    const r = ok(parseBlock(typed.replace("Action: explain", "Action: Explain"), spec));
    if (r.action === "explain")
      expect(r.answer.blocks.accommodation_wellington?.arrangement).toBe("rented");
  });

  it("reads $, commas, cents, smart quotes and wrapped words", () => {
    const domestic = blank
      .split("=== Domestic travel: $12,340 ===")[1]!
      .split("--- Taxis and rental cars ---")[0]!;
    const filledDomestic = domestic
      .replace("\nAmount:\n", "\nAmount: $1,240.50\n")
      .replace("\nType of work (1-8):\n", "\nType of work: Electorate or constituency work\n")
      .replace("\nOne-way trips:\n", "\nTrips: 6\n")
      .replace(
        "\nIn your own words (needed for 8; up to 500 characters):\n",
        "\nIn your own words: Flights to the “far north”\nfor electorate clinics,\nwrapped by Outlook\n",
      );
    const r = ok(parseBlock(blank.replace(domestic, filledDomestic), spec));
    if (r.action !== "explain") throw new Error();
    const e = r.answer.blocks.travel!.entries[0]!;
    expect(e).toMatchObject({
      amount_cents: 124_050,
      purpose: "electorate",
      trips: 6,
      row_kind: "scheduled",
      part: "domestic",
    });
    expect(e.detail).toBe('Flights to the "far north" for electorate clinics, wrapped by Outlook');
  });

  it("a repeated Amount starts another row of the same kind", () => {
    const text = fill([
      [
        "--- Hotels and motels ---\n",
        "--- Hotels and motels ---\nAmount: 400\nType of work: 2\nAmount: 300\nType of work: 3\n",
      ],
    ]);
    const r = ok(parseBlock(text, spec));
    if (r.action === "explain")
      expect(r.answer.blocks.accommodation_other!.entries).toMatchObject([
        { amount_cents: 40_000, purpose: "electorate", row_kind: "commercial" },
        { amount_cents: 30_000, purpose: "house", row_kind: "commercial" },
      ]);
  });

  it("finds the office's block above the quoted original, and ignores signatures", () => {
    const filledW = fill([["Where the MP stayed (1-5):", "Where the MP stayed: 3"]]);
    const email = `Hi, our answer is below.\n\n${filledW}\n\nKind regards\nJane's office\n\nFrom: Paid By You\nSent: Monday\n\n${blank}`;
    const r = ok(parseBlock(email, spec));
    if (r.action === "explain")
      expect(r.answer.blocks.accommodation_wellington?.arrangement).toBe("hotel");
  });

  it("normalises quarters and cleans odd characters", () => {
    expect(normaliseQuarter("Q1 2027")).toBe("2027 Q1");
    expect(normaliseQuarter("2027-q1")).toBe("2027 Q1");
    expect(cleanText("a b’c\r\n")).toBe("a b'c\n");
  });

  it("reads the header before the MP is known", () => {
    const found = findBlock(blank);
    if (!found.ok) throw new Error();
    expect(readHeader(found.lines)).toEqual({
      mp: "Jane Smith (jane-smith)",
      slug: "jane-smith",
      quarter: "2027 Q1",
      action: "explain",
    });
  });
});

describe("rows", () => {
  const other = (rows: string) =>
    fill([["=== Other accommodation: $860 ===\n", `=== Other accommodation: $860 ===\n${rows}`]]);
  const entries = (r: ParseResult) =>
    ok(r).action === "explain" && r.ok && r.action === "explain"
      ? r.answer.blocks.accommodation_other!.entries
      : [];

  it("keeps everything up to the next entry in the office's words, over paragraphs", () => {
    const e = entries(
      parseBlock(
        other(
          "--- Hotels and motels ---\nAmount: 500\nType of work: 2\nIn your own words: Hearings in Dunedin.\nNote: the venue was booked late\n\nSecond paragraph.\n\n--- Staying privately ---\nAmount: 300\nType of work: 3\n",
        ),
        spec,
      ),
    );
    expect(e).toHaveLength(2);
    expect(e[0]!.detail).toBe(
      "Hearings in Dunedin. Note: the venue was booked late\n\nSecond paragraph.",
    );
    expect(e[1]!.row_kind).toBe("private");
  });

  it("refuses an entry's own line written after its words, rather than publish it as words", () => {
    const r = parseBlock(
      other(
        "--- Hotels and motels ---\nAmount: 500\nType of work: 2\nIn your own words: Hearings in Dunedin.\nNights: 3\n",
      ),
      spec,
    );
    expect(problems(r)).toContain('"Nights" is written after "In your own words"');
  });

  it("joins a short field wrapped onto the next line", () => {
    const e = entries(
      parseBlock(
        other(
          "--- Hotels and motels ---\nAmount: 500\nType of work: 2\nWhere: Otago, Southland\nand Canterbury\n",
        ),
        spec,
      ),
    );
    expect(e[0]!.regions).toBe("Otago, Southland and Canterbury");
  });

  it("a copied row adds another of the same kind, split by type of work", () => {
    const row = (p: number) => `--- Hotels and motels ---\nAmount: 100\nType of work: ${p}\n`;
    expect(entries(parseBlock(other(row(2) + row(3)), spec))).toMatchObject([
      { row_kind: "commercial", purpose: "electorate" },
      { row_kind: "commercial", purpose: "house" },
    ]);
  });

  it("reads short row headings, and ignores numbers on them", () => {
    expect(
      entries(parseBlock(other("-- Hotel 2 --\nAmount: 100\nType of work: 2\n"), spec)),
    ).toMatchObject([{ row_kind: "commercial" }]);
  });

  it("refuses a row heading that isn't one of the figure's rows", () => {
    expect(
      problems(parseBlock(other("--- Expense 1 ---\nAmount: 100\nType of work: 2\n"), spec)),
    ).toContain('"--- Expense 1 ---" isn\'t one of the rows under Other accommodation');
  });

  it("refuses an Amount with no row heading above it", () => {
    expect(problems(parseBlock(other("Amount: 100\nType of work: 2\n"), spec))).toContain(
      "Start each row with its heading line",
    );
  });

  it("says so when the words came before the Amount", () => {
    const r = parseBlock(
      other(
        "--- Hotels and motels ---\nIn your own words: Hearings\nAmount: 100\nType of work: 2\n",
      ),
      spec,
    );
    expect(problems(r)).toContain('"Amount" is written after "In your own words"');
  });
});

describe("strict on meaning", () => {
  const w = (line: string) => fill([["Where the MP stayed (1-5):", line]]);

  it.each([
    ["an unknown choice", w("Where the MP stayed: 7"), "isn't a choice"],
    ["an unknown label", w("Where the MP stayed: 2\nFavourite colour: blue"), "isn't a field"],
    [
      "a wrong action",
      w("Where the MP stayed: 2").replace("Action: explain", "Action: publish"),
      "Action must be",
    ],
    [
      "a wrong quarter",
      w("Where the MP stayed: 2").replace("Quarter: 2027 Q1", "Quarter: 2026 Q4"),
      'Quarter should be "2027 Q1"',
    ],
    [
      "another MP",
      w("Where the MP stayed: 2").replace("(jane-smith)", "(john-doe)"),
      "This answer is for Jane Smith",
    ],
    [
      "an old figure",
      w("Where the MP stayed: 2").replace("$9,450 ===", "$9,000 ==="),
      "published figure for Wellington accommodation is $9,450",
    ],
    [
      "an unknown section",
      w("Where the MP stayed: 2").replace(
        "=== Whole quarter ===",
        "=== Gifts ===\n=== Whole quarter ===",
      ),
      "isn't one of this MP's figures",
    ],
    [
      "other with no detail",
      w("Where the MP stayed: 5"),
      'You chose "Other" for where the MP stayed',
    ],
    [
      "text over its limit",
      fill([["Note for readers (up to 500 characters):", `Note for readers: ${"x".repeat(501)}`]]),
      "Up to 500 characters",
    ],
  ])("refuses %s", (_, text, message) => {
    expect(problems(parseBlock(text, spec))).toContain(message);
  });

  it("accepts rows over the figure, and says so for the confirmation and the page", () => {
    const text = fill([
      ["--- Hotels and motels ---\n", "--- Hotels and motels ---\nAmount: 900\nType of work: 2\n"],
    ]);
    const r = ok(parseBlock(text, spec));
    if (r.action === "explain")
      expect(r.over).toEqual([
        { title: "Other accommodation", describedCents: 90_000, officialCents: 86_000 },
      ]);
  });

  it("refuses more than 8 rows", () => {
    const nine = Array.from({ length: 9 }, () => "Amount: 50\nType of work: 2\n").join("");
    const text = fill([["--- Hotels and motels ---\n", `--- Hotels and motels ---\n${nine}`]]);
    expect(problems(parseBlock(text, spec))).toContain("has 9 rows");
  });

  it("reads a minus sign as money paid back, and refuses a missing amount and a non-number", () => {
    const base = (v: string) =>
      fill([
        [
          "=== Other accommodation: $860 ===\n",
          `=== Other accommodation: $860 ===\n--- Hotels and motels ---\n${v}\nType of work: 2\n`,
        ],
      ]);
    const r = ok(parseBlock(base("Amount: -50"), spec));
    if (r.action === "explain")
      expect(r.answer.blocks.accommodation_other!.entries[0]).toMatchObject({
        amount_cents: 5_000,
        refund: true,
        row_kind: "commercial",
      });
    expect(problems(parseBlock(base("Amount: lots"), spec))).toContain("isn't an amount");
    expect(problems(parseBlock(base("Nights: 2"), spec))).toContain("row has no Amount");
  });

  it("needs words on every international line", () => {
    const intl = blank
      .split("=== International travel: $4,800 ===")[1]!
      .split("=== VIP transport")[0]!;
    const text = blank.replace(
      intl,
      intl
        .replace("\nAmount:\n", "\nAmount: 4800\n")
        .replace("\nType of work (1-8):\n", "\nType of work: 3\n"),
    );
    expect(problems(parseBlock(text, spec))).toContain(
      "In your own words is needed on every international trip row",
    );
  });

  it("takes Personal only on flights and other scheduled travel", () => {
    const flights = fill([
      [
        "--- Flights and other scheduled travel ---\n",
        "--- Flights and other scheduled travel ---\nAmount: 300\nType of work: personal\n",
      ],
    ]);
    const r = ok(parseBlock(flights, spec));
    if (r.action === "explain")
      expect(r.answer.blocks.travel!.entries[0]).toMatchObject({ purpose: "personal" });
    const taxi = fill([
      [
        "--- Taxis and rental cars ---\n",
        "--- Taxis and rental cars ---\nAmount: 80\nType of work: 7\n",
      ],
    ]);
    expect(problems(parseBlock(taxi, spec))).toContain(
      "personal only applies to flights and other scheduled travel",
    );
  });

  it("takes travel home only on travel in New Zealand", () => {
    const hotel = fill([
      ["--- Hotels and motels ---\n", "--- Hotels and motels ---\nAmount: 80\nType of work: 1\n"],
    ]);
    expect(problems(parseBlock(hotel, spec))).toContain("only applies to travel in New Zealand");
  });

  it("refuses party on its own, which isn't a type of work", () => {
    const text = fill([
      ["--- Own car ---\n", "--- Own car ---\nAmount: 80\nType of work: party\n"],
    ]);
    expect(problems(parseBlock(text, spec))).toContain('"party" isn\'t a choice');
  });

  it("takes a refund on its row without a type of work, and refuses a $0 row", () => {
    const text = (amount: string) =>
      fill([
        [
          "--- Taxis and rental cars ---\n",
          `--- Taxis and rental cars ---\nAmount: ${amount}\nIn your own words: Fare refunded\n`,
        ],
      ]);
    const r = ok(parseBlock(text("−40"), spec));
    if (r.action === "explain")
      expect(r.answer.blocks.travel!.entries[0]).toMatchObject({
        amount_cents: 4_000,
        refund: true,
        row_kind: "taxi_rental",
      });
    expect(problems(parseBlock(text("0"), spec))).toContain("is $0, so the row describes nothing");
  });

  it("still reads the START OF ANSWER and END OF ANSWER lines sent before the rename", () => {
    const old = blank
      .replace("--- START OF ANSWER FORM ---", "--- START OF ANSWER ---")
      .replace("--- END OF ANSWER FORM ---", "--- END OF ANSWER ---");
    expect(findBlock(old).ok).toBe(true);
  });

  it("says what's wrong when the block is missing, broken or only quoted", () => {
    expect(problems(parseBlock("Thanks, all good", spec))).toContain("No answer form was found");
    expect(problems(parseBlock(blank.replace("--- END OF ANSWER FORM ---", ""), spec))).toContain(
      'END OF ANSWER FORM ---" line is missing',
    );
    const quoted = blank
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    expect(problems(parseBlock(quoted, spec))).toContain("inside the quoted part");
  });
});

describe("figures below zero", () => {
  const neg: BlockSpec = {
    ...spec,
    blocks: [
      {
        group: "travel",
        officialCents: 100_000,
        parts: [
          { part: "domestic", officialCents: 150_000 },
          { part: "international", officialCents: -50_000 },
        ],
      },
    ],
    adjustments: [{ group: "accommodation_other", officialCents: -19_800 }],
  };
  it("asks only an optional note, and reads it back", () => {
    const b = renderBlock(neg);
    expect(b).toContain("=== International travel: -$500 (a refund or adjustment) ===");
    expect(b).toContain("=== Other accommodation: -$198 (a refund or adjustment) ===");
    const text = b.replace(
      "Anything worth knowing about this refund (up to 500 characters):",
      "Anything worth knowing about this refund: Repaid after an audit",
    );
    const r = ok(parseBlock(text, neg));
    if (r.action === "explain")
      expect(r.answer.refunds).toEqual([
        { group: "travel", part: "international", note: "Repaid after an audit" },
      ]);
  });
});

describe("refusal", () => {
  it("marks each problem under its line, and keeps what the office typed", () => {
    const text = fill([["Where the MP stayed (1-5):", "Where the MP stayed: 9"]]);
    const r = parseBlock(text, spec);
    if (r.ok) throw new Error();
    const marked = markedBlock(r.lines!, r.problems);
    expect(marked).toMatch(
      /Where the MP stayed: 9\n(?:#.*\n)*?# <<< fix this: Where the MP stayed: "9" isn't a choice/,
    );
    // Sending the marked block back again doesn't keep old marks.
    expect(markedBlock(marked.split("\n"), [])).not.toContain("<<<");
    const reply = refusalText(r.lines, r.problems, "hello@paidbyyou.nz");
    expect(reply).toContain("hasn't been published yet");
    expect(reply).toContain("write to hello@paidbyyou.nz in your own words");
  });
});

describe("htmlToText", () => {
  it("turns Outlook's paragraphs into lines", () => {
    const html =
      '<p class="MsoNormal">--- START OF ANSWER ---</p>\n<p class="MsoNormal">MP: Jane&nbsp;Smith (jane-smith)<o:p></o:p></p><div>Quarter: 2027 Q1<br>Action: explain</div>';
    expect(htmlToText(html).split("\n").filter(Boolean)).toEqual([
      "--- START OF ANSWER ---",
      "MP: Jane Smith (jane-smith)",
      "Quarter: 2027 Q1",
      "Action: explain",
    ]);
  });
});
