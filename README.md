# Dellivery NDR Rescue

A small, single-process Node.js 22 prototype: TMS sandbox → customer chat simulator → confirmed write-back → operator timeline. Read [discovery](docs/discovery.md) first. No npm packages or LLM API keys are needed. The language agent is rules and templates, not an LLM; this is a deliberate, explainable trade-off and is not a claim of broad multilingual accuracy. Sandbox tenant creation retries transient network, 429 and 5xx failures with one idempotency key, so a lost response does not deliberately create a second test tenant.

## Run locally

```sh
export OPS_TOKEN='choose-a-long-random-token'
export ENABLE_EVAL=true
npm start
```

Open `http://localhost:3000`, enter the operations token, an NDR AWB, and your sandbox tenant key. The customer simulator and operator chat are in the console. Set `PORT`, `DB_PATH`, `TMS_BASE_URL` or `REMINDER_MS` if needed. Node 22.13+ is required for built-in SQLite. Run `npm test`.

Test endpoints, only when `ENABLE_EVAL=true`:

* `POST /api/eval/conversations` JSON `{ "awb": "...", "tms_api_key": "..." }`
* `POST /api/eval/conversations/{id}/messages` JSON `{ "text": "..." }`

The key remains in process memory, never in logs or SQLite. Restarting loses it; an operator must supply it again to retry a pending write. Operations API requires `Authorization: Bearer <OPS_TOKEN>`; the evaluation endpoints are intentionally unauthenticated when enabled, so use only isolated sandbox data. For a deployment, persist SQLite on a volume, use one replica, set environment variables, protect the operator token, and run behind HTTPS. Do not deploy against real customer data: no full identity/auth system, encryption-at-rest, retention policy, or durable background queue exists.

## How it works

NDR events are read with pagination. The agent asks for a complete action, then explicit YES before sending a TMS mutation. Each pending mutation has a unique idempotency key written to SQLite before the call; retry attempts reuse it, including after a lost HTTP response. Per-key requests are spaced at least 2.1 seconds, 429 and 5xx responses back off, and requests have timeouts. Outcomes and messages appear on the per-shipment timeline. STOP immediately blocks future messages and attempts a TMS opt-out. The background worker writes at most one reminder to the in-app timeline after an hour without activity, then assigns the conversation to an operator after a further hour. Human takeover prevents automatic interpretation, but STOP still takes priority.

The console's rescue percentage is **confirmed non-RTO actions / conversations contacted**, not observed deliveries or real RTO reduction; the latter require delivery status and a baseline. Resolve time is from conversation creation to its last recorded event. The console fetches at most 500 records. A reminder is visible in this in-app chat, not sent via WhatsApp. Address parsing and the language/slot classifier are intentionally basic; brand configuration, incoming automatic polling/webhooks, and outbound WhatsApp are not implemented. Some sandbox response shapes and idempotency behavior need live verification. A failed opt-out or exhausted write needs a manual retry using the same idempotency key; no automatic retry worker is implemented. The console can query a paginated NDR feed for an operator, but does not poll automatically. Never promise refunds or discounts.

## 50-minute execution plan

| Minutes | Work | Evidence |
|---|---|---|
| 0–5 | Read TMS contract, define outcomes and safety | Discovery note |
| 5–18 | NDR lookup, resilient TMS client, idempotent writes | Automated tests with flaky mock |
| 18–30 | Conversation, confirmation, opt-out and timeline | Exercise customer flows |
| 30–38 | Ops console, takeover, metrics | Demonstrate in browser |
| 38–45 | Test real sandbox, deploy, configure test hooks | Public HTTPS link |
| 45–50 | Public repository, rehearse walkthrough | Repo and demo link |

## Walkthrough notes

1. A customer provides a date and slot. The agent validates the window, asks for confirmation, then records a pending action with an idempotency key. Retries reuse the key; a lost response must not create a second booking.
2. If ops reports a wrong reschedule, acknowledge it, pause automation, inspect conversation/timeline and TMS, contact the customer, and correct through an authorized TMS workflow. Investigate date parsing and add a regression test. Do not claim an update succeeded until confirmed.
3. In week one compare RTO rate and eventual re-attempt success against a control, broken down by language and reason; monitor opt-outs, wrong updates, delivery conversion and time to resolve. Confirm definitions with the client.

## Offline sample check

`node scripts/eval.mjs /path/to/sample_conversations.jsonl` scores only intent and exact structured extraction, using a fixed Tuesday so relative dates do not land on Sunday. It excludes no-reply, redirect and no-promise cases; it does not exercise the UI, real TMS, serviceability, persistence, or actual customer contact. This same sample pack informed implementation, so its result is not an independent generalization score. Do not commit customer data or the pilot dataset to a public repository.
