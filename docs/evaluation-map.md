# Evaluation checklist and evidence

This map follows the challenge rubric. A feature only earns credit if the evaluator can use it on the live link. These are implementation facts, not promised scores.

| Area | Points | Evidence in this project | What must be verified before claiming full credit |
|---|---:|---|---|
| Discovery and scoping | 10 | [Discovery note](discovery.md) defines users, current workflow, RTO and re-attempt success, pilot targets, scope, out-of-scope items, and risks. | Keep the note at two pages or less and explain that the targets need a control/baseline. |
| TMS integration | 15 | [TMS client](../tms.js) has per-key request spacing, timeout, retry/backoff, Retry-After, NDR pagination, and mandatory idempotency keys for writes. Unit tests cover 429 and a lost write response using the same key. | Use the real sandbox key on the live app. Verify the API's page shape, pincode response shape, and each write endpoint. Tenant creation originally returned HTTP 500; on 26 Dec 2026 the live app successfully created a test tenant, retrieved open NDRs, and received confirmation of a re-attempt write. On 26–27 Dec 2026, real RTO, prepaid, and address writes were also acknowledged by the sandbox. A separate shipment GET is now available for independent verification. |
| Conversation agent | 20 | [Agent](../agent.js) handles reason-specific opening messages, English/Hindi/Hinglish/Tamil templates, date/slot and address/pincode extraction, prepaid, refusal, confirmation, STOP, abuse, and a single reminder. | Role-play all four languages and edge cases. Rules are intentionally limited; ambiguous text should be taken over by ops. |
| Write-back and timeline | 15 | Conversation state stores a pending action and idempotency key before confirmation/write; timeline records customer, agent, operator, system, and TMS events. Failed writes become needs_review and can be retried. | Verify each real TMS mutation and confirm the customer sees success only after TMS responds. |
| Ops console | 15 | [Console](../public/index.html) has shipment list, search/status filters, conversation timeline, human takeover, separate customer chat, polling controls, separate demo/live metrics and cost estimates. | Connect to the live service and demonstrate a real sandbox conversation or the clearly labeled synthetic demo. Metrics are pilot proxies, not measured RTO reduction. |
| Safety | 10 | STOP suppresses future messages and attempts a TMS opt-out; abusive messages close politely; no refund or discount promises. There is no LLM, so customer text is not included in model prompts. Server stdout does not print message bodies or API keys. | Explain that chat text is stored in SQLite for the operator timeline and must be protected/retained appropriately. Verify STOP on the live TMS. |
| Engineering | 15 | Dockerfile, README, discovery note, offline evaluator, and automated tests. The current local suite has 24 passing tests and all 300 supplied cases pass the defined offline route checks. A public repo and HTTPS Render URL exist, but this working copy has no configured Git remote. | Push the latest files and confirm Render deploys the matching commit. The earlier connector returned HTTP 403, but browser-based publication succeeded. Confirm the current Render deployment matches the latest GitHub commit. |
| **Base total** | **100** |  |  |

## Good-to-have items

- **G1, evaluation harness:** scripts/eval.mjs scores classifier intent and exact structured extraction from JSONL. The actual pack was found locally and replayed. `scripts/eval-routes.mjs` exercises actual request handlers with a fake provider: 300/300 defined checks passed. Results are in `eval-results.json`; this is in-sample and offline.
- **G2, brand config:** Implemented via `BRAND_POLICIES_JSON`: tone, allowed actions and supported languages. Disallowed actions are handed off.

## Bonus features (up to +30)

- **Pincode serviceability:** The agent calls the TMS pincode endpoint before an address write and now fails closed on an unknown response. Live sandbox tests rejected 560001 and accepted 560019; a confirmed address write succeeded.
- **Hindi and Tamil scripts:** Hindi and Tamil message templates and intent patterns are present.
- **Outbound voice:** Allowlisted Twilio pilot, keypad confirmation, signed callbacks and no-duplicate reservation implemented; mocked provider tests pass. On 27 Dec 2026, a console-assisted call to the allowlisted test destination rang, as confirmed by the tester. Application-initiated call and completed status callback were subsequently verified; keypad-driven TMS mutation still requires live confirmation.

Only claim the bonus features you can demonstrate on the live link. Never present the synthetic demo as a real TMS write.

## 27 December final live verification

- A separate chat-driven sandbox re-attempt was confirmed; the independent TMS GET returned status REATTEMPT_SCHEDULED and event types DELIVERY_FAILED, REATTEMPT_SCHEDULED.
- The application-originated allowlisted Twilio call was accepted, then a signed completed status callback appeared in the timeline. The tester heard the call but did not complete both keypad prompts. The case was assigned to operations; independent TMS GET still returned NDR. Full keypad-to-TMS verification remains pending.
- A public, temporary reviewer session permits only synthetic dashboard interaction. It is separate from operator access to real sandbox events.
