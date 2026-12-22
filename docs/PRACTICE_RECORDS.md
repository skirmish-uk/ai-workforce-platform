# Practice records: patients, accounts, reports, staff

The business's own records of the people it serves, for its staff and its AI team. Built 10 Dec
2026 for the dental demo; generic underneath ("clients", named per business: `Tenant.settings.terms`,
`{ client: 'patient', clients: 'patients' }` for Demo Family Dental).

## Data (`packages/db/prisma/schema.prisma`)

| Model | What it holds |
|---|---|
| `Client` | Name, phone, email, status (`lead`, `active`, `inactive`), health fund, practical notes (`summary`), last visit, next check-up due |
| `ClientAppointment` | When, how long, what for (`kind`), with whom (`staffName`), status (`booked`, `completed`, `cancelled`, `no_show`) |
| `ClientInvoice` | Number (`INV-1001`…, unique per business), description, issued/due, amount, health-fund part, paid so far, status (`open`, `paid`, `void`), last reminder. Money is whole cents. Overdue = open, past due, something owing (worked out, not stored) |
| `ClientPayment` | Amount, method (`card`, `cash`, `bank_transfer`, `health_fund`), when, who recorded it |
| `ClientNote` | A note by a person (`userId`) or an agent (`agentId`) |

Every row carries `tenantId`; every query filters on it.

## Pages (simple menu, "Practice")

- **Patients** `/dashboard/clients`: search, filter (new enquiries, active, not active), add someone; each person's page has contact details (editable), appointments, account (record a payment), notes and what the AI team did for them (their `practice-records__*` tool calls naming them, from the audit trail).
- **Accounts** `/dashboard/accounts`: owed / overdue / received in 30 days, invoices (owing, overdue, paid, all), record a payment (never more than is owed), new invoice (a health-fund amount paid on the spot is recorded as a payment).
- **Reports** `/dashboard/reports`: one month: money received (by method), invoiced, owed now, appointments by outcome, new patients, the AI team's calls and finished jobs.
- **Staff** `/dashboard/staff` (practice managers only): add staff (practice manager or reception), change roles, set a new password, remove.

Times show in the business's time zone (`Tenant.settings.timeZone`), whoever is looking.

## API

`GET/POST /api/clients`, `GET/PUT /api/clients/[id]`, `POST /api/clients/[id]/notes`, `GET/POST /api/accounts`, `POST /api/accounts/[id]/payments`, `GET /api/reports?month=YYYY-MM`, `GET /api/records` (terms, overdue count, time zone). All for the business's own team (`apps/web/src/lib/records.ts`): practice managers and reception alike.

**Roles (fixed 10 Dec):** a business's admin could create (or promote someone to) `PLATFORM_ADMIN`, which sees every business. Now `canAssignRole` (`packages/domain/src/rbac`) limits what each role can hand out: business admins give only practice manager (`CUSTOMER_ADMIN`) or reception (`CUSTOMER_STAFF`); nobody changes their own role; the last practice manager can't be demoted or removed; audit rows no longer copy a deleted user's password hash.

## Agents (`packages/integrations/src/practice-records.ts`)

Tools `practice-records__*`, through the **Practice Records** connection (switch it off on Integrations and the agents lose access):

| Tool | Risk |
|---|---|
| `search_clients`, `get_client`, `list_unpaid_invoices` | read |
| `create_client` (refuses a duplicate email), `update_client`, `add_note` | write_reversible: approval-gated agents ask first |

The adapter is `internal`: `executeOnTenantConnection` passes the tenant (and the agent, for note attribution) as its credentials; nothing the model sends can choose another business. Agents never record payments or change invoices.

Demo: **Sarah** adds new patients and notes what she sent; **Casey** finds duplicates (Margaret and Maggie Wilson share an email) and recommends fixes; **Penny - Accounts** (new) lists overdue invoices, drafts one kind reminder each (held for approval), notes it, and lists who needs a phone call instead.

## Demo data (`packages/db/prisma/seed-records.ts`)

13 fictional patients, six months of appointments (weekdays, Sydney time), 12 invoices (5 overdue, $1,325), payments and notes, all relative to the day the seed runs. Created only while the business has no records, so reseeding never duplicates them; `npm run demo:reset -- --full` starts them again.

## Your data: export and deletion (11 Dec 2026)

- **Download all your data** (Settings, practice managers; `GET /api/data-export`): one JSON file with everything held about the business: people (no password hashes), clients, appointments, invoices, payments, notes, documents, team notes, agents and playbooks, schedules, evaluations, revisions, cases, tasks, approvals, hand-offs, workflows, connections (never their credentials), subscriptions and the activity log (newest 50,000 rows). Audited `DATA_EXPORTED`.
- **Remove a patient** (their page, practice managers; `DELETE /api/clients/[id]`): deletes them with their appointments, notes, invoices and payments. Asks again if they still owe money (`?confirm=owing`); reminds that health and tax records usually must be kept 7 years. Audited `CLIENT_REMOVED` without their details.
- **Delete a business** (operator console, Tenants, platform admins; `DELETE /api/tenants/[id]?confirm=<exact name>`): everything goes, its playbooks included; never the business you're signed in to. Recorded as `TENANT_DELETE` in the platform's own log (it was written to the deleted business before, which failed after the deletion had happened).
