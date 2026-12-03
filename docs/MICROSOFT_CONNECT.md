# Connecting Microsoft 365 (Outlook email and calendar)

For businesses on Microsoft 365. Agents read, search, flag, categorise, file, draft and send
Outlook email, and read, book, move and cancel Outlook calendar events, as the person who
connected. Everything goes through Microsoft Graph with Microsoft's own sign-in (OAuth). No
passwords are stored. Sending and invitations stay approval-gated like Gmail's.

The tools are `outlook__*` and `outlook-calendar__*`. They have the same actions and inputs as
`email__*` / `gmail__*` and `google-calendar__*`, so agents move between them with one click (§3).

## 1. One-time setup (the platform owner)

1. **Register the app** in Microsoft Entra (entra.microsoft.com → App registrations → New registration):
   - Name: anything clients will recognise, e.g. "AI Workforce".
   - Supported account types: **Accounts in any organizational directory (Multitenant)**, so
     every client's Microsoft 365 can connect.
   - Redirect URI: platform **Web**, `https://<your site>/api/integrations/microsoft/callback`.
     The Integrations page shows the exact one. It must match character for character.
2. **Certificates & secrets → New client secret.** Copy its **Value**, not its ID. It expires,
   at most after 24 months: put a reminder in the calendar to make a new one.
3. Put the **Application (client) ID** and the secret in `.env.production`, then restart:
   ```
   MICROSOFT_CLIENT_ID=...
   MICROSOFT_CLIENT_SECRET=...
   ```
   Optional settings:
   - `MICROSOFT_TENANT_ID`: `organizations` (default, work and school accounts),
     `common` (also personal Outlook.com, if the registration allows them) or one directory's id.
   - `MICROSOFT_REDIRECT_URI`: default `$NEXTAUTH_URL/api/integrations/microsoft/callback`.

API permissions don't need adding by hand. The sign-in asks for them:
- `offline_access`, `openid`, `profile`, `email`, `User.Read`;
- `Mail.ReadWrite`, `Mail.Send`;
- `Calendars.ReadWrite`.

All of them are delegated: the app only acts as the person who connected, in their own mailbox.

**Publisher verification** (App registration → Branding & properties) needs a Microsoft
Partner Network ID. Until it's done, Microsoft labels the app "unverified" on the consent
screen. In most client organisations, only an administrator can then approve it (§2). Do it
before onboarding clients, like Google's OAuth verification.

## 2. Connecting a business (Integrations page)

**Integrations → Microsoft 365 / Outlook → Connect Microsoft 365** → Microsoft's account picker and
consent screen → back to the page with both services connected.

How it works:
- `GET /api/integrations/microsoft/connect` sends a signed state (HMAC, tied to the user and
  tenant) and an httpOnly nonce cookie, valid for 10 minutes. These are the same checks as Connect
  Google (`createOAuthState` / `verifyOAuthState`).
- The callback (`/api/integrations/microsoft/callback`):
  - verifies the state;
  - exchanges the code;
  - refuses a connection without a refresh token;
  - reads who signed in (`/me`);
  - stores the tokens encrypted on the **Outlook** and **Outlook Calendar** connections, which
    leaves sandbox mode;
  - audits `INTEGRATION_CONNECTED`.
- Only the services whose permissions were granted are connected. A missing one is named on the page.

**Admin approval.** Many organisations only let administrators approve apps that read mail.
When that's the case, the page says so ("needs an administrator to approve this app"). The
client's Microsoft 365 admin then connects once. Their consent screen has **"Consent on behalf of
your organization"**, which approves the app for everyone in that organisation.

**Disconnect** (`POST /api/integrations/microsoft/disconnect`) deletes the stored tokens and
turns both connections off. Microsoft doesn't let an app withdraw its own grant. The person
removes it at myapps.microsoft.com, or an admin removes it under Enterprise applications in Entra.
The page says this.

**Tokens.**
- An access token lasts about an hour. `graphRequest` refreshes it with the refresh token when
  needed, and retries a call once if Graph rejects the token.
- Microsoft issues a new refresh token on every refresh. The adapter hands the newer
  credentials back (`updatedCredentials`), and `executeOnTenantConnection` stores them encrypted
  after the call.
- A refresh token that is no longer used expires after 90 days. An agent that hasn't run for
  that long needs reconnecting.
- A revoked or expired connection fails with "Reconnect it on the Integrations page".

## 3. Moving the agents onto it

Once Outlook email is connected, the card lists the agents set up for Gmail, another mailbox or
Google Calendar, with **Use Microsoft 365 for them** (a preview first, then **Move them**). It
uses the same switch as the IMAP mailbox: `POST /api/integrations/email/agents {to: "outlook"}`,
`packages/executor/src/mailbox-switch.ts`.

