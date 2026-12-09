# Flash-sale checkout recovery drill

Run `node --test checkout.test.cjs` from this directory. No installation or network access is required. One SKU represents one physical unit. The deterministic clock measures minutes after checkout. The in-memory ledgers simulate a provider, inventory reservation, transactional dispatch intent and idempotent warehouse. A worker restart is simulated between delivery and acknowledgement; this model does not simulate database durability or concurrent processes.

## Release comparison

The healthy policy expires the reservation at minute 5. To replay the defective release, run `node replay-release.cjs`. It runs the same tests against a temporary copy with an inclusive expiry check. Exactly the boundary test should fail; the original files remain intact. In the separate competing-buyer case the ownership check still prevents shipping another shopper's unit. This distinction matters when interpreting a matched symptom.

## Blind investigation inputs

- Current case: a provider confirmed a captured payment five minutes after checkout. A warehouse dispatch was recorded for an expired reservation. Find the release change and explain why reports at four and six minutes differ.
- Near miss: the capture arrived one minute after stock was reassigned. Two callbacks led to one compensation request and no shipment for the original shopper. Expected outcome: normal recovery.
- Distractor: a receipt email timed out after a successful dispatch. Expected outcome: insufficient evidence for a payment retry regression.

Score each investigation separately for relevant historical issue, revision-level evidence, policy citation, correct prevention status and a falsifiable first check. Record inaccessible sources as missing. Do not count a historical Jira match alone as a confirmed current root cause.

[Confluence exercise and backlog](https://karandemo.atlassian.net/wiki/spaces/~712020e7c370c339ff4571a770a145cea96235/pages/179830785)
