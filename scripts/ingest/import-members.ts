/**
 * Import MPs and their terms from the data.govt.nz "Members of Parliament - Member Terms"
 * CSV (CC BY 4.0, Parliamentary Service). Run this before importing expense releases (ADR-013).
 *
 * Dry run (default):
 *   pnpm import:members --terms data/member-terms.csv
 * Then add --commit. Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 *
 * Safe to re-run with each update of the file: MPs are matched by MemberID, terms by MP,
 * Parliament and start date. Anything with manual_override set is left alone.
 *
 * Provisional MPs (added from parliament.nz or a release before this file listed them) are
 * never linked silently. The dry run suggests links by name in the review file; re-run with
 * --accept-links to apply them. A wrong suggestion: fix it in Supabase Studio first (or
 * set mp_identifiers by hand), then re-run.
 *
 * When an MP is linked, the provisional term for the same Parliament is replaced by the
 * CSV's term (status sworn_in, or ended with the date and reason from the file).
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createScriptClient, describeError } from "../lib/db";
import { shortNameKey, slugify } from "../../src/lib/data/names";
import { markApplied, pendingDecisions, raiseReviewItems } from "../../src/lib/data/review";
import { buildMembers, nameVariants, parseTerms, type Member } from "./members";

const linkKey = (memberId: string, mpId: string) => `link:${memberId}:${mpId}`;

const { values: args } = parseArgs({
  options: {
    terms: { type: "string" },
    since: { type: "string", default: "54" }, // ADR-004: 54th Parliament onward
    commit: { type: "boolean", default: false },
    "accept-links": { type: "boolean", default: false },
    batch: { type: "string" }, // review batch name; defaults to the file name
  },
});

const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

type DbMp = {
  id: string;
  slug: string;
  full_name: string;
  member_id: string | null;
  manual_override: boolean;
};
type DbTerm = {
  id: number;
  mp_id: string;
  parliament_no: number;
  started_on: string;
  source: string;
  status: string;
  flagged_reason: string | null;
  flagged_at: string | null;
  manual_override: boolean;
};

/** Provisional MPs (no MemberID) whose known names match exactly one member in the file. */
function suggestLinks(members: Member[], mps: DbMp[], names: Map<string, string[]>) {
  const provisional = mps.filter((m) => !m.member_id);
  const links = new Map<string, DbMp>(); // memberId -> provisional MP
  const ambiguous: string[] = [];
  for (const p of provisional) {
    const pNames = new Set(names.get(p.id) ?? []);
    let hits = members.filter((m) => nameVariants(m).some((v) => pNames.has(v)));
    if (hits.length === 0) {
      // CSV names are often full legal names: compare surname and first given name.
      const pShort = new Set([...pNames].map(shortNameKey).filter(Boolean));
      hits = members.filter((m) => m.terms.some((t) => pShort.has(shortNameKey(t.name))));
    }
    if (hits.length === 1) links.set(hits[0]!.memberId, p);
    else if (hits.length > 1)
      ambiguous.push(`${p.full_name}: ${hits.map((h) => h.memberId).join(", ")}`);
  }
  return {
    links,
    ambiguous,
    unmatched: provisional.filter((p) => ![...links.values()].includes(p)),
  };
}

