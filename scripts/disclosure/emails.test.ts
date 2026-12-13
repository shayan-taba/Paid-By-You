import { describe, expect, it } from "vitest";
import {
  answerConfirmationEmail,
  invitationEmail,
  reminderEmail,
  type InvitationEmail,
} from "./emails";

const base: InvitationEmail = {
  mpName: "Aroha Tāne",
  source: "parliament",
  periodStart: "2027-01-01",
  periodEnd: "2027-03-31",
  deadline: new Date("2027-05-02T11:59:59Z"), // end of 2 May NZST... shown as NZ date
  link: "https://example.nz/respond/abc",
  blocks: [
    {
      group: "travel",
      officialCents: 1234500,
      outlier: true,
      outlierRule: "More than twice the median for comparable MPs this quarter",
    },
    { group: "accommodation_wellington", officialCents: 50000, outlier: false, outlierRule: null },
  ],
  firstOfTerm: true,
};
const from = { name: "Alex", contact: "hello@example.nz", siteUrl: "https://example.nz" };

describe("invitation email", () => {
  const { subject, text } = invitationEmail(base, from);

  it("opens with who is writing and why, then both ways to answer", () => {
    const lines = text.split("\n");
    expect(lines[0]).toBe("Kia ora Aroha Tāne MP,");
    expect(lines[2]).toContain("I'm Alex, and I run Paid By You");
    const seen = lines.find((l) => l.startsWith("Readers see your answers next to your figures"));
    expect(seen).toContain('"not described by the office"');
    expect(lines[4]).toContain("Parliament has published your expenses for Jan–Mar 2027");
    const online = text.indexOf("Online (recommended): https://example.nz/respond/abc");
    const reply = text.indexOf("Or reply to this email. Copy the questions below");
    const firstQuestion = text.indexOf("1. Travel");
    expect(online).toBeGreaterThan(text.indexOf("You can also decline"));
    expect(reply).toBeGreaterThan(online);
    expect(firstQuestion).toBeGreaterThan(reply);
  });

  it("states the facts calmly, including what declining shows, with no easy out", () => {
    expect(text).toContain(
      'You can also decline, online or by replying to this email. Your figures then show "Declined" for Jan–Mar 2027.',
    );
    expect(text).not.toMatch(/voluntary|Official Information Act|rather not|up to you/i);
    expect(text).toContain("Online answers are published the moment you submit them");
    expect(text).toContain("every emailed reply is read and entered by hand");
    expect(text).toContain('your figures are marked "No response"');
    expect(text).toContain("Sunday, 2 May 2027");
    expect(text).not.toMatch(/urgent|act now|final notice|immediately/i);
  });

  it("numbers the questions with the MP's figures, and doesn't ask about flags", () => {
    expect(text).toContain("1. Travel: $12,345");
    expect(text).toContain("2. Wellington accommodation: $500");
    expect(text).not.toMatch(/comparison rule|main reason/);
    expect(text).toContain("3. Family travel");
    expect(text).toContain("4. A note for readers (optional)");
  });

  it("says what's in it for the MP, and how to check it's genuine", () => {
    expect(text).toContain("in your words rather than someone else's");
    expect(text).toContain("I'll never ask for a password, payment or bank details");
    expect(text).toContain("https://example.nz/about");
  });

  it("reads like a form: expense lines and refund lines, up to 8 together, with an example", () => {
    expect(text).toContain(
      "Up to 8 lines, expenses and refunds together. Most will be expense lines. Use a refund line only for money paid back or corrected.",
    );
    // Each field says its rule; the numbers stand for the type of work listed in the rules.
    expect(text).toMatch(
      /Expense line \(copy it for each one\):\n\s+Amount: \$\n\s+Type of work \(1–5\):\n\s+Number of trips \(whole number\):\n\s+Where \(NZ regions or cities, or countries\):\n\s+In your own words \(needed for 5, recommended otherwise\):/,
    );
    // A refund line comes after the example, and says it has only three fields.
    expect(text).toMatch(
      /For example: [^\n]*\n\n\s+Refund line \(copy it for each one\)\. Only these fields:\n\s+Amount taken off: −\$\n\s+Type of work \(1–5, optional\):\n\s+In your own words:/,
    );
    expect(text).not.toContain("**");
    expect(text).toContain(
      "For example: Amount: $1,240 · Type of work: Electorate or constituency work",
    );
    expect(text).toContain("Plain sentences are fine too");
  });

  it("makes clear what the Wellington accommodation question asks", () => {
    expect(text).toContain(
      "Where did the MP stay in Wellington? (1) a home the MP owns, (2) a place the MP rents, (3) hotels, (4) something else\n      Answer (1–4):\n      Anything else worth knowing (needed for 4, optional otherwise):",
    );
    expect(text).toContain("One answer covers the whole figure.");
    expect(text).toContain('"In your own words" is needed when the type of work is 5 (other)');
  });

  it("sums up the terms and links to them", () => {
    expect(text).toContain("Your answer is published exactly as written");
    expect(text).toMatch(/Terms for offices: \S+\/office\/terms/);
  });

  it("acknowledges nil figures without asking about them", () => {
    expect(text).toContain("Nil this quarter, so nothing to explain: Other accommodation.");
  });

  it("has one plain link and no tracking", () => {
    const links = text.match(/https?:\/\/\S+/g) ?? [];
    expect(links.every((l) => l.startsWith("https://example.nz"))).toBe(true);
    expect(text).not.toMatch(/utm_|bit\.ly|tinyurl/);
    expect(subject).toBe("Your Jan–Mar 2027 expenses: questions from Paid By You");
  });

  it("asks ministers about DIA figures, with who travelled", () => {
    const dia = invitationEmail({ ...base, source: "executive", firstOfTerm: false }, from).text;
    expect(dia).toContain("YOUR MINISTERIAL (DIA) FIGURES");
    expect(dia).toContain(
      "The Department of Internal Affairs has published your ministerial expenses",
    );
    expect(dia).toContain("share was for the minister, staff and spouse");
    expect(dia).not.toContain("Family travel");
    expect(dia).toContain("I'm Alex from Paid By You");
  });
});

