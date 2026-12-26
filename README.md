# Dellivery NDR Rescue

A compact Node.js 22 prototype for helping customers recover a cash-on-delivery shipment after a non-delivery report. The flow reads an NDR from the TMS, opens a WhatsApp-style web chat, asks the customer for a complete outcome, confirms before a change, and shows the result in an operator timeline.

The agent uses deterministic rules and reviewed message templates in English, Hindi, Hinglish, and Tamil. Customer text is not sent to a language model. This makes the demo explainable and keeps prompt-based PII exposure out of scope, but it also limits language understanding; unclear messages should go to an operator.

## Project map

| File | Purpose |
|---|---|
| `server.js` | HTTP API, conversation state, timeline, operator actions, and reminder worker |
| `agent.js` | Language templates, date parsing, intent classification, address extraction |
| `brands.js` | Per-brand policy for tone, languages and permitted actions |
| `tms.js` | TMS client with request spacing, timeout, retries, and idempotency header |
| `sandbox.js` | Idempotent sandbox-tenant creation with retry and error handling |
| `public/index.html`, `public/chat.html` | Operator console and separate customer-facing chat |
| `docs/discovery.md` | Users, workflow, measures, scope, and risks |
| `docs/evaluation-map.md` | Rubric points, evidence, and remaining live checks |
| `docs/walkthrough.md` | 20-minute demo outline and interview answers |
| `scripts/eval.mjs`, `scripts/eval-routes.mjs` | Classifier replay and all-300 route-level offline evaluation |
| `test/` | Unit and route tests, including lost-response behavior |

## Run locally

Node.js 22.13 or newer is required for the built-in SQLite module. No npm packages are required.

```sh
export OPS_TOKEN='choose-a-long-random-token'
export ENABLE_EVAL=true
npm start
```

Open `http://localhost:3000`, enter the operations token, and connect. The selected conversation has an **Open customer chat** link. The link is a random capability URL for sandbox use; anyone who receives it can access that chat. Do not share real shipment links publicly.

### Automated intake and configuration

Set `TMS_API_KEY` in the deployment environment to your tenant key to enable polling every five minutes. To obtain the value, connect to the console, choose **Create sandbox key**, then **Copy sandbox key** and paste the value into the deployment provider’s secret environment setting. Do not paste it into GitHub or a public document. The poller imports open NDRs in pages, starts at most 100 new conversations per cycle, suppresses repeats for the same tenant/NDR, and recovers confirmed pending writes. An operator can also click **Import & contact NDRs** using an entered key. Opening a chat creates its first message; the app does not deliver the URL to customers over an external messaging provider.

Optional settings:

- `POLL_MS`, `POLL_BATCH_SIZE`: interval and maximum number of new conversations in a cycle.
- `BRAND_POLICIES_JSON`: keyed by brand, e.g. `{"boAt":{"tone":"formal","languages":["en","hi","hinglish"],"actions":["reattempt","address","rto"]}}`. Unsupported actions hand off to an operator; STOP always works.
- `PILOT_COST_INR`: total measured pilot cost; the console divides this by confirmed rescue requests. Demo and actual sandbox metrics are shown separately. Potential savings use ₹150–₹200 per confirmed recovery assuming a successful delivery; this is not measured RTO avoidance.


### Live TMS path

Use **Create sandbox key**, then **Find open NDRs**, or enter an AWB and sandbox key and select **Start conversation**. A confirmed re-attempt, address, prepaid, or RTO action is written to the TMS. Address changes check pincode serviceability first. Every pending mutation keeps its idempotency key in the conversation state so a retry uses the same key.

### Local demo path

Choose one of the synthetic scenarios and select **Start local demo**. The Hinglish unreachable scenario can be completed by entering a valid date within the next three days, `morning`, then `yes`. The timeline labels the write `SIMULATED TMS`. Demo actions never call or change an external shipment.

## Evaluation endpoints

Set `ENABLE_EVAL=true` in the deployment environment for the required test hooks. They use the real TMS sandbox and do not use synthetic demo shipments.

| Method and path | Request | Result |
|---|---|---|
| `POST /api/eval/conversations` | `{"awb":"...","tms_api_key":"..."}` | `conversation_id` and the opening agent message |
| `POST /api/eval/conversations/{id}/messages` | `{"text":"..."}` | Agent replies after any required TMS action finishes |

The evaluation endpoints are unauthenticated when enabled. Keep the deployment isolated to sandbox data.

## Reliability and safety

