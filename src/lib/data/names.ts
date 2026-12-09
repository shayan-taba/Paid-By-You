/**
 * Name handling shared by the importers, the scheduled checks and the site.
 * Sources print names differently ("Peters, Winston", "Winston Peters", macrons or not,
 * footnote markers), so matching always goes through these helpers.
 */

// Titles and post-nominals that some sources print and others don't. The Member Terms CSV
// says "Hon Shane JONES" and "Rt Hon Winston PETERS"; DIA's
// ministerial files say "Rt Hon Christopher Luxon" and "Simon Court MP"; parliament.nz and
// the parliamentary releases print plain names.
const TITLES =
  /^(?:(?:the|rt|right|hon|honourable|dr|sir|dame|mr|mrs|ms|miss|mx|prof|professor)\.?\s+)+/iu;
const POST_NOMINALS =
  /(?:[\s,]+(?:mp|kc|qc|qso|jp|onz|gnzm|knzm|dnzm|pcnzm|cnzm|onzm|mnzm|qsm|ksc|mbe|obe|cbe))+\.?$/i;

/** Removes leading titles and trailing post-nominals, in either name order. */
export function stripTitles(raw: string): string {
  // Post-nominals come off the whole name first: "Hon Judith Collins, KC" has a comma that
  // isn't the surname separator.
  const clean = raw.replace(/\s+/g, " ").trim().replace(POST_NOMINALS, "").trim();
  const i = clean.indexOf(",");
  if (i === -1) return clean.replace(TITLES, "").replace(POST_NOMINALS, "").trim();
  const surname = clean.slice(0, i).replace(TITLES, "").trim();
  const given = clean
    .slice(i + 1)
    .trim()
    .replace(TITLES, "")
    .replace(POST_NOMINALS, "")
    .trim();
  return `${surname}, ${given}`;
}

// Surname particles kept in lower case when a surname arrives in capitals ("VAN VELDEN").
const PARTICLES = new Set(["van", "von", "der", "den", "de", "du"]);

const hasLetters = (s: string) => /\p{L}/u.test(s);
// "JONES", and also "McCLURE" or "MacINDOE", which the Member Terms CSV prints that way.
const isUpper = (s: string) => {
  const rest = s.replace(/^Ma?c(?=\p{Lu})/u, "");
  return hasLetters(rest) && rest === rest.toUpperCase() && rest !== rest.toLowerCase();
};

/**
 * "JONES" -> "Jones", "WADE-BROWN" -> "Wade-Brown", "O'CONNOR" -> "O'Connor",
 * "MCANULTY" -> "McAnulty", "KANONGATA'A-SUISUIKI" -> "Kanongata'a-Suisuiki".
 */