What it renames:
- `gmail__*` and `email__*` to `outlook__*`;
- `google-calendar__*` to `outlook-calendar__*`.

It renames them everywhere: instructions, contract, playbooks and tests, permissions and
approval policies. Each agent becomes a new version, so `limited`/`expanded` agents ask for
approval again until their tests pass.

Moving back:
- **Switch back to Gmail** brings Gmail and Google Calendar back.
- Moving to a plain IMAP mailbox keeps the Outlook calendar, since IMAP has none.

## 4. What the agents get (`packages/integrations/src/outlook.ts`)

| Tool | Risk | Notes |
|---|---|---|
| `outlook__list_emails`, `outlook__search_emails` | read | Gmail-style queries. `is:unread/read/starred/important`, `label:`, `in:<folder>` and dates become a Graph `$filter`, newest first. `from:`, `to:`, `cc:`, `subject:` and plain words become a `$search` (KQL), with read/flag/category checked on the results. Unsupported terms come back as `ignoredSearchTerms`. Max 50. |
| `outlook__get_email` | read | Whole message as text (20,000 characters max), `messageId`/`inReplyTo`/`references` for replies, attachment names. Doesn't mark it read. |
| `outlook__list_folders` | read | Top-level folders and one level of subfolders, with which is Sent, Drafts, Archive, Junk and Trash. |
| `outlook__modify_labels` | write_reversible | `UNREAD` (read state), `STARRED` (flag), `IMPORTANT` (high importance). Anything else is an Outlook category. `INBOX`/`SPAM`/`TRASH` are refused with "use move_email". |
| `outlook__move_email` | write_reversible | To `archive`, `junk`, `trash`, `inbox` (the mailbox's own folders), or a folder by name or path ("Clients/CloudNine"), optionally created. The email **keeps its id** (immutable ids). |
| `outlook__create_draft` | draft | In Drafts. With `inReplyTo`, a reply in the same conversation. |
| `outlook__send_email` | external_communication | Creates a draft, then sends it; a copy goes to Sent Items. With `inReplyTo`, it replies to the original found by its Message-ID (`createReply`, which keeps the conversation), with recipients and subject set to exactly what was approved. A failed send deletes its draft. |
| `outlook-calendar__list_events` | read | Between `timeMin` and `timeMax` (default: the next 30 days), repeating events one by one. Google Calendar's shape (`summary`, `start.dateTime`, `htmlLink`, attendees' `responseStatus`). |
| `outlook-calendar__get_event`, `outlook-calendar__find_free_time` | read | Free time counts events shown as busy, tentative or away. Free and working elsewhere don't count. |
| `outlook-calendar__create_event`, `outlook-calendar__update_event` | external_communication | Times are sent in UTC. Outlook sends the invitations and updates. Repeating events aren't supported yet: the agent is told to create a single event. |
| `outlook-calendar__delete_event` | destructive | A meeting you organised with attendees is **cancelled**, so they get a cancellation, unless `sendUpdates: "none"`. Otherwise it is deleted. |

Ids are Graph immutable ids: long strings that survive moves.

On a sandbox connection (`config.sandbox`), Outlook tools show the same fictional inbox and
calendar as the other mailboxes (`packages/tools/src/sandbox.ts`).

## 5. Limits worth knowing

- **Approval emails** (the platform's own notifications) still go through `SMTP_*`. Microsoft
  365 turns off password-based SMTP by default, so use a sending service (Postmark, Resend, SES)
  for those, not the Microsoft 365 mailbox.
- Shared mailboxes and other people's calendars aren't covered: the agent acts in the signed-in
  person's own mailbox and calendar.
- Graph limits each mailbox to 10,000 requests per 10 minutes. A throttled call is retried once,
  after the wait Graph asks for (up to 5 s).

## 6. Testing

- `packages/integrations/src/outlook.test.ts` uses a fake Microsoft, so no account or network is
  needed. It covers:
  - query translation, labels, times and free slots;
  - the sign-in link and granted scopes;
  - one refresh shared by concurrent calls, with the newer tokens handed back;
  - revoked connections, and the retry after a rejected token;
  - listing, replies that keep the conversation with exactly the approved recipients, a failed
    send cleaning up its draft, moving, calendar times, and cancellations.
- `packages/executor/src/__tests__/mailbox-switch.test.ts` covers moving agents to Microsoft 365
  and back, calendar included.
- `packages/tools/src/sandbox.test.ts` covers the sandbox data.

Not yet run against a real Microsoft 365 account: the first one should be the business's own.