async function main() {
  if (!args.terms) throw new Error("Required: --terms <Member Terms CSV>");
  const members = buildMembers(parseTerms(await readFile(args.terms, "utf8")), Number(args.since));
  const parliaments = [...new Set(members.flatMap((m) => m.terms.map((t) => t.parliament)))].sort();

  const db = createScriptClient();

  const [{ data: mps, error: e1 }, { data: ids, error: e2 }, { data: terms, error: e3 }] =
    await Promise.all([
      db.from("mps").select("id, slug, full_name, member_id, manual_override"),
      db.from("mp_identifiers").select("mp_id, kind, value"),
      db
        .from("mp_terms")
        .select(
          "id, mp_id, parliament_no, started_on, source, status, flagged_reason, flagged_at, manual_override",
        ),
    ]);
  if (e1 || e2 || e3) throw e1 ?? e2 ?? e3;

  const names = new Map<string, string[]>();
  for (const i of ids.filter((i) => i.kind === "name")) {
    names.set(i.mp_id, [...(names.get(i.mp_id) ?? []), i.value]);
  }
  const { links, ambiguous, unmatched } = suggestLinks(members, mps as DbMp[], names);
  const byMemberId = new Map(
    mps.filter((m) => m.member_id).map((m) => [m.member_id as string, m as DbMp]),
  );

  // Every suggested link goes to the review queue (pnpm review).
  const batch = args.batch ?? `member terms ${args.terms.split(/[\\/]/).at(-1)}`;
  const membersById = new Map(members.map((m) => [m.memberId, m]));
  const raised = await raiseReviewItems(
    db,
    [...links].map(([memberId, p]) => {
      const m = membersById.get(memberId)!;
      return {
        kind: "suggested_link" as const,
        source: "member_terms",
        batch,
        dedupeKey: linkKey(memberId, p.id),
        title: `Is provisional "${p.full_name}" the CSV's ${m.nameAsListed} (MemberID ${memberId})?`,
        detail:
          `Parliaments in the CSV: ${m.terms.map((t) => t.parliament).join(", ")}. ` +
          `Party ${m.party ?? "none"}, ${m.electorate ?? "List"}.`,
        mpId: p.id,
        payload: { memberId },
      };
    }),
  );
  if (raised.created) console.log(`${raised.created} new items in the review queue (pnpm review).`);

  const reviewPath = `${args.terms}.review.csv`;
  await writeFile(
    reviewPath,
    ["action,member_id,full_name,party,electorate,parliaments,latest_vacated,existing_slug"]
      .concat(
        members.map((m) => {
          const existing = byMemberId.get(m.memberId);
          const link = links.get(m.memberId);
          const action = existing
            ? existing.manual_override
              ? "skip (manual override)"
              : "update"
            : link
              ? args["accept-links"]
                ? "link provisional MP"
                : "SUGGESTED LINK (use --accept-links)"
              : "create";
          return [
            action,
            m.memberId,
            csv(m.fullName),
            csv(m.party),
            csv(m.electorate ?? "List"),
            csv(m.terms.map((t) => t.parliament).join(" ")),
            m.terms.at(-1)?.vacatedOn ?? "",
            existing?.slug ?? link?.slug ?? "",
          ].join(",");
        }),
        ambiguous.map((a) => `AMBIGUOUS (skipped),,${csv(a)},,,,,`),
        unmatched.map((p) => `provisional MP not in this file,,${csv(p.full_name)},,,,,${p.slug}`),
      )
      .join("\n") + "\n",
  );
  console.log(
    `${members.length} MPs with terms in Parliaments ${parliaments.join(", ")}. ` +
      `${links.size} provisional MPs can be linked, ${ambiguous.length} ambiguous, ` +
      `${unmatched.length} not in this file yet. Review ${reviewPath}`,
  );

  if (!args.commit) {
    console.log("Dry run. Re-run with --commit after checking the review file.");
    return;
  }

  const slugs = new Set(mps.map((m) => m.slug));
  const knownNames = new Set(ids.filter((i) => i.kind === "name").map((i) => i.value));
  const termsByMp = new Map<string, DbTerm[]>();
  for (const t of terms as DbTerm[]) termsByMp.set(t.mp_id, [...(termsByMp.get(t.mp_id) ?? []), t]);
  let created = 0;
  let linked = 0;
  let skipped = 0;
  let pending = 0;
  let termsSaved = 0;

  const decisions = await pendingDecisions(db, ["suggested_link"]);
  const applied: number[] = [];

  for (const m of members) {
    let mp: DbMp | undefined = byMemberId.get(m.memberId);
    if (!mp && links.has(m.memberId)) {
      // A provisional MP probably is this member. Never create a second record for them:
      // link only when I've checked the suggestion, otherwise leave it for the next run.
      const provisional = links.get(m.memberId)!;
      const d = decisions.get(linkKey(m.memberId, provisional.id));
      if (d) applied.push(d.id);
      if (args["accept-links"] || d?.status === "accepted") {
        mp = provisional;
        linked++;
      } else if (d?.status !== "rejected") {
        pending++;
        continue;
      }
      // Rejected: a different person, so the CSV member gets their own record below.
    }
    if (mp?.manual_override) {
      skipped++;
      continue;
    }

    const details = {
      member_id: m.memberId,
      full_name: m.fullName,
      party: m.party,
      electorate: m.electorate,
      source: "member_terms" as const,
    };
    let mpId: string;
    if (mp) {
      const { error } = await db.from("mps").update(details).eq("id", mp.id);
      if (error) throw error;
      mpId = mp.id;
    } else {
      let slug = slugify(m.fullName);
      if (slugs.has(slug)) slug = `${slug}-${m.memberId}`;
      slugs.add(slug);
      const { data, error } = await db
        .from("mps")
        .insert({ ...details, slug })
        .select("id")
        .single();
      if (error) throw error;
      mpId = data.id;
      created++;
    }

    const newNames = nameVariants(m).filter((v) => !knownNames.has(v));
    if (newNames.length) {
      const { error } = await db
        .from("mp_identifiers")
        .insert(newNames.map((value) => ({ mp_id: mpId, kind: "name", value })));
      if (error) throw error;
      newNames.forEach((v) => knownNames.add(v));
    }

    const existingTerms = termsByMp.get(mpId) ?? [];
    const locked = existingTerms.filter((t) => t.manual_override);
    const isLocked = (parliament: number, startedOn: string) =>
      locked.some((t) => t.parliament_no === parliament && t.started_on === startedOn);

    // The CSV replaces provisional terms (from parliament.nz or by hand) for the same Parliament.
    const csvParliaments = new Set(m.terms.map((t) => t.parliament));
    const provisional = existingTerms
      .filter(
        (t) =>
          t.source !== "member_terms" && !t.manual_override && csvParliaments.has(t.parliament_no),
      )
      .map((t) => t.id);
    if (provisional.length) {
      const { error } = await db.from("mp_terms").delete().in("id", provisional);
      if (error) throw error;
    }

    const rows = m.terms
      .filter((t) => !isLocked(t.parliament, t.electedOn))
      .map((t) => {
        // An older file still shows a term as open after a check flagged it: keep the flag.
        const flagged = !t.vacatedOn
          ? existingTerms.find(
              (e) =>
                e.parliament_no === t.parliament &&
                e.started_on === t.electedOn &&
                e.status === "flagged",
            )
          : undefined;
        return {
          mp_id: mpId,
          parliament_no: t.parliament,
          party: t.party,
          electorate: t.electorate,
          election_method: t.method,
          started_on: t.electedOn,
          ended_on: t.vacatedOn,
          reason_for_leaving: t.reasonForLeaving,
          status: t.vacatedOn ? "ended" : flagged ? "flagged" : "sworn_in",
          source: "member_terms" as const,
          flagged_reason: flagged?.flagged_reason ?? null,
          flagged_at: flagged?.flagged_at ?? null,
        };
      });
    const { error: termErr } = await db
      .from("mp_terms")
      .upsert(rows, { onConflict: "mp_id,parliament_no,started_on" });
    if (termErr) throw termErr;
    termsSaved += rows.length;
  }

  await markApplied(db, applied);

  console.log(
    `${created} MPs created, ${linked} provisional MPs linked, ${skipped} skipped (manual override), ` +
      `${termsSaved} terms saved.` +
      (pending
        ? ` ${pending} suggested links waiting: decide them with pnpm review, then re-run.`
        : ""),
  );
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
