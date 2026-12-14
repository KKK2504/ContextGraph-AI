# Project knowledge service

A standalone Node 24 service for Jira Cloud REST v3 or a tracker implementing the same issue, comment, search/jql and creation endpoints. Run one instance per organization and project, with a separate service token and database per deployment. The Forge panel and MCP use separate entry points.

## Start

Provide environment variables through your deployment secret store or a private env file outside the repository. Start with `node --env-file=/path/to/private.env services/knowledge/server.mjs`. No npm dependencies. Mount persistent storage for SQLite. The default listener is 127.0.0.1:8080. For remote callers use a TLS reverse proxy. All endpoints require `Authorization: Bearer <SERVICE_TOKEN>`. Holders can read indexed project data and create issues using the configured tracker account. Restrict callers to users or services authorized for the entire indexed scope, including restricted comments.

| Variable | Purpose |
|---|---|
| ORG_ID, JIRA_PROJECT | Tenant identifier and uppercase Jira project key |
| JIRA_SITE, JIRA_EMAIL, JIRA_TOKEN | HTTPS site URL and authorized service account credentials |
| SERVICE_TOKEN | Strong secret for callers |
| AI_BASE, AI_TOKEN | Approved OpenAI-compatible HTTPS API and credential. Issue and discussion text goes to this endpoint. |
| CHAT_MODEL, EMBED_MODEL | Defaults gpt-4o-mini and text-embedding-3-small. Use a fresh index if changing model. |
| VALIDATION_URL, VALIDATION_TOKEN | Validation endpoint accepting authenticated JSON POST; reply with JSON including pass/fail and details. Honor Idempotency-Key on retries. |
| INDEX_DB | Persistent SQLite filename |
| ACCEPTANCE_FIELD | Optional custom field ID. Criteria written directly in descriptions are also included in AI analysis. |
| EPIC_TYPE, STORY_TYPE | Tracker type names, default Epic and Story |
| TEST_SUBTASK_TYPE, TEST_STEPS_FIELD | Subtask issue type and writable structured custom field ID |
| STEP_ACTION_KEY, STEP_EXPECTED_KEY, STEP_WRAPPER_KEY | Map step property names or wrap the array for compatible tracker plugins |
| HOST, PORT | Optional bind overrides |

## Operations

POST JSON using the following paths. Responses include ok and the project scope. Use reporter account IDs. Configure Jira permissions for project browsing, comments, creating issues and setting reporters, and expose configured fields on creation screens.

| Path | Example body | Result |
|---|---|---|
| /sync | {} | Initial paginated project import; includes per-issue failures |
| /search | {"query":"duplicate shipping label"} | Ranked issue summaries and links |
| /discussion | {"issueKey":"CGAI-16"} | Stored discussion summary; indexes on cache miss |
| /project | {} | Current AI project summary |
| /epics | {"title":"Reliable dispatch","feature":"Recover interrupted shipments","project":"CGAI","reporter":"ACCOUNT_ID"} | Created epic key and link |
| /stories | {"epicKey":"CGAI-8"} | Generated stories under the epic, with created and skipped items |
| /tests | {"parentKey":"CGAI-16","title":"Worker restart","steps":[{"action":"Replay the dispatch","expected":"One tracking number"}]} | Child test subtask, ordered description and structured field |
| /event | {"webhookEvent":"jira:issue_updated","issue":{"key":"CGAI-16"},"changelog":{"items":[{"field":"status"}]}} | Scoped index update and validation outcome when applicable |

## Events and validation

Run /sync before enabling event delivery to establish a baseline. Configure the tracker or a trusted webhook relay to deliver issue-created, issue-updated, comment-created and issue-deleted events to /event. If the tracker cannot attach a bearer header, verify its webhook signature in your relay and attach the service token there. Filter events to the configured project. Issue data for refreshes comes from Jira. Status-only events read the current Jira status. Delete events remove the record. Deliver events reliably, retry failed deliveries and preserve ordering for deletions. A service restart loses requests still in memory; callers should retry them. Create requests for individual epics or tests are not idempotent: if a connection drops after submission, check Jira before resubmitting.

Validation receives org, project, issueKey, description and acceptanceCriteria. Successful HTTP responses can contain a failed validation result; the caller receives that outcome. Transport or provider failures return errors for retry. Project summaries are rebuilt from the scoped index when it changes. This single-worker implementation is suitable for a pilot; large projects must fit the configured model context, and long imports require sufficient request timeouts. Test-step plugins requiring a separate API need an adapter.

## Smoke test on a demo project

1. Import with /sync; check per-issue errors. Search for the symptom of a known ticket.
2. Add a comment. Deliver comment_created and call /discussion twice. The second call reads the index.
3. Edit the description. Confirm the validator receives the change and its result appears in the event response. Replay the event and confirm the document stays unchanged.
4. Change only status. Verify /search shows the new status. Delete a disposable issue and verify it disappears after the delete event.
5. Create a demo epic, generate child stories, and generate again to check overlap. Create one test under a story and inspect both its ordered description and the configured field.