describe("without a sender name", () => {
  it("writes as the Paid By You team", () => {
    const { text } = invitationEmail(base, { ...from, name: "" });
    expect(text).toContain("We're Paid By You (https://example.nz), an independent site");
    expect(text).toContain("We're inviting you");
    expect(text).toContain("We'll never ask for a password");
    expect(text).toContain("and we'll add them.");
    expect(text.trimEnd().split("\n").at(-2)).toBe("The Paid By You team");
    expect(text).not.toMatch(/\bI('m|'ll)?\b/);
    const reminder = reminderEmail({ ...base, answeredSoFar: 2 }, { ...from, name: "" }).text;
    expect(reminder).toContain("simply reply to our first email");
  });
});

describe("reminder email", () => {
  it("gives a count, never names", () => {
    const { text } = reminderEmail({ ...base, answeredSoFar: 18 }, from);
    expect(text).toContain("18 MPs have answered so far this quarter.");
    expect(reminderEmail({ ...base, answeredSoFar: 1 }, from).text).toContain("1 MP has answered");
  });

  it("splits travel into its parts, and shows inter-parliamentary travel without asking", () => {
    const split = invitationEmail(
      {
        ...base,
        blocks: [
          {
            group: "travel",
            officialCents: 235000,
            outlier: false,
            outlierRule: null,
            parts: [
              { part: "domestic", officialCents: 35000, vipCents: 5000 },
              { part: "international", officialCents: 200000, vipCents: 0 },
            ],
          },
          {
            group: "reported_separately",
            officialCents: 400000,
            outlier: false,
            outlierRule: null,
          },
        ],
      },
      from,
    ).text;
    // Each part on its own line after a blank one, with the lines rule said once.
    expect(split).toContain("Up to 8 lines for each part, expenses and refunds together.");
    expect(split).toContain(
      "\n\n   Domestic travel: $350 (includes $50 of VIP transport)\n   Expense line",
    );
    expect(split).toContain("\n\n   International travel: $2,000\n   Expense line");
    expect(split).toContain("Refund line (copy it for each one, under the part it belongs to)");
    expect(split).toContain("Where (countries or cities):");
    expect(split).toContain("Inter-parliamentary travel: $4,000. These are official delegations");
    expect(split).toContain("2. Family travel");
  });

  it("shows a negative figure as a refund or adjustment, not as nil, and doesn't ask about it", () => {
    const text = invitationEmail(
      {
        ...base,
        blocks: [
          {
            group: "travel",
            officialCents: 300000,
            outlier: false,
            outlierRule: null,
            parts: [
              { part: "domestic", officialCents: -200000, vipCents: 0 },
              { part: "international", officialCents: 500000, vipCents: 0 },
            ],
          },
        ],
        adjustments: [{ group: "accommodation_wellington", officialCents: -1980000 }],
      },
      from,
    ).text;
    expect(text).toContain(
      "Domestic travel: -$2,000 (a refund or adjustment)\n      Nothing to explain. Anything worth knowing about this refund (optional):",
    );
    // A whole negative figure is numbered at the same level as the questions.
    expect(text).toContain(
      "2. Wellington accommodation: -$19,800 (a refund or adjustment)\n   Nothing to explain. Anything worth knowing about this refund (optional):",
    );
    expect(text).toContain("3. Family travel");
    expect(text).toContain("Nil this quarter, so nothing to explain: Other accommodation.");
    expect(text).not.toMatch(/Nil this quarter.*Wellington/);
  });
});

