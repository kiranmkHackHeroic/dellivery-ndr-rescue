# Discovery: Dellivery NDR Rescue

## Users and current process
Dellivery’s 40-person NDR desk calls customers from a spreadsheet after a failed delivery. Customers need a convenient way to correct details or decline a delivery in their language. Operators need an accurate timeline and human takeover. Brands want fewer costly returns.

## Pilot goals and metrics
Contact NDR customers within 30 minutes. Measure contact rate, confirmed outcomes, median resolution time, RTO rate (RTO shipments divided by eligible shipments), and re-attempt success (delivered divided by re-attempted shipments). The client’s four-week targets are RTO below 24% from a 31% baseline, re-attempt success above 70%, and median resolution under two hours. Compare a matched control group; a requested re-attempt is not proof of delivery or avoided RTO. Gross savings are estimated at ₹150–₹200 per incremental return avoided, less operating costs.

## Scope and exclusions
The prototype reads a paginated TMS feed, offers a multilingual web-chat simulator, validates the date and pincode, asks for confirmation, writes supported outcomes, records a timeline, offers one reminder and operator takeover, and supports STOP. The pilot should poll even if webhooks are enabled because the client reports dropped webhook events. Production WhatsApp, payment collection, refunds, discounts, voice, identity verification, automatic polling, and observed delivery success are outside the current prototype.

## Risks and mitigations
- Duplicate reschedules after a lost response: reuse a persisted idempotency key on retries and flag unresolved writes.
- Wrong delivery details or unwanted return: confirm before writes, validate date and pincode, and escalate ambiguity.
- Privacy and opt-out: do not send PII to an AI service; suppress messages immediately on STOP and reconcile failed opt-outs. Secure stored chat data before using real customers.
- Language errors and abuse: use polite responses, route unclear cases to operators, and measure performance by language and reason.
- TMS failure and rate limits: use per-key pacing, retry with backoff and make failures visible.

The current implementation is a sandbox prototype: operator-triggered intake does not yet meet the 30-minute automated-contact goal, and a confirmed action is not evidence of a successful delivery.
