/**
 * Watches the data.govt.nz Member Terms CSV for a new version using the CKAN API.
 * It only reads metadata (a few KB); I still download the CSV myself and import it with a
 * reviewed run of `pnpm import:members`, because that's a minute's work a few times a year
 * and the review step is the point.
 */
export const CKAN_API = "https://catalogue.data.govt.nz/api/3/action/package_show";

export type CkanResource = {
  name?: string | null;
  url?: string | null;
  format?: string | null;
  last_modified?: string | null;
  metadata_modified?: string | null;
};

export type MemberTermsVersion = { url: string; modified: string };

/** Picks the Member Terms CSV out of the dataset's resources. */
export function findMemberTermsResource(resources: CkanResource[]): MemberTermsVersion {
  const csv = resources.filter(
    (r) => /csv/i.test(r.format ?? "") || /\.csv(\?|$)/i.test(r.url ?? ""),
  );
  const match = csv.find((r) => /term/i.test(`${r.name ?? ""} ${r.url ?? ""}`));
  if (!match?.url) {
    throw new Error(
      `No Member Terms CSV among ${resources.length} resources: ` +
        resources.map((r) => r.name ?? r.url).join(", "),
    );
  }
  const modified = match.last_modified ?? match.metadata_modified;
  if (!modified) throw new Error("Member Terms resource has no modified date");
  return { url: match.url, modified };
}

export function packageUrl(datasetId: string): string {
  return `${CKAN_API}?id=${encodeURIComponent(datasetId)}`;
}

/** Reads a CKAN package_show response. */
export function parsePackage(body: unknown): MemberTermsVersion {
  const pkg = body as { success?: boolean; result?: { resources?: CkanResource[] } } | null;
  if (!pkg?.success || !pkg.result?.resources) throw new Error("Unexpected CKAN response");
  return findMemberTermsResource(pkg.result.resources);
}