describe("HTML version", () => {
  const { text, html } = invitationEmail(base, from);

  it("writes the link out in full, with no banner, button, images, scripts or tracking", () => {
    expect(html).toContain('<a href="https://example.nz/respond/abc"');
    expect(html).toContain(
      'Answer online (recommended):</strong> <a href="https://example.nz/respond/abc" style="color:#1D4F73;">https://example.nz/respond/abc</a>',
    );
    expect(html).not.toMatch(/<img|<script|<link |@import|url\(|bgcolor|background:#5B3A84/i);
  });

  it("opens with the site name as text, styled like the logo", () => {
    expect(html).toContain('Paid By <span style="color:#5B3A84;">You</span>');
  });

  it("shows the figures in a table and keeps the fill-in lines", () => {
    expect(html).toContain("Your figures");
    expect(html).toContain("$12,345");
    expect(html).toContain("1. Travel: $12,345");
    expect(html).toContain("Amount: $");
    expect(html).toContain("Type of work:");
  });

  it("says nothing the text version doesn't", () => {
    for (const phrase of [
      'Your figures then show "Declined"',
      "Terms for offices: ",
      "https://example.nz/office/terms",
      "never ask for a password, payment or bank details",
      "Ngā mihi,",
    ]) {
      expect(text).toContain(phrase);
      expect(html).toContain(phrase);
    }
  });

  it("escapes names", () => {
    const { html: h } = invitationEmail({ ...base, mpName: "A <b>&</b> B" }, from);
    expect(h).toContain("Kia ora A &lt;b&gt;&amp;&lt;/b&gt; B MP,");
  });

  it("gives the reminder the same plain link", () => {
    const r = reminderEmail({ ...base, answeredSoFar: 3 }, from);
    expect(r.html).toContain('<a href="https://example.nz/respond/abc"');
    expect(r.html).toContain("3 MPs have answered so far");
  });
});

describe("answering rules and the reply option", () => {
  const { text, html } = invitationEmail(base, from);

  it("lists the rules as points before the questions, including privacy and partial answers", () => {
    const rules = text.slice(text.indexOf("THE QUESTIONS"), text.indexOf("1. Travel"));
    expect(rules.match(/^- /gm)).toHaveLength(5);
    expect(rules).toContain(
      "Type of work: (1) electorate or constituency work, (2) select committee, (3) party or caucus, (4) other parliamentary business, (5) other. Give the number or the words.",
    );
    expect(rules).toContain(
      "- Emailed answers are published exactly as written, without edits. If something doesn't follow these rules, I'll ask you to fix it before it's published.",
    );
    expect(rules).toContain("- Readers will look for specifics");
    expect(rules).toContain(
      "Leave out anything that could put someone's safety or privacy at risk",
    );
    expect(rules).toContain(
      "- You can submit without answering every question or explaining every dollar.",
    );
    expect(rules).toContain('"not described by the office"');
    expect(html).toMatch(/<ul[^>]*>(\s*<li[^>]*>[^<]+<\/li>){5}\s*<\/ul>/);
  });

  it("puts replying by email in bold", () => {
    expect(html).toContain("<strong>Or reply to this email.</strong> Copy the questions");
    const reminder = reminderEmail({ ...base, answeredSoFar: 3 }, from).html;
    expect(reminder).toContain("<strong>simply reply to my first email</strong>");
  });
});

describe("VIP transport", () => {
  const vip = invitationEmail(
    {
      ...base,
      blocks: [
        {
          group: "travel",
          officialCents: 240000,
          outlier: false,
          outlierRule: null,
          parts: [
            { part: "domestic", officialCents: 30000, vipCents: 0 },
            { part: "international", officialCents: 200000, vipCents: 0 },
            { part: "vip", officialCents: 10000, vipCents: 0 },
          ],
        },
      ],
    },
    from,
  );

  it("asks for one description of the whole VIP amount, with no lines", () => {
    expect(vip.text).toContain(
      "   VIP transport: $100\n   VIP transport is the chauffeured car service. One answer covers the whole amount.\n      What was the VIP transport for? (optional, up to 300 characters):",
    );
    const after = vip.text.slice(vip.text.indexOf("VIP transport: $100"));
    expect(after.slice(0, after.indexOf("For example"))).not.toContain("Expense line");
  });

  it("shows each part's name in bold in the HTML", () => {
    expect(vip.html).toContain("<strong>Domestic travel: $300</strong>");
    expect(vip.html).toContain("<strong>VIP transport: $100</strong>");
    expect(vip.html).toContain("<strong>expense lines</strong>");
  });
});

describe("confirmation after an emailed reply is entered", () => {
  const answer = {
    note: "Busy quarter.",
    family_trips: 1,
    blocks: {
      travel: {
        entries: [
          {
            amount_cents: 124000,
            purpose: "electorate" as const,
            trips: 6,
            regions: "Northland",
            detail: "Clinics",
            part: "domestic" as const,
          },
          {
            amount_cents: 20000,
            refund: true,
            detail: "Cancelled flight",
            part: "domestic" as const,
          },
        ],
        vip_detail: "Car to events",
      },
      accommodation_wellington: { entries: [], arrangement: "rented" as const },
    },
  };
  const c = answerConfirmationEmail(
    {
      mpName: "Aroha Tāne",
      periodStart: "2027-01-01",
      periodEnd: "2027-03-31",
      kind: "answered",
      pageUrl: "https://example.nz/mps/aroha-tane/2027-q1",
      answer,
      familyAsked: true,
    },
    from,
  );

  it("lists what was entered, line by line, so the office can check it", () => {
    expect(c.subject).toBe("Published: your answer about your Jan–Mar 2027 expenses");
    expect(c.text).toContain("I've published your office's answer");
    expect(c.text).toContain("https://example.nz/mps/aroha-tane/2027-q1");
    expect(c.text).toContain(
      'Travel, domestic travel:\n  - $1,240 · Electorate or constituency work · 6 trips · Northland · "Clinics"\n  - Refund or adjustment −$200 · "Cancelled flight"',
    );
    expect(c.text).toContain('Travel, VIP transport: "Car to events"');
    expect(c.text).toContain("Wellington accommodation: Rented");
    expect(c.text).toContain("Family travel: 1 trip");
    expect(c.text).toContain('Note for readers: "Busy quarter."');
  });

  it("says how to correct it", () => {
    expect(c.text).toContain("If anything doesn't match, reply to this email and I'll correct it.");
    expect(c.text).toContain("the earlier one stays visible");
  });

  it("confirms a decline too", () => {
    const d = answerConfirmationEmail(
      {
        mpName: "Aroha Tāne",
        periodStart: "2027-01-01",
        periodEnd: "2027-03-31",
        kind: "declined",
        pageUrl: "https://example.nz/mps/aroha-tane/2027-q1",
        familyAsked: true,
      },
      from,
    );
    expect(d.text).toContain("I've recorded that you declined to answer");
    expect(d.text).not.toContain("What was entered");
  });
});
