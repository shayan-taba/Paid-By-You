/**
 * The HTML version of the invitation and reminder emails (ADR-002, change of 11 December
 * 2026). The plain-text version is still sent with it and stays the full email.
 *
 * Deliberately plain, so it reads as a letter from a person, not a newsletter: no coloured
 * banner, no buttons, no images, no tracking, no web fonts. Just paragraphs, a few plain
 * headings, bold for the key figures, one simple table, and every link written out in full so
 * the reader can see exactly where it goes. The questions stay as plain fill-in lines, so a
 * reply still reads like a form.
 *
 * Markup is kept to what Outlook and Gmail both handle: a fixed-width centred table (the
 * width attribute, not max-width), no styles on <body>, inline styles only, and <br> with
 * &nbsp; for line breaks and indents instead of white-space.
 */

const INK = "#1F2328";
const MUTED = "#4A525C";
const RULE = "#D5D9DE";
const LINK = "#1D4F73";
const BRAND = "#5B3A84"; // the purple of the site logo
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escapes text and turns bare https links into links, so the HTML links match the text. */
function linkify(s: string): string {
  return esc(s).replace(
    /https?:\/\/[^\s<>"]+[^\s<>".,;:)]/g,
    (url) => `<a href="${url}" style="color:${LINK};">${url}</a>`,
  );
}

export const p = (text: string, style = "") =>
  `<p style="margin:0 0 14px;${style}">${linkify(text)}</p>`;

/** A paragraph that is already HTML (for a bold phrase). */
export const raw = (html: string) => `<p style="margin:0 0 14px;">${html}</p>`;

export const h2 = (text: string) =>
  `<h2 style="margin:26px 0 8px;font-size:16px;font-weight:bold;color:${INK};">${esc(text)}</h2>`;

/** The answer link: a labelled line with the full address, never a button. */
export function link(label: string, href: string): string {
  return `<p style="margin:0 0 14px;"><strong>${esc(label)}:</strong> ${linkify(href)}</p>`;
}

/** The figures at a glance: label on the left, amount on the right in bold. */
export function figures(rows: { label: string; amount: string; muted?: boolean }[]): string {
  const tr = rows
    .map(
      (r) => `<tr>
<td style="padding:6px 16px 6px 0;border-bottom:1px solid ${RULE};color:${r.muted ? MUTED : INK};">${esc(r.label)}</td>
<td align="right" nowrap style="padding:6px 0;border-bottom:1px solid ${RULE};font-weight:${r.muted ? "normal" : "bold"};color:${r.muted ? MUTED : INK};">${esc(r.amount)}</td>
</tr>`,
    )
    .join("\n");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;border-collapse:collapse;">${tr}</table>`;
}

/** A short list of points, as a real list so each one's start and end is clear. */
export function list(items: string[]): string {
  const li = items.map((t) => `<li style="margin:0 0 6px;">${linkify(t)}</li>`).join("\n");
  return `<ul style="margin:0 0 18px;padding-left:22px;">${li}</ul>`;
}

/** One question: its heading in bold, then the fill-in lines as plain text. */
export function question(heading: string, lines: string[]): string {
  const body = lines.map((l) => indent(l.replace(/^ {3}/, ""))).join("<br>\n");
  return `<p style="margin:0 0 4px;font-weight:bold;">${esc(heading)}</p>
<p style="margin:0 0 16px;">${body}</p>`;
}

/** "**words**" in a fill-in line as bold: the only formatting the questions use. */
const bold = (html: string) => html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

/** Leading spaces as &nbsp;, so the fill-in fields stay indented without white-space. */
function indent(line: string): string {
  const lead = line.length - line.trimStart().length;
  return "&nbsp;".repeat(lead) + bold(linkify(line.trimStart()));
}

/** Lines of text, one per line, without white-space (for the sign-off). */
export const lines = (ls: string[], style = "") =>
  `<p style="margin:0 0 14px;${style}">${ls.map(linkify).join("<br>\n")}</p>`;

/**
 * The site's name at the top, styled like the logo ("You" in the logo purple). Text, not an
 * image: no images is a rule of these emails, and many mail apps block them anyway.
 */
export const wordmark = () =>
  `<p style="margin:0 0 20px;font-size:18px;font-weight:bold;letter-spacing:-0.01em;color:${INK};">Paid By <span style="color:${BRAND};">You</span></p>`;

/** The whole email: a plain white page with a readable line length. */
export function layout({ title, body }: { title: string; body: string }) {
  return `<!DOCTYPE html>
<html lang="en-NZ">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(title)}</title>
</head>
<body>
<table role="presentation" align="center" width="640" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:16px;font-family:${FONT};font-size:15px;line-height:1.5;color:${INK};">
${wordmark()}
${body}
</td></tr>
</table>
</body>
</html>`;
}
