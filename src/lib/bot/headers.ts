/**
 * What the answer bot reads from an email's headers: whether it is automatic mail to ignore
 * (ADR-020, loop safety), and the sender checks made by the server that received it
 * (ADR-003, ADR-021).
 */

export type Header = { key: string; value: string };

const OFFICIAL_DOMAIN = "parliament.govt.nz";

const get = (headers: Header[], key: string) =>
  headers.filter((h) => h.key.toLowerCase() === key).map((h) => h.value.trim());

/**
 * Why a message is automatic and must not be answered, or null. Bounces (an empty return
 * path), auto-replies, bulk and list mail, and anything carrying our own X-PaidByYou header.
 */
export function loopReason(headers: Header[]): string | null {
  if (get(headers, "x-paidbyyou").length) return "our own message";
  const auto = get(headers, "auto-submitted")[0]?.toLowerCase();
  if (auto && auto !== "no") return `Auto-Submitted: ${auto}`;
  const precedence = get(headers, "precedence")[0]?.toLowerCase();
  if (precedence && ["bulk", "list", "junk"].includes(precedence)) {
    return `Precedence: ${precedence}`;
  }
  const returnPath = get(headers, "return-path")[0];
  if (returnPath !== undefined && /^<\s*>$/.test(returnPath)) return "a bounce (empty return path)";
  if (get(headers, "x-autoreply").length || get(headers, "x-autorespond").length) {
    return "an auto-reply";
  }
  return null;
}

/** The results we trust: only those the receiving server added. */
export type AuthResults = {
  dmarc?: string;
  /** header.from of the DMARC result */
  dmarcFrom?: string;
  dkim?: string;
  /** header.d of a passing DKIM signature, or of the first one */
  dkimDomain?: string;
  spf?: string;
};

/**
 * Reads the Authentication-Results header added by our receiving server (ADR-021). The
 * receiving server prepends its own, so only the first Authentication-Results field counts, and
 * only if its authserv-id is our server's (Cloudflare Email Routing: mx.cloudflare.net). Any
 * other one arrived inside the message, so anyone could have written it, and is ignored.
 */
export function authResults(headers: Header[], authservId: string | undefined): AuthResults {
  if (!authservId) return {};
  const first = get(headers, "authentication-results")[0];
  const ours =
    first && first.split(";")[0]!.trim().split(/\s+/)[0]!.toLowerCase() === authservId.toLowerCase()
      ? first
      : undefined;
  if (!ours) return {};
  const out: AuthResults = {};
  for (const part of ours.split(";").slice(1)) {
    const m = /^\s*(dmarc|dkim|spf)\s*=\s*([a-z]+)(.*)$/is.exec(part);
    if (!m) continue;
    const method = m[1]!.toLowerCase();
    const result = m[2]!.toLowerCase();
    const props = m[3] ?? "";
    const prop = (name: string) =>
      new RegExp(`${name.replace(".", "\\.")}\\s*=\\s*"?([^\\s;"]+)`, "i").exec(props)?.[1];
    if (method === "dmarc" && out.dmarc === undefined) {
      out.dmarc = result;
      out.dmarcFrom = prop("header.from")?.toLowerCase();
    } else if (method === "dkim") {
      // Prefer a passing signature.
      if (out.dkim === undefined || (out.dkim !== "pass" && result === "pass")) {
        out.dkim = result;
        out.dkimDomain = prop("header.d")?.toLowerCase();
      }
    } else if (method === "spf" && out.spf === undefined) {
      out.spf = result;
    }
  }
  return out;
}

const domainOf = (address: string) => address.split("@").pop()!.toLowerCase();
/** Relaxed alignment within parliament.govt.nz: the domain itself or one of its subdomains. */
const aligned = (domain: string | undefined) =>
  !!domain && (domain === OFFICIAL_DOMAIN || domain.endsWith(`.${OFFICIAL_DOMAIN}`));

/**
 * ADR-003's check: a DMARC pass for parliament.govt.nz aligned with the From address, or, if
 * no DMARC result was reported, a DKIM pass for parliament.govt.nz aligned with it.
 */
export function senderAuthenticated(auth: AuthResults, from: string): boolean {
  const fromDomain = domainOf(from);
  if (fromDomain !== OFFICIAL_DOMAIN) return false;
  if (auth.dmarc !== undefined && auth.dmarc !== "none") {
    return auth.dmarc === "pass" && aligned(auth.dmarcFrom ?? fromDomain);
  }
  return auth.dkim === "pass" && aligned(auth.dkimDomain);
}
