/**
 * Import the incoming Parliament from the parliament.nz current MPs page, before the
 * data.govt.nz Member Terms CSV has caught up with the election (ADR-013).
 *
 * Dry run (default), writes a review CSV:
 *   pnpm mps:import-current --parliament 55 --elected-on 2026-11-07
 *   pnpm mps:import-current --parliament 55 --elected-on 2026-11-07 --html saved-page.html
 * Then add --commit. Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 *
 * Run `pnpm import:members` for the previous Parliament first, so returning MPs are matched
 * instead of duplicated. After the swearing-in, re-run with --sworn-in to update statuses.
 *
 * What --commit does:
 * - returning MPs get a term for the new Parliament (status elected, source parliament_nz)
 *   and their profile and photo URLs recorded;
 * - new MPs are created as provisional records (source parliament_nz, no MemberID);
 * - open terms in earlier Parliaments whose MP isn't on the page are flagged "not returned",
 *   not ended. The CSV fills in the real end date later.
 * Rows with manual_override set are never touched. Ambiguous names are skipped and listed.
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createScriptClient, describeError } from "../lib/db";
import { nameForms, slugify } from "../../src/lib/data/names";
import {
  markApplied,
  pendingDecisions,
  raiseReviewItems,
  type NewReviewItem,
} from "../../src/lib/data/review";
import { loadCurrentMps } from "./current-mps-page";
import { planIncoming, type KnownMp, type KnownTerm } from "./incoming";

const { values: args } = parseArgs({
  options: {
    parliament: { type: "string" },
    "elected-on": { type: "string" },
    html: { type: "string" },
    headed: { type: "boolean", default: false },
    "sworn-in": { type: "boolean", default: false },
    commit: { type: "boolean", default: false },
    "allow-no-csv": { type: "boolean", default: false },
    "accept-loose": { type: "boolean", default: false }, // accept every loose match without review
    batch: { type: "string" }, // review batch name; defaults to "parliament <n>"
    review: { type: "string", default: "data/incoming-parliament.review.csv" },
  },
});

const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

async function main() {
  const parliament = Number(args.parliament);
  const electedOn = args["elected-on"] ?? "";
  if (!Number.isInteger(parliament) || !/^\d{4}-\d{2}-\d{2}$/.test(electedOn)) {
    throw new Error("Required: --parliament <number> --elected-on <YYYY-MM-DD>");
  }
  const db = createScriptClient();

  const page = await loadCurrentMps({ html: args.html, headed: args.headed });

  const [{ data: mps, error: e1 }, { data: ids, error: e2 }, { data: terms, error: e3 }] =
    await Promise.all([
      db.from("mps").select("id, slug, full_name, member_id, profile_url, manual_override"),
      db.from("mp_identifiers").select("mp_id, value").eq("kind", "name"),
      db.from("mp_terms").select("id, mp_id, parliament_no, ended_on, status, manual_override"),
    ]);
  if (e1 || e2 || e3) throw e1 ?? e2 ?? e3;

  const names = new Map<string, string[]>();
  for (const i of ids) names.set(i.mp_id, [...(names.get(i.mp_id) ?? []), i.value]);
  const known: KnownMp[] = mps.map((m) => ({
    id: m.id,
    slug: m.slug,
    fullName: m.full_name,
    profileUrl: m.profile_url,
    manualOverride: m.manual_override,
    names: names.get(m.id) ?? [],
  }));
  const knownTerms: KnownTerm[] = terms.map((t) => ({
    id: t.id,
    mpId: t.mp_id,
    parliamentNo: t.parliament_no,
    endedOn: t.ended_on,
    status: t.status,
    manualOverride: t.manual_override,
  }));

  // Returning MPs are matched against MPs already loaded from the Member Terms CSV. Without
  // them, every returning MP would be created as a new provisional record.
  const fromCsv = mps.filter((m) => m.member_id).length;
  if (fromCsv === 0 && !args["allow-no-csv"]) {
    throw new Error(
      "No MPs from the Member Terms CSV are in the database yet. Run `pnpm import:members ... --commit` first " +
        "(or pass --allow-no-csv if that's really what you want).",
    );
  }

  const plan = planIncoming(page, known, knownTerms, parliament);
  const status = args["sworn-in"] ? "sworn_in" : "elected";

  // Anything that isn't an exact match goes through the review queue (pnpm review). Held
  // items are left out of this run entirely; decided ones are applied below.
  const batch = args.batch ?? `parliament ${parliament}`;
  const decisions = await pendingDecisions(db, ["loose_match", "ambiguous_match"]);
  const applied: number[] = [];
  const toReview: NewReviewItem[] = [];
  const held: string[] = [];
  const termIn = new Set(
    knownTerms.filter((t) => t.parliamentNo === parliament).map((t) => t.mpId),
  );

  plan.returning = plan.returning.filter((r) => {
    if (r.how === "profile" || r.how === "name") return true;
    const key = `loose:${r.mp.profileUrl}:${r.known.id}`;
    const d = decisions.get(key);
    if (d) applied.push(d.id);
    if (args["accept-loose"] || d?.status === "accepted") return true;
    if (d?.status === "rejected") {
      plan.newMps.push(r.mp);
      return false;
    }
    toReview.push({
      kind: "loose_match",
      source: "parliament_nz",
      batch,
      dedupeKey: key,
      title: `Is "${r.mp.nameAsListed}" (${r.mp.party ?? "no party"}) the same MP as "${r.known.fullName}"?`,
      detail: `Matched by ${r.how}, not by an exact name. Profile: ${r.mp.profileUrl}`,
      mpId: r.known.id,
      payload: { profileUrl: r.mp.profileUrl, how: r.how },
    });
    held.push(r.mp.fullName);
    return false;
  });

  for (const a of plan.ambiguous) {
    const key = `ambiguous:${a.mp.profileUrl}`;
    const d = decisions.get(key);
    const pick =
      d?.status === "accepted" ? known.find((k) => k.id === d.decision?.pick) : undefined;
    if (d) applied.push(d.id);
    if (pick) {
      plan.returning.push({ mp: a.mp, known: pick, how: "name", hasTerm: termIn.has(pick.id) });
      continue;
    }
    if (d?.status === "rejected") {
      plan.newMps.push(a.mp);
      continue;
    }
    toReview.push({
      kind: "ambiguous_match",
      source: "parliament_nz",
      batch,
      dedupeKey: key,
      title: `"${a.mp.nameAsListed}" (${a.mp.party ?? "no party"}) could be more than one MP`,
      detail:
        (a.candidates.length
          ? "Pick the right one with --pick <slug>, or reject to create a new MP."
          : "Another new MP on the page has a clashing name. Accept with --pick <slug> of an existing MP, or reject to create them as new.") +
        ` Profile: ${a.mp.profileUrl}`,
      candidateMpIds: a.candidates.map((c) => c.id),
      payload: { profileUrl: a.mp.profileUrl },
    });
    held.push(a.mp.fullName);
  }
  plan.ambiguous = [];

  const raised = await raiseReviewItems(db, toReview);
  if (held.length) {
    console.log(
      `${held.length} MPs held for review (${raised.created} new items): ${held.join(", ")}. ` +
        "Decide them with pnpm review, then re-run.",
    );
  }

  await writeFile(
    args.review!,
    ["action,name,party,electorate,matched_slug,match,photo_url"]
      .concat(
        plan.returning.map(({ mp, known: k, how, hasTerm }) =>
          [
            hasTerm ? "already has term" : "add term",
            csv(mp.fullName),
            csv(mp.party),
            csv(mp.electorate ?? "List"),
            k.slug,
            how,
            csv(mp.photoUrl),
          ].join(","),
        ),
        plan.newMps.map((mp) =>
          [
            "new provisional MP",
            csv(mp.fullName),
            csv(mp.party),
            csv(mp.electorate ?? "List"),
            "",
            "",
            csv(mp.photoUrl),
          ].join(","),
        ),
        plan.ambiguous.map(({ mp, candidates }) =>
          [
            "AMBIGUOUS (skipped)",
            csv(mp.fullName),
            csv(mp.party),
            csv(mp.electorate ?? "List"),
            csv(candidates.map((c) => c.slug).join(" ")),
            "name",
            "",
          ].join(","),
        ),
        plan.notReturned.map(({ known: k, term }) =>
          [
            `flag not returned (P${term.parliamentNo})`,
            csv(k.fullName),
            "",
            "",
            k.slug,
            "",
            "",
          ].join(","),
        ),
      )
      .join("\n") + "\n",
  );
  console.log(
    `${page.length} MPs on the page: ${plan.returning.length} known, ${plan.newMps.length} new, ` +
      `${plan.ambiguous.length} ambiguous. ${plan.notReturned.length} earlier terms to flag as not returned. ` +
      `Review ${args.review}`,
  );
  if (!args.commit) {
    console.log("Dry run. Re-run with --commit after checking the review file.");
    return;
  }

  const slugs = new Set(known.map((k) => k.slug));
  const lockedMps = new Set(known.filter((k) => k.manualOverride).map((k) => k.id));
  const lockedTerms = new Set(knownTerms.filter((t) => t.manualOverride).map((t) => t.id));
  const existingNames = new Set(ids.map((i) => i.value));
  const termFor = (mpId: string, mp: (typeof page)[number]) => ({
    mp_id: mpId,
    parliament_no: parliament,
    party: mp.party,
    electorate: mp.electorate,
    election_method: mp.electorate ? "Electorate" : "List",
    started_on: electedOn,
    status,
    source: "parliament_nz" as const,
  });

  for (const { mp, known: k, hasTerm } of plan.returning) {
    if (!lockedMps.has(k.id)) {
      const { error } = await db
        .from("mps")
        .update({
          profile_url: mp.profileUrl,
          photo_source_url: mp.photoUrl,
          party: mp.party,
          electorate: mp.electorate,
        })
        .eq("id", k.id);
      if (error) throw error;
    }
    if (!hasTerm) {
      const { error } = await db.from("mp_terms").insert(termFor(k.id, mp));
      if (error) throw error;
    }
    // Remember how parliament.nz names them too (e.g. after a name change), so releases match.
    const extraNames = [...new Set([mp.nameAsListed, ...mp.otherNames].flatMap(nameForms))].filter(
      (n) => !existingNames.has(n),
    );
    extraNames.forEach((n) => existingNames.add(n));
    if (extraNames.length) {
      const { error } = await db
        .from("mp_identifiers")
        .insert(extraNames.map((value) => ({ mp_id: k.id, kind: "name", value })));
      if (error) throw error;
    }
  }

  const created: NewReviewItem[] = [];
  for (const mp of plan.newMps) {
    let slug = slugify(mp.fullName);
    if (slugs.has(slug)) slug = `${slug}-${parliament}`;
    slugs.add(slug);
    const { data, error } = await db
      .from("mps")
      .insert({
        slug,
        full_name: mp.fullName,
        party: mp.party,
        electorate: mp.electorate,
        source: "parliament_nz",
        profile_url: mp.profileUrl,
        photo_source_url: mp.photoUrl,
      })
      .select("id")
      .single();
    if (error) throw error;
    const newNames = [...new Set([mp.nameAsListed, ...mp.otherNames].flatMap(nameForms))].filter(
      (n) => !existingNames.has(n),
    );
    newNames.forEach((n) => existingNames.add(n));
    if (newNames.length) {
      const { error: idErr } = await db
        .from("mp_identifiers")
        .insert(newNames.map((value) => ({ mp_id: data.id, kind: "name", value })));
      if (idErr) throw idErr;
    }
    const { error: termErr } = await db.from("mp_terms").insert(termFor(data.id, mp));
    if (termErr) throw termErr;
    created.push({
      kind: "new_mp",
      source: "parliament_nz",
      batch,
      dedupeKey: `new_mp:${data.id}`,
      title: `New provisional MP: ${mp.fullName} (${mp.party ?? "no party"}, ${mp.electorate ?? "List"})`,
      detail: "No MemberID until the Member Terms CSV lists them. Check the name and slug.",
      mpId: data.id,
    });
  }

  const toFlag = plan.notReturned.map(({ term }) => term.id).filter((id) => !lockedTerms.has(id));
  if (toFlag.length) {
    const { error } = await db
      .from("mp_terms")
      .update({
        status: "flagged",
        flagged_reason: `Not on the current MPs page after the ${electedOn} election; end date awaiting the Member Terms CSV`,
        flagged_at: new Date().toISOString(),
      })
      .in("id", toFlag);
    if (error) throw error;
  }
  const knownById = new Map(known.map((k) => [k.id, k]));
  await raiseReviewItems(db, [
    ...created,
    ...plan.notReturned
      .filter(({ term }) => toFlag.includes(term.id))
      .map(({ term }) => ({
        kind: "not_returned" as const,
        source: "parliament_nz",
        batch,
        dedupeKey: `not_returned:${term.id}`,
        title: `${knownById.get(term.mpId)?.fullName} isn't in the ${parliament}th Parliament`,
        detail: `Their ${term.parliamentNo}th Parliament term is flagged. Accept with --ended-on (usually the day before the election) and --reason, or wait for the CSV.`,
        mpId: term.mpId,
        payload: { termId: term.id },
      })),
  ]);
  await markApplied(db, applied);

  if (args["sworn-in"]) {
    const { error } = await db
      .from("mp_terms")
      .update({ status: "sworn_in" })
      .eq("parliament_no", parliament)
      .eq("status", "elected")
      .eq("manual_override", false);
    if (error) throw error;
  }

  console.log(
    `Saved. ${plan.newMps.length} provisional MPs created, ${toFlag.length} earlier terms flagged.` +
      (held.length ? ` ${held.length} held for review (pnpm review).` : ""),
  );
}

main().catch((err) => {
  console.error(describeError(err));
  process.exit(1);
});
