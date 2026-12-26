# Discovery: NDR Rescue

## Users and current workflow
A D2C brand loses money when a cash-on-delivery shipment is returned. A Dellivery operations agent receives a non-delivery report (NDR), calls the customer, establishes whether the shipment is wanted, corrects delivery details or schedules another attempt, and records the result in the transport management system (TMS). Customers need a low-friction conversation in their language; operators need visibility and a way to take over.

## Pilot goal and measurement
Reduce avoidable RTO while preserving customer choice. Track RTO rate = RTO shipments / eligible NDR shipments, and re-attempt success = subsequently delivered / re-attempted shipments. Compare a matched control group or historical baseline, stratified by failure reason and brand. Track contact rate, confirmed outcomes, delivery conversion, opt-outs, incorrect updates, and median/p90 time to resolution. A confirmed re-attempt request is **not** proof of a successful delivery or avoided RTO. At ₹150–₹200 per avoided RTO, estimate gross savings from measured incremental avoided returns, minus operating and model costs.

## Scope
Sandbox NDR lookup and retrieval, customer chat simulator, English/Hindi/Hinglish/Tamil templates and simple intent matching, confirmation before change, TMS writes, one reminder, opt-out, operator takeover, and timeline. Only dates up to three days ahead (IST), excluding Sunday, are accepted. Pincode serviceability is checked before address write. Outcomes: re-attempt, address, payment-mode request, or RTO.

## Out of scope
Production WhatsApp integration, payment collection, refunds/discounts, voice calling, customer identity verification, fully autonomous policy decisions, actual delivery-success tracking, automated external customer notifications, and broad language understanding. Escalate uncertain or failed requests. Validate TMS behaviors and message policies with client before a pilot.

## Risks and mitigations
* A retry after a lost response may duplicate a write: persist an idempotency key before the write, reuse it on every retry; escalate exhausted writes rather than blindly creating a new key.
* Wrong date, address or unwanted RTO: require explicit confirmation; enforce TMS constraints and check pincode. Operators inspect a timeline.
* STOP and abuse: suppress subsequent automated messages immediately. If TMS opt-out fails, manual reconciliation is required.
* PII: no model prompts or application request logging; access to console requires an operator token. This prototype stores chat text in SQLite, which requires disk protection, retention controls and authenticated deployment before real customer data.
* Language interpretation is rule-based and incomplete. Route ambiguous cases to an operator; test sample conversations before rollout.
* Rate limits, 500s and unavailable API: per-key request spacing, backoff and Retry-After; delayed or failed actions must be visible to ops.

## Client-specific pilot targets (from pilot pack)
The current desk reaches about 35% of customers. The client aims to contact each NDR within 30 minutes. Four-week targets: reduce pilot-brand RTO from 31% to below 24%, achieve over 70% re-attempt success, and keep median resolution below two hours. Poll even when webhooks are available, because the client says webhook delivery is unreliable. The app can automatically open in-app conversations using polling with a configured tenant key, but external customer notification is not implemented, so the actual 30-minute customer contact target remains unproven.
