/**
 * Cloudflare Email Worker for answers@ (ADR-021). Cloudflare Email Routing receives each email,
 * checks SPF, DKIM and DMARC, prepends its own Authentication-Results header (authserv-id
 * mx.cloudflare.net), and runs this Worker. The Worker posts the whole raw message, unchanged,
 * to the site's answer bot (/api/inbound/answers), which stores it, checks the sender and
 * replies. Nothing is decided here.
 *
 * Settings (Worker, Settings, Variables and Secrets):
 *   BOT_URL          https://paidbyyou.nz/api/inbound/answers
 *   INBOUND_SECRET   the same value as INBOUND_SECRET in Vercel (a secret, 32+ characters)
 *
 * If the site can't take the message (down, or a deploy in progress), the Worker fails, so
 * Cloudflare gives the sending server a temporary error and it tries again later. Only a
 * message the site will never take (too large, empty) is refused for good.
 */

/** Bigger than any answer email; the site refuses more than this too. */
export const MAX_BYTES = 2_000_000;

const worker = {
  /**
   * @param {{ rawSize: number, raw: ReadableStream, setReject: (reason: string) => void }} message
   * @param {{ BOT_URL?: string, INBOUND_SECRET?: string }} env
   */
  async email(message, env) {
    if (!env.BOT_URL || !env.INBOUND_SECRET) {
      throw new Error("Set BOT_URL and INBOUND_SECRET on the Worker");
    }
    if (message.rawSize > MAX_BYTES) {
      message.setReject(
        "This email is too large for the Paid By You answer bot. Send the answer block as plain text, without attachments.",
      );
      return;
    }
    const raw = await new Response(message.raw).arrayBuffer();
    const res = await fetch(env.BOT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.INBOUND_SECRET}`,
        "Content-Type": "message/rfc822",
      },
      body: raw,
    });
    if (res.ok) return;
    if (res.status === 400 || res.status === 413) {
      message.setReject("The Paid By You answer bot couldn't read this email.");
      return;
    }
    // Anything else (our error, a deploy, a wrong secret): try again later.
    throw new Error(`Answer bot answered ${res.status}`);
  },
};

export default worker;