export function titleCaseSurname(raw: string): string {
  const words = raw.split(" ");
  return words
    .map((word, i) => {
      const lower = word.toLowerCase();
      if (i < words.length - 1 && PARTICLES.has(lower)) return lower;
      return (
        lower
          // Capital at the start and after a hyphen; after an apostrophe only in a one-letter
          // prefix like O' or D' ("O'Connor"), not inside a name ("Kanongata'a").
          .replace(/(^|-)(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())
          .replace(
            /(^|-)(\p{L}['’])(\p{L})/gu,
            (_, sep: string, pre: string, ch: string) => sep + pre + ch.toUpperCase(),
          )
          .replace(/^Mc(\p{L})/u, (_, ch: string) => `Mc${ch.toUpperCase()}`)
      );
    })
    .join(" ");
}

/**
 * Puts a name into "Surname, Given names" form with titles removed, when the surname can be
 * told apart. The Member Terms CSV prints "Hon Dr Ayesha VERRALL": given names first and the
 * surname in capitals, so the trailing capitalised words (two letters or more, so a middle
 * initial isn't taken for one) are the surname. Names that already have a comma keep their
 * order, with a capitalised surname tidied. Anything else is returned with titles removed.
 */
export function listedName(raw: string): string {
  const name = stripTitles(raw.replace(/\(\d+\)/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  const i = name.indexOf(",");
  if (i !== -1) {
    const surname = name.slice(0, i).trim();
    return `${isUpper(surname) ? titleCaseSurname(surname) : surname}, ${name.slice(i + 1).trim()}`;
  }
  const words = name.split(" ");
  let start = words.length;
  while (start > 0) {
    const w = words[start - 1]!;
    if (isUpper(w) && w.replace(/[^\p{L}]/gu, "").length >= 2) start--;
    else if (start < words.length && PARTICLES.has(w.toLowerCase())) start--;
    else break;
  }
  if (start === words.length || start === 0) return name;
  return `${titleCaseSurname(words.slice(start).join(" "))}, ${words.slice(0, start).join(" ")}`;
}

/** Lower case, no macrons, titles or footnote markers, single spaces, ", " separator. */
export function normaliseName(raw: string): string {
  return listedName(raw)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\(\d+\)/g, "")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** "Peters, Winston" -> "Winston Peters". Names without a comma are kept as they are. */
export function toFirstLast(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  const i = clean.indexOf(",");
  return i === -1 ? clean : `${clean.slice(i + 1).trim()} ${clean.slice(0, i).trim()}`;
}

/** Normalised "last, first" and "first last" forms of one name. */
export function nameForms(name: string): string[] {
  return [...new Set([normaliseName(name), normaliseName(toFirstLast(name))])];
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const PARTY_ALIASES: Record<string, string> = {
  maori: "te pati maori",
  "te pati maori": "te pati maori",
  "green of aotearoa": "green",
  act: "act",
  first: "nz first",
};

/**
 * Party names for comparison only: "Labour Party", "Labour" and "labour" are the same,
 * as are "ACT New Zealand" and "ACT", or "Green Party of Aotearoa New Zealand" and "Green Party".
 */
export function normaliseParty(raw: string | null | undefined): string {
  const s = (raw ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\b(the|party|new zealand)\b/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return PARTY_ALIASES[s] ?? s;
}

/** Electorates for comparison only: macrons, case and spacing ignored; "List" means none. */
export function normaliseElectorate(raw: string | null | undefined): string {
  const s = (raw ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return s === "list" ? "" : s;
}

const lettersOnly = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/**
 * Looser key for "Surname, Given names": surname plus the first given name only, letters
 * only. The Member Terms CSV often has full legal names ("Sepuloni, Carmel Jean") where
 * parliament.nz and releases use "Sepuloni, Carmel". Null for names without a comma.
 */
export function shortNameKey(raw: string): string | null {
  const name = listedName(raw);
  const i = name.indexOf(",");
  if (i === -1) return null;
  const first = name
    .slice(i + 1)
    .replace(/\(\d+\)/g, "")
    .trim()
    .split(/\s+/)[0];
  const surname = lettersOnly(name.slice(0, i));
  return surname && first ? `${surname}|${lettersOnly(first)}` : null;
}

/**
 * Every possible shortNameKey for a name. For "Surname, Given" that's just shortNameKey.
 * For a plain "Given Surname" (DIA prints "Hon Brooke van Velden") the surname could start
 * at any word after the first, so each split is offered: "vanvelden|brooke", "velden|brooke".
 * Callers only accept a match when exactly one MP fits.
 */
export function shortNameKeys(raw: string): string[] {
  const name = listedName(raw);
  if (name.includes(",")) return [shortNameKey(name)].filter((k): k is string => !!k);
  const words = name.split(" ").filter(Boolean);
  const first = lettersOnly(words[0] ?? "");
  if (!first) return [];
  return words
    .slice(1)
    .map((_, i) => lettersOnly(words.slice(i + 1).join(" ")))
    .filter(Boolean)
    .map((surname) => `${surname}|${first}`);
}

/** shortNameKey without the separator, to compare with a "surname-firstname" address. */
export function shortNameLetters(name: string): string | null {
  return shortNameKey(name)?.replace("|", "") ?? null;
}

/** Letters of the last path segment: ".../trask-laura/" -> "trasklaura". */
export function profileLetters(url: string): string {
  return lettersOnly(new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "");
}

/**
 * MPs an unmatched name might be: same surname letters, or one surname starting with the
 * other ("Kanongata'a" and "Kanongata'a-Suisuiki"). A hint for review only.
 */
export function surnameCandidates(
  name: string,
  names: { mpId: string; value: string }[],
  limit = 5,
): string[] {
  const surname = lettersOnly(listedName(name).split(",")[0] ?? "");
  if (surname.length < 3) return [];
  const hits = new Set<string>();
  for (const n of names) {
    const listed = listedName(n.value);
    if (!listed.includes(",")) continue;
    const other = lettersOnly(listed.split(",")[0]!);
    if (other.length >= 3 && (other.startsWith(surname) || surname.startsWith(other)))
      hits.add(n.mpId);
  }
  return [...hits].slice(0, limit);
}
