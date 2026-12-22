# Connecting HubSpot

For businesses that keep their customers in HubSpot. Agents with `hubspot-crm__*` tools (search, read, create and update contacts; companies; deals) work on the real portal once it's connected; until then the demo's HubSpot connection is a sandbox with sample data.

## Connect (Integrations → HubSpot CRM)

1. In HubSpot: **Settings → Integrations → Private apps → Create a private app**.
2. **Scopes:** CRM contacts, companies and deals, read and write (`crm.objects.contacts.read/write`, `crm.objects.companies.read/write`, `crm.objects.deals.read/write`).
3. Create it, open **Auth**, copy the access token (`pat-…`) and paste it into the card.

`POST /api/integrations/hubspot { token }` checks the token with HubSpot before storing anything: `account-info/v3/details` (which portal; a 401 means a wrong token) and one contacts read (a 403 means missing scopes). Only then is it stored, encrypted, on the **HubSpot CRM** connection (`storeOAuthConnection`), which leaves sandbox mode. The token is never sent back to the browser. Ten attempts per business per hour (`HUBSPOT_CONNECT_ATTEMPT` audit rows). `INTEGRATION_CONNECTED` / `INTEGRATION_DISCONNECTED` are audited.

**Disconnect** (`DELETE`) clears the token here. A private app's token can't be revoked through the API: delete the private app in HubSpot to revoke it there.

## Not done yet

- Not yet run against a real portal (to-do `hub-1`, `hub-2`: a free developer account and a test portal). The first real check should be a search, then one approval-gated create.
- OAuth (HubSpot's "public app" sign-in) for many clients at once: the private-app token is simpler per client and enough for pilots.
