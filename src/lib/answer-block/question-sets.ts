/**
 * Question sets (ADR-020). Each round records the set its questions were asked in, and that
 * never changes once invitations are out. When the Speaker's rules change what's worth asking,
 * a new set is added here and new rounds use it; older quarters keep reading and showing their
 * own. Keys (types of work, row kinds, arrangements) are only ever added, never renamed or
 * removed, so every stored answer keeps its meaning.
 */
import {
  DOMESTIC_ROWS,
  ROW_KINDS,
  type Arrangement,
  type Purpose,
  type RowKind,
} from "../validation/answer";

export type QuestionSetId = 1 | 2;

/** The set new rounds use. */
export const CURRENT_QUESTION_SET: QuestionSetId = 2;

/** A fixed row: what it's called and what it asks besides Amount and Type of work. */
export type RowDef = {
  kind: RowKind;
  title: string;
  trips?: true;
  nights?: true;
  /** "Trip 1", "Trip 2": one row per trip, numbered with this name. Other rows are named by
   * their title. */
  numbered?: string;
  /** The office's own words are needed, not optional. */
  wordsRequired?: true;
  /** Other words an office might write as the row's heading. */
  aliases?: string[];
  /** What the row covers, for the guide. */
  hint?: string;
  /** How many copies a blank block holds. One unless said. */
  prefill?: number;
};

export type PurposeChoice = { key: Purpose; words: string; rows?: RowKind[] };

export type QuestionSet = {
  id: QuestionSetId;
  /** Answered by email with the answer block. Set 1 was the web form's. */
  byEmail: boolean;
  purposes: PurposeChoice[];
  wellington: { key: Arrangement; words: string }[];
  /** Rows by section: "travel:domestic", "travel:international", "travel" (not split), and
   * "accommodation_other". */
  rows: Record<string, RowDef[]>;
};

const row = (kind: RowKind, extra: Omit<RowDef, "kind" | "title"> = {}): RowDef => ({
  kind,
  title: ROW_KINDS[kind],
  ...extra,
});

const SCHEDULED = row("scheduled", {
  trips: true,
  aliases: ["flights", "flight", "scheduled travel", "airfares"],
  hint: "Flights, and trains, buses or ferries on a timetable. Count one-way trips: a return trip is 2.",
});
const TAXI = row("taxi_rental", {
  aliases: ["taxis", "taxi", "rental cars", "rental car"],
  hint: "Taxis, ride-share and rental cars.",
});
const CAR = row("own_car", {
  aliases: ["car", "private car", "mileage"],
  hint: "Mileage, road tolls and parking for a private car.",
});
const TRIP = row("trip", {
  numbered: "Trip",
  prefill: 2,
  wordsRequired: true,
  aliases: ["trip"],
  hint: "One entry for each trip abroad. Two are ready; copy one for a third.",
});

const SET_2: QuestionSet = {
  id: 2,
  byEmail: true,
  purposes: [
    { key: "travel_home", words: "travel between Wellington and home", rows: DOMESTIC_ROWS },
    { key: "electorate", words: "electorate or constituency work" },
    { key: "house", words: "House and select committee business" },
    { key: "portfolio", words: "portfolio or spokesperson work" },
    { key: "party", words: "party work in Parliament (such as caucus)" },
    { key: "functions", words: "official functions, events and conferences" },
    { key: "personal", words: "personal (scheduled domestic travel only)", rows: ["scheduled"] },
    { key: "other", words: "other" },
  ],
  wellington: [
    { key: "owned", words: "a home the MP owns" },
    { key: "rented", words: "a place the MP rents" },
    { key: "hotel", words: "hotels or serviced apartments" },
    { key: "private", words: "non-commercial, such as a private home" },
    { key: "other", words: "a mix, or something else" },
  ],
  rows: {
    "travel:domestic": [SCHEDULED, TAXI, CAR],
    "travel:international": [TRIP],
    travel: [SCHEDULED, TAXI, CAR, TRIP],
    accommodation_other: [
      row("commercial", {
        nights: true,
        aliases: ["hotels", "hotel", "motels", "motel", "commercial"],
        hint: "Hotels, motels, serviced apartments and other paid places to stay.",
      }),
      row("private", {
        nights: true,
        aliases: [
          "staying privately",
          "private",
          "non commercial",
          "friends or family",
          "staying with friends or family",
          "non commercial accommodation",
        ],
        hint: "Anywhere that isn't commercial, such as staying in a private home.",
      }),
    ],
  },
};

/** The web form's set, kept so its answers still read with their own choices. */
const SET_1: QuestionSet = {
  id: 1,
  byEmail: false,
  purposes: [
    { key: "electorate", words: "electorate or constituency work" },
    { key: "select_committee", words: "select committee" },
    { key: "party", words: "caucus" },
    { key: "parliamentary_other", words: "other parliamentary business" },
    { key: "other", words: "other" },
  ],
  wellington: [
    { key: "owned", words: "a home the MP owns" },
    { key: "rented", words: "a place the MP rents" },
    { key: "hotel", words: "hotels" },
    { key: "other", words: "something else" },
  ],
  rows: {},
};

export const QUESTION_SETS: Record<QuestionSetId, QuestionSet> = { 1: SET_1, 2: SET_2 };

export function questionSet(id: QuestionSetId | undefined): QuestionSet {
  return QUESTION_SETS[id ?? CURRENT_QUESTION_SET];
}

/** Whether a type of work can be chosen on a row of this kind. */
export const purposeFits = (p: PurposeChoice, kind: RowKind | undefined) =>
  !p.rows || (kind != null && p.rows.includes(kind));
