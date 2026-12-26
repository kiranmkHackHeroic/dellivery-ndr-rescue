# Submission checklist

## Before sharing the live link

1. Push this exact working copy to the required public GitHub repository.
2. Deploy the pushed commit to Render (or another public HTTPS host).
3. Set `OPS_TOKEN` to a long random secret and `ENABLE_EVAL=true` in the host's environment. Do not put either secret in Git or screenshots.
4. Open the live URL in a private browser window. Confirm the console loads and the demo is visibly labeled synthetic.
5. Start a synthetic Hinglish unreachable scenario. Give a valid date within the next three days, `morning`, then `yes`. Confirm the timeline says `SIMULATED TMS`.
6. Check the required evaluation routes on the live host with the TMS sandbox key. Confirm a test NDR starts, messages return, and a confirmed action appears in TMS. Do not infer a successful live write from a local test.
7. Test an invalid/unknown pincode response, STOP, refusal, takeover, and the timeline. Keep a screenshot or short screen recording for your own walkthrough.
8. Submit the live HTTPS URL and public repository URL. Include the walkthrough outline and describe the known sandbox tenant-creation HTTP 500 accurately if it persists.

## 20-minute walkthrough

Use [walkthrough.md](walkthrough.md). The central demo is a customer who wants a new delivery attempt. Show the confirmation before write, the idempotency key reuse after a simulated lost response, and the ops timeline. For the wrong-reschedule role-play, pause automation, inspect the current TMS result, and explain the human correction path.

## Claims to keep accurate

- The local demo is synthetic and never writes to the real TMS.
- The classifier is deterministic and template-based; there is no LLM.
- A confirmed re-attempt request is not a delivered shipment or proven RTO reduction.
- Report test results as local tests, not live integration proof.
- Only claim rubric evidence that you can reproduce on the live deployment.
