# Architecture — Dellivery NDR Rescue

## Scope and components

A single Node.js 22 service hosts the operator console, a WhatsApp-style customer web chat, evaluation APIs, and background workers. SQLite is the pilot state store. The only external shipment system is the challenge TMS sandbox; Twilio is an optional allowlisted voice provider. The chat does not send real WhatsApp messages.

```mermaid
flowchart TD
    TMS["TMS sandbox: NDR feed and shipment API"] -->|Paginated polling / AWB lookup| C["TMS client: rate limit, timeout, retry"]
    C --> O["Server orchestrator: intake, state, per-conversation serialization"]
    O <--> A["Rule-based agent and brand policy"]
    O <--> W["Customer web chat / eval hooks"]
    O <--> D[("SQLite: conversations, events, opt-outs, voice jobs")]
    O <--> U["Operator console: metrics, timeline, takeover"]
    O -->|Confirmed structured action + stable idempotency key| C
    C -->|Shipment update and independent read-back| TMS
    O -->|One reminder; authorized test only| V["Twilio voice adapter"]
    V -->|Signed callbacks, keypad confirmation| O
```

| Component | Responsibility |
|---|---|
| `server.js` | HTTP routing, polling, state transitions, serialized messages, write-back, reminders, operator controls, voice callbacks |
| `agent.js` | Deterministic intent extraction and language-specific replies; date/slot, address, pincode, landmark and payment preferences |
| `tms.js`, `sandbox.js` | TMS HTTP requests, rate limiting, retries, tenant setup and response errors |
| `brands.js` | Brand-specific tone, supported languages and allowed actions |
| `voice.js` | Optional allowlisted outbound phone calls, callback authentication and keypad flow |
| `backup.js`, `scripts/restore-backup.mjs` | Encrypted consistent SQLite snapshot and manual restore |
| `public/index.html`, `public/chat.html` | Operations console and customer capability-link chat |

## Data model

```mermaid
erDiagram
    CONVERSATIONS ||--o{ EVENTS : timeline
    CONVERSATIONS ||--o| VOICE_JOBS : optional_call
    CONVERSATIONS {
        text id PK
        text awb
        text tenant
        text ndr_key
        text brand
        text language
        text reason
        text status
        text state
        text created
        text updated
        integer reminder_sent
        integer human
        integer simulated
        text resolved_at
    }
    EVENTS {
        integer id PK
        text conversation_id
        text kind
        text text
        text created
    }
    VOICE_JOBS {
        text conversation_id PK
        text call_sid
        text stage
        text pending_idem
        text status
        text created
    }
    OPTOUTS {
        text tenant PK
        text awb PK
        text created
    }
```

These are logical relationships; SQLite does not declare foreign-key constraints for the timeline and voice-job tables. Tenant IDs are SHA-256 hashes of TMS keys. The raw keys are held in memory or configured as environment variables, not in these tables. The opt-out key is the composite tenant/AWB pair. Conversation state is JSON and includes a pending structured action and idempotency key when confirmation is required. Indexes on tenant/NDR and tenant/AWB support intake deduplication. Events record customer, agent, ops, system, TMS and voice activity; full conversation text is private operational data, not a public log.

## Conversation, write-back and failure handling

1. The middleware reads or polls the sandbox NDR feed with pagination; the server identifies an AWB, owner tenant, failure reason and brand policy. Existing active NDRs are reused.
2. The agent opens a reason-specific conversation in English, Hindi, Hinglish or Tamil. It collects and validates the desired outcome. Address correction checks pincode serviceability, and delivery dates must respect the allowed window.
3. The server stores the pending action and stable idempotency key before asking for confirmation. It does not report external success until a write is acknowledged.
4. A confirmed action is sent through the TMS client. The client spaces requests by about 2.1 seconds per key, uses a 10-second timeout, retries transient failures up to five attempts, and honors Retry-After. The same idempotency key is reused across attempts.
5. On success the conversation becomes resolved and a timeline event records the result. Uncertain or exhausted writes become needs_review. On startup, interrupted writing records also become needs_review; a matching configured key can recover confirmed actions, or an operator may re-enter the key and retry. Independent GET read-back helps reconcile the actual external state.
6. STOP records opt-out and suppresses automated outreach; refusal/abuse are handled respectfully. Human takeover pauses automated processing. One in-app reminder is produced after the configured interval; no response after another interval results in a permitted test voice call or operator handoff.

```mermaid
sequenceDiagram
    participant Customer
    participant Server
    participant DB as SQLite
    participant TMS
    Customer->>Server: Preferred delivery outcome
    Server->>DB: Store pending action and stable key
    Server-->>Customer: Confirm interpreted details
    Customer->>Server: Yes
    Server->>DB: Mark writing
    Server->>TMS: Mutation with idempotency key
    alt Transient failure or lost response
        Server->>TMS: Retry with same key
    end
    alt Acknowledged
        Server->>DB: Store outcome and event
        Server-->>Customer: Confirm success
    else Uncertain / retries exhausted
        Server->>DB: needs_review
        Server-->>Customer: Handoff / no false success
    end
```

## Required test interface

When `ENABLE_EVAL=true`, both exact routes are available without the operator token; use an authorized sandbox key and AWB.

| Method and path | Body | Response |
|---|---|---|
| POST `/api/eval/conversations` | `{"awb":"...","tms_api_key":"..."}` | `{"conversation_id":"...","messages":[{"text":"..."}]}` |
| POST `/api/eval/conversations/{id}/messages` | `{"text":"..."}` | `{"messages":[{"text":"..."}]}` after required external actions |

The operator UI uses separate authenticated APIs. A public reviewer session has a random 30-minute token and can access only its own synthetic conversation IDs (six scenarios per session). The server denies external intake, backup, TMS read-back and voice routes to reviewer tokens. Customer chat uses a random capability identifier. The synthetic local demo uses the same orchestrator but labels its writes SIMULATED TMS.

## Trade-offs and production plan

| Decision | Why this pilot uses it | Limitation / next step |
|---|---|---|
| Deterministic agent, no external LLM | Predictable writes and no prompt-based customer PII exposure | Limited open-ended/slang comprehension; add masked intent extraction behind a validation and confirmation layer only after evaluation |
| SQLite, one instance | Minimal dependencies, quick setup, transactional local state | Free hosting has ephemeral disk; use persistent storage or managed Postgres and a durable outbox/job queue |
| Polling | Works without reliable webhooks | Feed delay and request budget; use webhook plus polling reconciliation at scale |
| Stable idempotency key | Handles response loss without changing the logical operation | Provider must honor the key; reconcile uncertain state rather than guessing |
| Web chat and optional voice pilot | Easy evaluator access to conversation flow; no paid messaging integration required | In-app messages/reminders are not external WhatsApp delivery; call only consenting allowlisted destination; verify keypad mutation live |
| Operator token, reviewer scope and capability links | Simple isolated sandbox access | Replace with RBAC, authenticated customer sessions, encryption at rest, retention policies and audit controls for production |
| Render free deployment | No hosting cost for evaluation | Cold starts, temporary filesystem and no uptime guarantee; encrypted manual snapshots reduce but cannot eliminate data loss |

Success metrics must use matched baseline/control and later TMS delivery outcomes; a confirmed recovery action is a proxy, not proof of delivery or prevented RTO. Measure RTO rate, successful re-attempt delivery, contact rate, opt-outs, time to resolve, incorrect writes and cost per confirmed rescue. See [discovery](docs/discovery.md), [evaluation map](docs/evaluation-map.md), and [walkthrough](docs/walkthrough.md).
