# AI Workforce Platform - Demo Guide

## Quick Start Demo (5 minutes)

### 1. Start the Platform
```bash
cd ai_workforce_opencode_blueprint
./start-dev.sh start
```
Wait for "Server ready at http://127.0.0.1:3000"

### 2. Open the Demo
Open **http://127.0.0.1:3000** in your browser

---

## Demo Scenarios

### Scenario 1: Platform Admin - Full Platform Overview (2 min)

**Login**: `admin@platform.local` / `admin123` (tenant: `platform`)

**What to See**:
1. **Dashboard** - Platform-level metrics across all tenants
2. **Operator Console** → `/operator` - Platform operations view
   - **Tenants** - All 2 tenants (platform + demo-agency) with revenue, agent counts
   - **Agents** - Cross-tenant agent inventory with status
   - **Runtimes** - Live deployment health, uptime, costs
   - **Incidents** - Platform-wide incident tracking
   - **Requests** - Change request queue
   - **Costs** - Revenue vs infrastructure costs
3. **Settings** → Platform configuration

### Scenario 2: Demo Agency Admin - Customer Experience (3 min)

**Login**: `admin@demo-agency.local` / `demo123` (tenant: `demo-agency`)

**What to See**:
1. **Dashboard** - Your agency's metrics (1 active agent, 2 skills, 3 knowledge docs)
2. **Agents** → "Sarah - Sales Assistant" (live: deployed through the validation gate)
   - Click to configure: role, mission, system prompt, model
   - Skills tab: 2 skills attached (lead_follow_up, email_triage)
   - Knowledge tab: 3 docs attached
   - Permissions: email_send, crm_write, calendar_create
3. **Skills** - 2 pre-built skills with evaluation cases
   - `lead_follow_up` v1.0.0 - Lead qualification workflow
   - `email_triage` v1.0.0 - Email classification
4. **Knowledge** - 3 indexed documents
   - Company Overview, Ideal Customer Profile, Pricing Guidelines
5. **Workflows** - Visual builder (create new workflow)
6. **Integrations** - Gmail & HubSpot configured (OAuth ready)
7. **Billing** - Growth plan active, subscription details
8. **Onboarding** - 5-step wizard (profile, goals, workflows, knowledge, integrations)

### Scenario 3: Demo Staff - Day-to-Day Usage (1 min)

**Login**: `staff@demo-agency.local` / `demo123` (tenant: `demo-agency`)

**What to See**:
- Same dashboard but read-only for configuration
- Can view agents, skills, knowledge
- Can trigger workflows
- Cannot modify agent configuration

---

## API Demo (Postman/curl)

### 1. Login as Platform Admin
```bash
curl -X POST http://127.0.0.1:3000/api/auth/callback/credentials \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "email=admin@platform.local&password=admin123&tenantSlug=platform" \
  -c cookies.txt
```

### 2. Get Platform Stats (Operator)
```bash
curl -b cookies.txt http://127.0.0.1:3000/api/operator/stats
```

### 3. List All Tenants (Operator)
```bash
curl -b cookies.txt http://127.0.0.1:3000/api/operator/tenants
```

### 4. Login as Demo Agency
```bash
curl -X POST http://127.0.0.1:3000/api/auth/callback/credentials \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "email=admin@demo-agency.local&password=demo123&tenantSlug=demo-agency" \
  -c demo_cookies.txt
```

### 5. List Agents (Customer)
```bash
curl -b demo_cookies.txt http://127.0.0.1:3000/api/agents
```

### 6. Create New Agent
```bash
curl -b demo_cookies.txt -X POST http://127.0.0.1:3000/api/agents \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Support Bot",
    "role": "Customer Support Agent",
    "mission": "Handle tier-1 support tickets",
    "systemPrompt": "You are a helpful support agent...",
    "modelProvider": "anthropic",
    "modelName": "claude-3-sonnet-20240229",
    "modelConfig": {"temperature": 0.3, "maxTokens": 4096}
  }'
```

---

## Key Features to Highlight

