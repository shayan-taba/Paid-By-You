/**
 * The text to look for a block in, from a raw email (.eml). Uses the plain-text part when there
 * is one; otherwise the HTML part as plain lines. HTML tables are refused rather than guessed
 * at, because their cells can't be put back in order reliably (ADR-020).
 */
import PostalMime from "postal-mime";

type Meta = {
  from?: string;
  subject?: string;
  messageId?: string;
  /** For threading replies. */
  references?: string;
  /** Every header, in order, for the bot's loop and sender checks. */
  headers: { key: string; value: string }[];
};

export type EmailText = ({ ok: true; text: string } | { ok: false; message: string }) & Meta;

export async function emailText(raw: string | Uint8Array | ArrayBuffer): Promise<EmailText> {
  const mail = await PostalMime.parse(raw);
  const meta: Meta = {
    ...(mail.from?.address ? { from: mail.from.address.toLowerCase() } : {}),
    ...(mail.subject ? { subject: mail.subject } : {}),
    ...(mail.messageId ? { messageId: mail.messageId } : {}),
    ...(mail.references ? { references: mail.references } : {}),
    headers: mail.headers.map((h) => ({ key: h.key, value: h.value })),
  };
  if (mail.text?.trim()) return { ok: true, text: mail.text, ...meta };
  if (mail.html?.trim()) {
    const html = htmlBlockOnly(mail.html);
    if (/<table[\s>]/i.test(html)) {
      return {
        ok: false,
        message:
          "The answer arrived inside a table, which can't be read line by line. Paste the block as plain text and send it again.",
        ...meta,
      };
    }
    return { ok: true, text: htmlToText(html), ...meta };
  }
  return { ok: false, message: "The email has no text in it.", ...meta };
}

/** Only the part of the HTML from the first START marker, so a signature table further down
 *  or a table in quoted text doesn't count against the block. */
function htmlBlockOnly(html: string): string {
  const i = html.search(/start of answer/i);
  const j = i < 0 ? -1 : html.slice(i).search(/end of answer/i);
  return i < 0 ? html : j < 0 ? html.slice(i) : html.slice(Math.max(0, i - 200), i + j + 50);
}

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  ndash: "–",
  mdash: "—",
  minus: "−",
};

/** HTML to plain lines: block elements and <br> become line breaks, everything else is text. */
export function htmlToText(html: string): string {
  // Line breaks in the source are spaces, except inside <pre>, where they're real.
  const flowed = html
    .split(/(<pre[\s\S]*?<\/pre>)/i)
    .map((part, i) => (i % 2 ? part.replace(/\n/g, "<br>") : part.replace(/\s*\n\s*/g, " ")))
    .join("");
  return flowed
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|pre|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e.startsWith("#x") || e.startsWith("#X"))
        return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
