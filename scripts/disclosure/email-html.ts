/**
 * The light HTML version of the invitation and reminder emails (ADR-002, change of
 * 11 December 2026). The plain-text version is still sent with it and stays the full email:
 * clients that don't show HTML, and anyone who prefers text, get exactly the same content.
 *
 * Kept deliberately simple so it looks right in Outlook, Gmail and Apple Mail:
 * - tables for layout and inline styles only, no web fonts, no images (often blocked), no
 *   tracking pixels, no scripts;
 * - one plum header and one plum button, the site's disclosure colour;
 * - the questions stay as plain fill-in lines, so a reply still reads like a form.
 */

const VOICE = "#5B3A84";
const VOICE_TINT = "#F5F1FA";
const VOICE_LINE = "#8E79B0";
const INK = "#1F2328";
const MUTED = "#4A525C";
const RULE = "#D5D9DE";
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
    (url) => `<a href="${url}" style="color:${VOICE};">${url}</a>`,
  );
}

export const p = (text: string, style = "") =>
  `<p style="margin:0 0 14px;${style}">${linkify(text)}</p>`;

export const h2 = (text: string) =>
  `<h2 style="margin:28px 0 10px;font-size:13px;letter-spacing:0.06em;text-transform:uppercase;color:${VOICE};">${esc(text)}</h2>`;

/** A full-width plum button, with the address written out under it. */
export function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:6px 0 4px;">
<tr><td align="center" bgcolor="${VOICE}" style="border-radius:6px;">
<a href="${esc(href)}" style="display:block;padding:14px 20px;font-family:${FONT};font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;">${esc(label)}</a>
</td></tr></table>
<p style="margin:0 0 14px;font-size:13px;color:${MUTED};">Or copy this address: ${linkify(href)}</p>`;
}

/** A tinted box with a plum rule down the left, for the one thing to notice. */
export const callout = (html: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 14px;">
<tr><td style="background:${VOICE_TINT};border-left:4px solid ${VOICE};padding:12px 14px;color:${INK};">${html}</td></tr></table>`;

/** The figures at a glance: label on the left, amount on the right. */
export function figures(rows: { label: string; amount: string; muted?: boolean }[]): string {
  const tr = rows
    .map(
      (r) => `<tr>
<td style="padding:8px 0;border-bottom:1px solid ${RULE};color:${r.muted ? MUTED : INK};">${esc(r.label)}</td>
<td align="right" style="padding:8px 0;border-bottom:1px solid ${RULE};white-space:nowrap;font-weight:${r.muted ? "normal" : "bold"};color:${r.muted ? MUTED : INK};">${esc(r.amount)}</td>
</tr>`,
    )
    .join("\n");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 14px;border-top:1px solid ${RULE};">${tr}</table>`;
}

/**
 * One question with its fill-in lines, kept as plain lines in a light box. Replying quotes
 * them as they are, so the reply still has the same labels as the online form.
 */
export function question(heading: string, lines: string[]): string {
  const body = lines.map((l) => linkify(l.replace(/^ {3}/, ""))).join("<br>");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 12px;border:1px solid ${RULE};border-radius:6px;">
<tr><td style="padding:12px 14px;">
<p style="margin:0 0 6px;font-weight:bold;color:${INK};">${esc(heading)}</p>
<div style="color:${MUTED};font-size:14px;line-height:1.6;white-space:pre-wrap;">${body}</div>
</td></tr></table>`;
}

/** The whole email: plum header, white card, grey page. */
export function layout({ title, kicker, body }: { title: string; kicker: string; body: string }) {
  return `<!DOCTYPE html>
<html lang="en-NZ">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:#F4F5F7;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#F4F5F7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background:#ffffff;border:1px solid ${VOICE_LINE};border-radius:8px;">
<tr><td bgcolor="${VOICE}" style="background:${VOICE};padding:18px 24px;border-radius:7px 7px 0 0;font-family:${FONT};">
<p style="margin:0;font-size:13px;letter-spacing:0.06em;text-transform:uppercase;color:#E9E1F3;">${esc(kicker)}</p>
<p style="margin:4px 0 0;font-size:20px;font-weight:bold;color:#ffffff;">${esc(title)}</p>
</td></tr>
<tr><td style="padding:24px;font-family:${FONT};font-size:15px;line-height:1.55;color:${INK};">
${body}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
