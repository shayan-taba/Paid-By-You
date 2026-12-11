import { describe, expect, it } from "vitest";
import { BOM, centsToDollars, csvField, guardText, toCsv, type CsvColumn } from "./csv";

describe("csvField", () => {
  it("quotes only when it has to (RFC 4180)", () => {
    expect(csvField("Travel")).toBe("Travel");
    expect(csvField("Flights, and taxis")).toBe('"Flights, and taxis"');
    expect(csvField('The "big" trip')).toBe('"The ""big"" trip"');
    expect(csvField("Line one\nline two")).toBe('"Line one\nline two"');
    expect(csvField(null)).toBe("");
    expect(csvField(0)).toBe("0");
  });

  it("keeps macrons as they are", () => {
    expect(csvField("Tākuta Ferris")).toBe("Tākuta Ferris");
  });
});

describe("guardText", () => {
  it("stops an office's words being run as a formula", () => {
    expect(guardText('=HYPERLINK("http://x")')).toBe('\'=HYPERLINK("http://x")');
    expect(guardText("+64 trips")).toBe("'+64 trips");
    expect(guardText("-check this")).toBe("'-check this");
    expect(guardText("@here")).toBe("'@here");
    expect(guardText("Flights to Kaitaia")).toBe("Flights to Kaitaia");
  });

  it("leaves numbers alone, so refunds stay negative numbers", () => {
    expect(csvField("-50.00")).toBe("-50.00");
    expect(csvField("=1+1", true)).toBe("'=1+1");
  });
});

describe("toCsv", () => {
  const columns: CsvColumn<{ name: string; cents: number }>[] = [
    { name: "mp", description: "", text: true, value: (r) => r.name },
    { name: "amount_nzd", description: "", value: (r) => centsToDollars(r.cents) },
  ];

  it("writes a byte order mark, a header and CRLF line ends", () => {
    expect(toCsv(columns, [{ name: "Jane Smith", cents: 123456 }])).toBe(
      `${BOM}mp,amount_nzd\r\nJane Smith,1234.56\r\n`,
    );
  });

  it("writes just the header when there are no rows", () => {
    expect(toCsv(columns, [])).toBe(`${BOM}mp,amount_nzd\r\n`);
  });
});

describe("centsToDollars", () => {
  it("gives exact dollars and cents, never floating point noise", () => {
    expect(centsToDollars(123456)).toBe("1234.56");
    expect(centsToDollars(5)).toBe("0.05");
    expect(centsToDollars(0)).toBe("0.00");
    expect(centsToDollars(-1980000)).toBe("-19800.00");
    expect(centsToDollars(-5)).toBe("-0.05");
    expect(centsToDollars(null)).toBe("");
  });
});
