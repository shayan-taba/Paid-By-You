# Receiving answers@ with Cloudflare

How email to answers@paidbyyou.nz reaches the answer bot (ADR-021):

```
office's email → Cloudflare Email Routing (checks SPF, DKIM, DMARC; adds Authentication-Results)
              → Email Worker "paidbyyou-answers" (workers/answers-inbound/worker.js)
              → POST https://paidbyyou.nz/api/inbound/answers (the bot)
              → reply through Brevo
```

The domain stays registered at Porkbun. Only its DNS moves to Cloudflare, on the free plan. Brevo keeps sending all email.

Allow about an hour, plus waiting for DNS to switch over (usually minutes, at most a day). Nothing goes to MPs during any of this.

## 1. Write down every record at Porkbun

1. Porkbun, Account, Domain Management, `paidbyyou.nz`, **DNS**. Screenshot or copy every record: type, host, answer, priority.
2. Expect at least:
   - **Vercel:** an `A` record for the bare domain (for example `76.76.21.21`) and a `CNAME` for `www` (for example `cname.vercel-dns.com`). Check the exact values in Vercel, Project, Settings, Domains.
   - **Brevo:** a `TXT` `brevo-code:...` on the bare domain, DKIM records (`brevo1._domainkey` and `brevo2._domainkey` as `CNAME`, or one `mail._domainkey` `TXT` on older setups), `_dmarc` `TXT`, and an SPF `TXT` starting `v=spf1` if you added one. Brevo, Senders, Domains, your domain lists exactly what it expects.
   - **Google Search Console:** a `TXT` `google-site-verification=...`.
   - Porkbun's own defaults, if any: `ALIAS` or `CNAME` to `pixie.porkbun.com` (parking) and `MX` to `fwd1.porkbun.com` / `fwd2.porkbun.com` (Porkbun email forwarding).
3. Also open Porkbun's **Email Forwarding** for the domain. Note every forward, for example `hello@ → you@gmail.com`. These stop working when the DNS moves, and step 4 sets them up again in Cloudflare.
4. If **DNSSEC** is on at Porkbun (Details, DNSSEC), turn it off now. It can go back on later through Cloudflare.

## 2. Add the domain to Cloudflare

1. Sign up at [cloudflare.com](https://dash.cloudflare.com/sign-up) (free).
2. **Add a domain**, enter `paidbyyou.nz`, choose **Free**, and let it scan the existing records.
3. Compare Cloudflare's list with your list from step 1, one record at a time. Add anything missing, with the same type, name and value.
4. Set every record to **DNS only** (grey cloud, not orange). Vercel needs that to issue the site's certificate, and Brevo's DKIM `CNAME`s must not be proxied.
5. Delete the Porkbun parking record (`pixie.porkbun.com`) and Porkbun's forwarding `MX` records (`fwd1`/`fwd2.porkbun.com`). Cloudflare's own `MX` records replace them in step 4.
6. Cloudflare shows two nameservers, like `xxx.ns.cloudflare.com` and `yyy.ns.cloudflare.com`. Keep that page open.

## 3. Switch the nameservers at Porkbun

1. Porkbun, Domain Management, `paidbyyou.nz`, **Details**, **Authoritative Nameservers**, Edit.
2. Delete Porkbun's nameservers and enter Cloudflare's two. Save.
3. In Cloudflare, click **Check nameservers**. When the domain shows **Active** (minutes to hours; Cloudflare emails you), check:
   - https://paidbyyou.nz still loads, with no certificate warning.
   - Brevo, Senders, Domains still shows the domain as authenticated. If not, Brevo shows which record it can't find: add it in Cloudflare as DNS only.
   - Search Console still shows the property as verified (it rechecks by itself; no action needed if it does).

## 4. Turn on Email Routing and replace Porkbun's forwards

1. Cloudflare, `paidbyyou.nz`, **Email**, **Email Routing**, **Get started** / Enable.
2. Cloudflare offers to add its `MX` records and an SPF record. Accept. There must be only **one** SPF record (`TXT` starting `v=spf1`). If Brevo's SPF was there already, merge them into one, for example:
   `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all`
3. **Destination addresses**: add your own inbox and click the link Cloudflare emails you.
4. **Routing rules**, **Create address**: `hello` → **Send to an email** → your inbox. Repeat for every forward you noted at Porkbun.
5. Send an email to hello@paidbyyou.nz from another account and check it arrives.

## 5. Create the Worker

1. Make the shared secret, on your own computer:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   Keep it for this step and step 6.
2. Cloudflare, **Workers & Pages**, **Create**, **Create Worker** (Hello World). Name it `paidbyyou-answers` and **Deploy**.
3. **Edit code**: replace everything with the contents of `workers/answers-inbound/worker.js` and **Deploy**.
4. The Worker's **Settings**, **Variables and Secrets**, add:
   - `BOT_URL` (Text): `https://paidbyyou.nz/api/inbound/answers`
   - `INBOUND_SECRET` (Secret): the value from step 1.
5. Optional, and only if you skipped 2 to 4: the same thing from the command line, `cd workers/answers-inbound && npx wrangler deploy && npx wrangler secret put INBOUND_SECRET`. If you did 2 to 4 in the dashboard, skip this.

## 6. Tell the site, then route answers@ to the Worker

1. Vercel, Project, Settings, Environment Variables, **Production**:
   - `INBOUND_SECRET`: the same value as the Worker's
   - `INBOUND_AUTHSERV_ID`: `mx.cloudflare.net`
   - `ANSWER_BOT_FROM`: `Paid By You <answers@paidbyyou.nz>`
   - `SITE_URL` and `DISCLOSURE_CONTACT`, if they're not there already
   - Leave `ANSWER_BOT_MODE` unset for now: the bot stays in test mode, so it publishes nothing for real MPs and emails no office.
2. In Brevo, Senders, add `answers@paidbyyou.nz` as a sender (the domain is already authenticated).
3. Redeploy production so the new settings and the v2 code (with `/api/inbound/answers`) are live. Until that code is on the production site, leave the next step: the Worker would get "not found", fail, and the sender's server would retry and eventually bounce.
4. Cloudflare, Email Routing, **Routing rules**, **Create address**: `answers` → **Send to a Worker** → `paidbyyou-answers`.

## 7. Phase 0 test: does Parliament's DMARC pass reach the bot?

1. Send any email to answers@paidbyyou.nz from Gmail.
2. Then ask a friendly office to send one from their parliament.govt.nz address (any text).
3. Run `pnpm prod disclosure messages --since 1d`. Each message shows a `mail check:` line. The goal is:
   `mail check: dmarc=pass dmarcFrom=parliament.govt.nz ...` for the Parliament email.
   `none read` means the bot didn't find Cloudflare's header: check `INBOUND_AUTHSERV_ID`.
4. In test mode both get "not accepted" (only `@mailpit.test` addresses can answer), and the bot sends no reply, because test mode replies only to `@mailpit.test`. That's expected. The test is only about the mail check line.
5. Record the result in ADR-021. Going live (`ANSWER_BOT_MODE=live`) comes with the pilot (Phase 7).

## If something breaks

- **Site down after the switch:** a Vercel record is missing or proxied (orange cloud). Compare with Vercel's Domains page and set it to DNS only.
- **Brevo emails stop or land in spam:** a Brevo record is missing, or there are two SPF records. Brevo, Senders, Domains says which.
- **hello@ stops arriving:** its routing rule (step 4) or the destination address isn't verified.
- **answers@ emails never show in `messages`:** Cloudflare, Email Routing, **Activity log** shows each delivery and the Worker's errors. A 401 means the two `INBOUND_SECRET` values differ.
