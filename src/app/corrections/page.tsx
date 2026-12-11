import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { getCorrections } from "@/lib/data/corrections";
import { KIND_LABELS, type CorrectionKind } from "@/lib/data/corrections-model";
import { formatNzDate } from "@/lib/format";
import { pageMeta } from "@/lib/seo/meta";

export const metadata: Metadata = pageMeta({
  title: "Corrections",
  description:
    "Every change to published figures or answers on Paid By You, dated, with the reason.",
  path: "/corrections",
});

/** Answers use the disclosure's look; figures and the site's own fixes are neutral. */
const KIND_CLASSES: Record<CorrectionKind, string> = {
  answer_withdrawn: "border-[#8E79B0] bg-[#F5F1FA] text-[#5B3A84]",
  figures: "border-[#D5D9DE] bg-white text-[#4A525C]",
  site: "border-[#D5D9DE] bg-white text-[#4A525C]",
};

async function CorrectionsPageContent() {
  await connection();
  const corrections = await getCorrections();
  return (
    <div className="max-w-3xl">
      <Typography variant="h1" gutterBottom>
        Corrections
      </Typography>
      <Typography className="mb-3 text-[1.125rem]">
        Every change to published figures or answers, newest first, with the date and the reason.
        Nothing is overwritten: earlier versions stay available.
      </Typography>
      <Typography className="mb-8">
        <AppLink href="/method#corrections">How corrections work</AppLink>
      </Typography>

      {corrections.length === 0 ? (
        <p className="rounded border border-[#D5D9DE] p-5">
          No corrections so far. Any correction will be listed here, with its date and reason.
        </p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {corrections.map((c, i) => (
            <li key={i} className="rounded border border-[#D5D9DE] p-5">
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.875rem] font-medium ${KIND_CLASSES[c.kind]}`}
                >
                  {c.kind === "answer_withdrawn" && <DisclosureIcon glyph="withdrawn" />}
                  {KIND_LABELS[c.kind]}
                </span>
                <time dateTime={c.madeAt} className="text-[0.9375rem] text-[#4A525C]">
                  {formatNzDate(c.madeAt)}
                </time>
              </div>
              <p className="mt-0 mb-1 font-semibold">
                {c.mp && (
                  <>
                    <AppLink href={`/mps/${c.mp.slug}`}>{c.mp.name}</AppLink>
                    {": "}
                  </>
                )}
                {c.title}
              </p>
              <p className="m-0">
                <span className="text-[#4A525C]">Reason: </span>
                {c.reason}
              </p>
              {c.links.length > 0 && (
                <p className="mt-2 mb-0 text-[0.9375rem]">
                  {c.links.map((l, j) => (
                    <span key={l.href}>
                      {j > 0 && " · "}
                      <Link href={l.href}>{l.label}</Link>
                    </span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Reads the database at request time, not at build, so the build needs no database.
export default function CorrectionsPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <CorrectionsPageContent />
    </Suspense>
  );
}