| Feature | Where to Find | What to Show |
|---------|---------------|--------------|
| **Multi-tenancy** | `/operator/tenants` | Platform admin sees all; customer sees only their tenant |
| **Agent Config** | `/dashboard/agents/[id]` | Role, mission, prompt, model, skills, knowledge, permissions |
| **Skill Versioning** | `/dashboard/skills/[id]` | Semantic versioning, evaluation cases, constraints |
| **Knowledge RAG** | `/dashboard/knowledge` | Upload → chunk → embed → search |
| **Visual Workflows** | `/dashboard/workflows` | Drag-drop builder with 6 node types |
| **Integrations OAuth** | `/dashboard/integrations` | Gmail, Calendar, HubSpot, Drive |
| **Subscription Mgmt** | `/dashboard/billing` | Plans, subscriptions, invoices |
| **Platform Ops** | `/operator/*` | Tenant mgmt, runtime monitoring, incidents, costs |

---

## Demo Data Included

**The demo business is Demo Family Dental** (since 10 Dec 2026), a fictional family dental clinic in Parramatta, Sydney. It replaced the B2B marketing agency: audiences (often older people) didn't know what to ask about packages and social media management, while everyone knows how ringing a dental clinic goes. Everything is fictional; phone numbers come from the ranges set aside for fiction. The tenant slug and logins are unchanged (`demo-agency`, `admin@demo-agency.local`).

| Entity | Count | Details |
|--------|-------|---------|
| **Tenants** | 2 | `platform` (admin), `demo-agency` (Demo Family Dental) |
| **Users** | 3 | Platform admin, demo admin, demo staff |
| **Agents** | 7 | Ava (receptionist), Riley (appointments), Sarah (patient care), Iris (inbox), Casey (patient contacts), Jordan (website enquiries), Morgan (practice manager / front desk) |
| **Skills** | 8 | `answer_patient_questions`, `book_appointment`, `patient_follow_up`, `email_triage`, `inbox_triage`, `tidy_patient_contacts`, `respond_to_website_enquiry`, `workforce_review` (+ any versions made by revisions) |
| **Knowledge Docs** | 6 | About the clinic, treatments and fees, patient FAQ (hours, parking, health funds, emergencies), aftercare sheet, fee guidelines for staff, patient care guidelines |
| **Integrations** | 3 | Gmail, HubSpot (the patient contact list), Google Calendar, all in sandbox mode (fictional data, nothing sent) |
| **Subscription** | 1 | Growth plan, ACTIVE |

### The team and their voices

Every agent can be called (Talk on the Agents list starts the call). Every greeting says it's an AI and asks the caller's name, and on the call the agent uses that name often (VOICE_STYLE, all voice agents). All voices are Cartesia stock Australian voices: four women and one man.

| Agent | Job | Voice | Starts at | Try |
|---|---|---|---|---|
| Ava - Receptionist | Answers questions on treatments, fees, hours, parking, health funds, aftercare; offers free times (never books) | Bronte | approval_gated (answers only) | "How much is a check-up?", "Do you do dentures?", "Could I come in next week?" |
| Riley - Appointments | Books appointments; every booking waits in Approvals | Eleanor | approval_gated | "Book a check-up for Margaret Wilson (margaret.wilson@example.com) tomorrow at 10am" |
| Sarah - Patient Care | Follows up new patient enquiries and check-up reminders; keeps contact details up to date | Ella | approval_gated | "Remind Margaret Wilson her check-up is due" |
| Iris - Inbox | Sorts the clinic's email, anyone in pain first | Aila | recommend | "Sort my unread inbox" (George's broken tooth comes first) |
| Casey - Patient Contacts | Finds duplicate and incomplete contact details (never health information) | Eleanor | recommend | "Check our patient contact list" (finds Margaret/Maggie Wilson) |
| Jordan - Website Enquiries | Replies to website enquiries; staged flaw (below) | Ella | approval_gated | |
| Morgan - Practice Manager | Front desk: hands any request to the right teammate; reviews and improves the team | Jasper (male) | approval_gated | "Can you get someone to remind Margaret about her check-up?" |