- TMS requests are spaced per API key to stay below 30 requests per minute. Requests time out and retry transient network, 408, 425, 429, and 5xx failures with backoff; numeric or date-form `Retry-After` is honored.
- Every TMS mutation requires an idempotency key. The same key is reused after a lost response and on an operator retry.
- NDR reads paginate through `next_page`. The console shows a timeline for each shipment.
- A change is not written until the customer confirms it. STOP opts out; abusive messages close politely. The agent does not promise refunds or discounts.
- The server does not print customer message bodies or API keys. This prototype does store conversation text in SQLite for the operator timeline. Protect the disk and restrict console access before using real customer data.
- Keys are held in process memory or the host environment, not SQLite. The database stores tenant hashes and confirmed pending actions. A configured matching tenant key can recover an interrupted write; other tenants require an operator to re-enter their key.

## Tests and sample evaluation

```sh
npm test
node scripts/eval.mjs /path/to/sample_conversations.jsonl
node --no-warnings scripts/eval-routes.mjs /path/to/sample_conversations.jsonl
```

The route tests use a fake TMS and cover a lost write response, repeated idempotency key, STOP, sandbox retries, operator authentication, a fully simulated demo, and a fail-closed unknown pincode response. The offline evaluator scores intent and structured extraction only. It does not test the UI, TMS, serviceability, persistence, or delivery outcome. The pilot conversation pack is not included in this public repository; do not publish customer data. The local supplied pack achieved 244/244 on the classifier checks and 300/300 on the route replay. See `docs/eval-results.json` for breakdowns. The route replay uses a fake TMS and a fixed date, and safety/redirect checks verify reply presence and absence of writes, not linguistic quality. This is in-sample evidence, not a hidden-test or live-provider result.

## Deployment limits

Use one app replica and a persistent disk for SQLite. Render's free instance has ephemeral storage, so conversation data can reset on restart. The external sandbox tenant endpoint previously returned HTTP 500; during live verification on 26 Dec 2026 tenant creation, NDR retrieval and a confirmed re-attempt write succeeded. Retry handling cannot fix a sustained upstream outage. The synthetic demo lets a reviewer exercise the conversation flow during that outage, but it is not evidence of real TMS writes.

This is a five-day pilot prototype, not a production customer-contact system. It does not include outbound WhatsApp delivery, a reliable external notification channel, a durable external job queue, a production identity system, encryption-at-rest, retention controls, or a production-scale outbound voice campaign. The optional, allowlisted voice pilot is described below. The one reminder is written to the in-app timeline, not sent to a customer through WhatsApp.

### Independent TMS read-back

Select a real sandbox shipment and click **Verify TMS read-back**. This makes a separate authenticated `GET /v1/shipments/{awb}` request and shows the provider's status, payment mode (if returned), and sanitized timeline event types. It does not infer success from the chat or expose unrelated customer data. The operator timeline records the GET. A successful GET alone does not prove that a particular field was changed; inspect the relevant returned status/event alongside the original confirmation.

### Optional outbound voice pilot

Voice is disabled by default. Only use a consenting, verified test destination; **never dial pilot dataset numbers**. The provider is Twilio Voice, separate from the TMS. Configure these as deployment secrets (no values in Git):

- `VOICE_ENABLED=true`
- `PUBLIC_BASE_URL=https://your-app.onrender.com` (exact public HTTPS origin, no trailing slash)
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`
- `VOICE_TEST_TO`: authorized verified test phone in E.164 format
- `VOICE_TEST_AWB`: one open test shipment in your own sandbox tenant

The no-reply worker places one call after a reminder for that shipment. To test the provider immediately, select that shipment (no prior customer replies or takeover) and click **Call authorized test number**, then approve the call. The keypad offers next available morning, return, and opt-out. A second keypad confirmation is required before the normal TMS mutation. The provider's signed callback updates the call timeline; duplicate callbacks or uncertain call creation do not create duplicate calls. A terminal unresolved call is assigned to operations. Voice does not collect payment details or record calls. It is a deliberately allowlisted pilot, not a bulk calling service. Keep voice disabled until credentials and consent are in place. Provider voice/language availability and actual telephone delivery require live testing.

### Resilience on free hosting

The app's SQLite path already supports a persistent volume at `/data/rescue.db`; a paid Render service with a disk mounted at `/data` can prevent local data loss on restart/deploy and avoids free-instance sleeping. Free hosting cannot guarantee either behavior. Until switching plans, use **Download encrypted backup** in the connected operator console before deploying or restarting. Choose a private 16+ character passphrase and keep the resulting encrypted file and passphrase separately. The backup uses SQLite's consistent snapshot API and AES-256-GCM. Restore locally to a *new* file with `BACKUP_PASSPHRASE` set and `node scripts/restore-backup.mjs FILE.ndrbak recovered.db`; set `DB_PATH` to that file on startup. The free host still cannot restore files automatically across restarts, and data since the last snapshot may be lost. TMS outcomes remain in the sandbox; never assume local SQLite and external TMS are identical.
