# Things only you can do

Written 27 Oct 2026, updated 3 Dec. Step-by-step setup instructions with checkboxes are in the launch plan's "Setup checklist". Everything here needs your accounts, your money, your judgement or another person. Claude can do the code side of each one once you've done your part (noted under **Then**). Progress on the bigger items is also tracked in the launch plan: https://claude.ai/artifact/A3TaaXNL9CHNKnF8mwXKhB

## Before the showcase (30 Oct) and the dry runs (1 and 4 Nov)

- [ ] **Turn on alerts.** Pick an ntfy topic (e.g. `https://ntfy.sh/<something-long-and-random>`), install the ntfy app and subscribe to it, then add `ALERT_WEBHOOK_URL=<that url>` to `/srv/demo/.env.production` and run `scripts/demo-deploy.sh restart`. A Slack or Discord webhook works too. Until then, "site down", "backup missed" and "new server error" alerts only go to the server logs.
- [ ] **Add an outside uptime check** (free tier on UptimeRobot or Better Stack) on `https://khkewhglkw.site/api/health`. `/api/health` doesn't need the site password (checked 6 Nov). The built-in monitor runs on the same server, so it can't tell you when the whole server is down.
- [ ] **Listen to Ava on a real microphone** at least once (Talk panel on her agent page): greeting, a question, interrupting her, hanging up.
- [ ] **Rehearse the full showcase twice, timed** (launch plan `w5-rehearse`), using the in-app Demo guide, with a plan for a slow approval email. Run `npm run demo:reset` on the server before each one (`scripts/demo-deploy.sh reset-demo`).
- [ ] **Re-record the self-repair fallback video with a voice-over.** `marketing/recordings/self-repair-fallback.mp4` is still the old silent one.
- [ ] **Align `/demo` with BUSINESS_MODEL.md** (launch plan `w2-deck`): AUD pricing, target markets, margins. Cut anything you can't back up.
- [ ] **Write the demo story** (`w1-script`): one agency, one week.
- [ ] **Merge PR #1 into `main`** when you're happy with it. CI is green. (Ultrareview refused the whole branch because it is too big, 282 files and 45k lines. To review just the latest work, run `/ultrareview <base>` with a recent commit or a branch made from one.)

## Accounts and providers (each one unlocks a feature that is already built)

- [ ] **Business domain and Microsoft 365** (`w1-domain`, switched from Zoho on 3 Dec): Microsoft 365 Business Basic, the domain added in the admin centre with its MX/SPF records, plus DKIM and DMARC.
  **Then:** register the Entra app and add `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` (`docs/MICROSOFT_CONNECT.md`), and connect under Integrations → Microsoft 365 (built 3 Dec). Claude can then run the first real-account test and move a test agent onto it.
- [ ] **SMTP provider** for the platform's own emails (Postmark, Resend, SES; Microsoft 365 turns off password SMTP): put `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM` in `.env.production`.
  **Then:** approval and "agent did something" emails switch on. Give an admin user a real address, because the demo users are never mailed.
- [ ] **Google Cloud project in testing mode** (`w3-gcp`): Gmail and Calendar APIs, consent screen, your test accounts as test users. Add `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`. The steps are in `docs/GOOGLE_CONNECT.md`.
  **Then:** Claude runs the live email test (`w3-gmail`): send, receive and threaded reply through approvals.
- [ ] **Test accounts** (`w3-accounts`): a test Gmail/Workspace mailbox and a HubSpot developer test portal (plus a HubSpot app for `HUBSPOT_CLIENT_ID`/`SECRET`).
  **Then:** realistic demo data goes into them (`w5-data`), and the HubSpot adapter gets its first real run.
- [ ] **Submit Google OAuth verification** (`w7-google`) once the OAuth app and a public privacy policy exist. It takes weeks.
- [ ] **Stripe:** test keys first, then live keys and AUD prices (`w7-stripe`).
  **Then:** one real subscription end to end, then refund it.
- [ ] **Off-server backup storage:** an S3-compatible bucket (Backblaze B2, Cloudflare R2…) and an access key.
  **Then:** nightly backups get copied off the VPS. Today they only live on the VPS (14 days, restore-tested).
- [x] **Cartesia plan:** Pro, 100K credits a month (6 Nov). Live caps lowered to match: 95,000 characters a month platform-wide (`CARTESIA_MONTHLY_CHARACTER_LIMIT`) and 90,000 for the demo tenant. October used 58,746. Upgrade the plan before raising them.
- [ ] **Twilio number**, only when you want the AI Receptionist phone prototype (`v-reception`).

## Business (people outside the team, start early)

Company setup, the lawyer and insurance are being handled by someone else (6 Nov).

- [ ] **Company setup** (`w6-company`): Pty Ltd and ABN, business bank, Stripe Australia account.
- [ ] **Lawyer** (`w7-legal` → `w7-legal-final`): privacy policy, terms and DPA under the Australian Privacy Principles, published on the site. Include voice: AI disclosure, call-recording consent by state, transcripts (`v-legal`).
- [ ] **Insurance** (`w7-insurance` → `w7-insurance-bound`): professional indemnity and cyber quotes, then cover in place.
- [ ] **Design partners** (`w7-partners` → `w7-partners-signed`): outreach to 2–3 agencies; sign #1 with goals, a time-saved metric and a weekly feedback call, before the pilot on 9 Nov.

## Before taking a client's money (Claude builds these; tracked in the launch plan's "Path to paying clients")

- [ ] **Make BUSINESS_MODEL.md match the product** (`r-bm`). It says "Production Ready" and sells SSO, SOC 2, HIPAA, Salesforce/SAP/Oracle connectors and industry skill packs, none of which exist, plus six verticals when every agent so far is for a marketing agency. Your call what to cut and what to put on the roadmap.
- [ ] **Card checkout and billing portal** (`r-checkout`): Stripe Checkout and Stripe's customer portal. Today a subscription needs a card id that no screen collects. Needs the Stripe test keys first.
- [ ] **Enforce plan limits and rate limits** (`r-limits`): the per-plan limits in `packages/billing/src/entitlements.ts` are checked nowhere.
- [ ] **Bill usage** (`r-usage`): voice minutes over 300 and agents over the plan.
- [ ] **Customer data export and deletion** (`r-export`), which the privacy policy will promise.
- [ ] **Self-serve sign-up** (`w13-selfserve`): there is no sign-up page yet.

The pilot partner can be invoiced by hand, so none of these block the pilot on 9 Nov.

## Decisions for you (Claude won't do these on its own)

- [ ] **Morgan's weekly review schedule** is seeded *inactive*. Turn it on only after you've read a few of his proposals by hand.
- [ ] **Raising any agent's autonomy** is always your click in Approvals. Sarah and Iris went to `limited` on 27 Oct; Casey is still at `recommend`.
- [ ] **Go-ahead for task 6:** dry runs on 1 and 4 Nov.