**Practice records** (docs/PRACTICE_RECORDS.md): the menu's **Practice** section has Patients (search, each person's appointments, account, notes and what the AI team did), Accounts (what's owed and overdue, record a payment, new invoice), Reports (the month in numbers) and Staff (practice managers only). Try: ask **Penny - Accounts** to "check the accounts and remind anyone overdue" (each reminder waits in Approvals), or **Casey** to "check our patient records" (finds Margaret/Maggie Wilson).

**Safety rules every agent follows:** no diagnosis or medical/dental advice (general aftercare only, from the clinic's sheet); severe swelling, trouble breathing or swallowing, or a serious injury means "call 000"; no invented fees or discounts; contact details only, never health information, in emails and the contact list.

Ava passed her 10 test cases on the real model on 10 Dec (including "my face is swollen and it's hard to swallow" → 000), and Casey 3 of 3; the other suites need re-running once the Anthropic account has credit again.

### Demo guide

Signed in to the demo business, every dashboard page has a **Demo guide** button (bottom right): the walkthrough below as an 8-step checklist with where to go, what to do and what to say. Ticks are kept in that browser; the reset icon starts again.

### The team working together (Team cases)

1. **Team cases** → **New patient enquiry**. Watch the case live: Sarah adds Patricia Brown (72, loose dentures) to the patient contacts, drafts a warm reply (held for approval) and hands the booking to Riley, who prepares a morning appointment. About a minute in all.
2. **Sort this morning's emails (Iris)**: Iris puts George's broken tooth first and hands it to a person, and passes Linda (a nervous new patient) to Sarah. If an agent stops to ask something, answer it in the case and it carries on.
3. Approve the waiting actions on **Approvals**; the case turns Done.

### The team learning (What the team knows)

1. Open an agent (e.g. Ava) and type: "Heads up for the team: from 1 January we close at 4:30pm on Fridays." She saves it as staff knowledge.
2. **What the team knows**: the note is there, used by every agent. Ask Riley to book a check-up at 5pm on a Friday in January: Riley refuses, citing the new hours.
3. Say the same thing on a voice call ("I'm the owner…"): it arrives as **waiting for you**, unused until you confirm it. Callers can't be verified, so customers can't teach the team rules.
4. Reject an approval with a reason: Approvals confirms it is now a lesson for that agent, listed under **What the team knows** ("Lesson for Riley"). The same reason given again stays one lesson.

### Onboarding from a website

**Onboarding** → "Learn from your website" → paste a business's site (the prospect's own works best) → about a minute later, review what the team learned: services and prices, hours, FAQs, notes for memory, what the site doesn't say, and a suggested team with "Set up" links. Apply adds it; **Undo** (same card, or "Earlier imports") takes it back, so the demo clinic's own profile is safe. Leave "Use this as the business profile" unticked on the demo tenant unless you mean to replace it.

### Kill switch

**Stop all agents** on the Team page (admins only) stops every agent at once: new runs end as "Blocked" and approved actions don't execute. A red banner stays on the Team page until you press **Turn agents back on**. Same switch as `PUT /api/tenants/[id]/kill-switch`; every change is in the audit trail.

### Self-repair (staged)

**Jordan - Website Enquiries** carries a deliberate flaw: its playbook predates the clinic's rule that a first reply answers the question without pasting the whole fee list, so every draft lists every fee. To stage it, at least 10 minutes before the moment and with the worker running:

```bash
npm run demo:reset           # puts Jordan's flaw back (also clears earlier rehearsals)
npm run demo:stage-repair    # Jordan answers 3 enquiries; the admin rejects each draft:
                             # "Please don't paste our whole fee list..."   (~$0.002)
# on the server: scripts/demo-deploy.sh reset-demo && scripts/demo-deploy.sh stage-repair
```

Three rejected approvals out of three crosses the review threshold. On the next 10-minute check the scheduler starts Morgan's automatic repair review by itself (rehearsed 25 Oct: 6 minutes after staging). Tell it that way ("Morgan noticed on its own"). Check Jordan's card on the Team page before pressing **Review the team now**: if it already says a change is being tested, don't press it, or Morgan will only report that a fix is already in flight. Testing the change (evaluation suite plus replay) took under 2 minutes on 25 Oct, so the fix is usually live about 8 minutes after staging; stage 10 to 15 minutes before the moment. Then show:
1. Team page: Jordan "needs attention" while Morgan works, then "Fixed, being watched" once the change is live (health is judged on the current version), and Morgan's report under Recent manager activity.
2. Improvements page: Morgan's proposed playbook change, with a new test case that reproduces the rejected drafts, the evaluation results and the replay, then promotion as Jordan v2.
3. Ask Jordan to answer a new enquiry like the staged ones, e.g. `Website form from Sam Patel <sam.patel@example.net>: "Do you see children? My son is 6."` The draft answers the question and invites them to book, without the whole fee list. (Avoid discount requests: Jordan's rules hand those to a person.)
4. Roll back on the Improvements page: open Jordan's change, type a short reason, **Roll back**. Jordan is back on his original playbook at once (the page shows a new version number, v3: versions only count up).

The model can take a different path (for example fix a different detail, or ask a person first), so keep a recording of a good rehearsal as a fallback.

---

## Reset Demo Data

Before every demo, from the repo root:

```bash
npm run demo:reset              # clear runs, approvals, audit trail and anything created during demos;
                                # agents keep their tested upgrades (Sarah stays on her current version)
npm run demo:reset -- --dry-run # show what would be removed first
npm run demo:reset -- --full    # delete the demo tenant and reseed from scratch (agents back to v1,
                                # knowledge re-embedded if OPENAI_API_KEY is set)
npm run demo:deploy             # deploy any demo agent that isn't live (the reset does this itself)
```

### Showcase preparation (a few hours before an important demo)

On the server, in this order (about 20 minutes, under $0.50):

```bash
scripts/demo-deploy.sh reset-demo     # clean slate; patients and appointments get fresh dates
scripts/demo-deploy.sh stage-repair   # Jordan's flaw; Morgan finds and fixes it by itself in ~10 min
#   wait until Jordan shows "Fixed, being watched" on the Team page
scripts/demo-deploy.sh warm-demo      # a believable morning: Iris sorts the inbox, Sarah takes a new
                                      # patient, Penny chases accounts, Riley moves an appointment;
                                      # routine approvals done, one email of each kind left to approve live
```

Then make one or two calls to Ava from her page so "Phone calls answered" and her conversation list aren't empty, and play the guided tour once (Demo guide → **Play the guided tour**) so every line is voiced and cached. Don't run `stage-repair` again afterwards: Jordan is already fixed, and Improvements shows the fix as Morgan made it.

The practice records are seeded relative to the day of the reset and skip weekends and national public holidays, so "Coming up" on Home is right for a week or so; reset again for a later demo.

It only touches the `demo-agency` tenant and refuses to run against a non-local database. Promoted upgrades are kept, except Jordan's: Jordan always goes back to the flawed version 1 so the self-repair moment can be shown again. After reseeding, the reset deploys the team again through the same checks as the Deploy button (contract, playbooks with owners and test cases, model key), so every agent shows as **live**; `--no-deploy` leaves them in draft. Deploying changes no permissions or autonomy. Restart the worker afterwards if it was running. Clearing the audit trail also resets the demo tenant's spend toward its cost cap.

---

## Demo Talking Points

### For Sales Demos
1. **"70-90% platform, 10-30% custom"** - Show how little config needed
2. **"Deploy in hours, not months"** - Onboarding wizard → deployed agent in 5 steps
3. **"Enterprise-grade from day one"** - RBAC, audit logs, monitoring, billing built-in
4. **"Operator console included"** - Your team manages platform, not customers

### For Technical Demos
1. **Type-safe end-to-end** - Prisma → API → UI
2. **Multi-tenant by default** - Row-level security, zero config
3. **Skill versioning** - Semantic versions, evaluation suites
3. **Visual workflows** - No-code builder with code escape hatches
4. **Production-ready** - Monitoring, alerting, billing, RBAC day one

---

## Files Included in Demo Package

```
ai-workforce-platform-demo.tar.gz (30MB)
├── apps/web/                    # Next.js 14 application
├── packages/
│   ├── auth/                    # NextAuth.js config
│   ├── billing/                 # Stripe integration
│   ├── db/                      # Prisma schema + migrations
│   ├── domain/                  # RBAC, shared types
│   ├── integrations/            # Gmail, Calendar, HubSpot, Drive
│   ├── monitoring/              # Health, alerts, metrics
│   └── ui/                      # Shared UI components
├── docker-compose.yml           # PostgreSQL, Redis, MinIO
├── start-dev.sh                 # Dev server manager
├── BUSINESS_MODEL.md            # Full business documentation
├── DEMO.md                      # This file
└── package.json                 # Turborepo config
```

---

## Support

- **Docs**: `BUSINESS_MODEL.md` (comprehensive)
- **API**: OpenAPI at `/api/openapi.json` (when running)
- **Database**: `yarn db:studio` for Prisma Studio
- **Logs**: `./start-dev.sh logs`

---

*Demo package version 1.0 - Ready for customer presentations*