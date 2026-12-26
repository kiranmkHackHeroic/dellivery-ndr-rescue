# 20-minute code walkthrough

## 0–3 minutes: problem and scope

“Cash-on-delivery NDRs are expensive when a reachable customer is not contacted or cannot correct a delivery problem. This prototype gives the customer a short in-app conversation, requires confirmation before a TMS mutation, and gives operations a timeline and takeover control.”

Show the discovery note. Explain that the current interface is a WhatsApp-style web simulator. It polls the sandbox when a tenant key is configured. The separate customer chat is available via a capability link, but the app does not send real WhatsApp messages.

## 3–7 minutes: TMS reliability

Open tms.js. Explain the request flow in this order:

1. Hash the API key for the local rate-limit bucket; the raw key is not stored in that map.
2. Reserve a request slot at roughly 2.1 seconds per key, below 30 requests per minute.
3. Apply a 10-second timeout.
4. Retry network failures, 408, 425, 429, and 5xx responses with backoff and Retry-After.
5. Require and resend the same idempotency key for every write retry.

Show test/integration.test.js: the first write response is lost, the client retries the request with the same key, and the fake TMS records one logical operation. Be clear that the test proves our client behavior, not the sandbox provider's actual implementation.

## 7–12 minutes: customer role-play

Start the Hinglish synthetic scenario. Respond with an allowed date, morning, and yes.

Explain that agent.js classifies text into a structured action. The server stores that action and its idempotency key, asks the customer to confirm, then calls the TMS. The synthetic path uses the same conversation flow but labels the result SIMULATED TMS and does not call the provider. Show Tamil refusal or English address as a second scenario if time allows.

## 12–16 minutes: operations and safety

Show the shipment filters, timeline, metrics, and human takeover. Explain STOP handling and polite closure for abusive messages. The code uses templates rather than an LLM; it does not send customer text to model prompts and does not print message bodies to stdout. Explain that the timeline stores customer text in SQLite.

## 16–18 minutes: wrong-reschedule role-play

“Pause automation with takeover, inspect the event timeline and the TMS result, and contact the customer. I would not send a correction until an operator verifies the current TMS state. Then I’d correct it through the authorized TMS workflow and add a regression test for the date or intent that caused the error.”

## 18–20 minutes: what to measure

For week one, measure RTO rate and eventual re-attempt success against a matched control or baseline, split by brand, failure reason, and language. Also watch contact rate, opt-outs, incorrect writes, actual delivery conversion, and median/p90 time to resolve. Current “rescue %” is a confirmed-action proxy; it is not proof of successful delivery or prevented RTO.

## Expected questions

**Why no LLM?** A deterministic, testable flow avoids sending customer PII to a model and makes write decisions easier to inspect. The trade-off is weaker handling of slang, spelling variation, and ambiguous requests, which should go to an operator. The supplied 300 cases passed the defined offline route checks, but this is not hidden-test or real TMS proof.

**How do you handle a lost response?** The pending mutation and idempotency key are stored before the write. The client retries with that key. If retries are exhausted, the conversation moves to needs_review; an operator retry reuses the key.

**What is not production-ready?** The sandbox tenant endpoint previously returned 500, though a live tenant creation, feed retrieval and re-attempt write succeeded on 26 Dec 2026; persistent storage is required; no WhatsApp transport, external durable queue, production identity system, or retention policy exists. Brand policy is configurable and polling opens local chats.
