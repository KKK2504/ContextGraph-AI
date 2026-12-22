# ContextGraph AI
[Install ContextGraph AI on your Jira site](https://developer.atlassian.com/console/install/eb4f0ad5-2934-4134-8b60-6def4953e538?signature=AYABeCs5JUrjcBe22n7RfkhD1O8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBcI1oNJdrvRIPmEky71%2F8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJm2HdOhk%2Flo6hVdFAIBEIA7tC3gxtOK3MIfdjS9BlRTw%2BfGDLFKf5NmTTZOW4aIxhE5UN%2FghFD05ZkVssIdgc65oQtFW0jkX32NQZ4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE6L4vNoS88e62ve8u2Zy6mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2B2MCZEwoRFpqFzNqAgEQgDu90H0OwAWkqYfJGIqUZfFrII8YMnHyEUPCUp4kUDgJlnj%2BRUmCDAbRSdmMT921Ud5ZqikwIrID1i6hlQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAbpdFj6HRvkjtS859SF%2FYPIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzCumwWmtNrSHo6My4CARCAO0XEQY%2Bcm5PDq4vLAExf%2BuNbgflDFWhlWq5wmTELPoFV73ZDvX3iOSKIciplG9ivieovtVEzOHWBTGQnAgAAAAAMAAAQAAAAAAAAAAAAAAAAALL5%2Bvx8updx8Ze%2FDiD%2FqXn%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLTKWgMqK784mzAeNXkm0wnq9BUEKVRfcvGXdxN8KkA2efuL1f2rmd%2BUGmO0jXLrm3ebSg3OGPsO4XV45eHTZtx%2B2k%3D&product=jira&product=confluence)
ContextGraph AI helps a developer investigate a bug from inside a Jira ticket. Open the ticket, click **Investigate repeat bug**, and the panel looks for a similar incident, its documented fix, related prevention work, and source code worth checking.

Imagine a customer pays just as their stock reservation expires. The warehouse still ships the order. Is the problem in payment retries, inventory, or dispatch? The panel brings the ticket history and candidate code into one place so an engineer can test the explanation.

## Try it in Jira

1. Open **CGAI-7** in the demo project. Select **View app actions → ContextGraph AI** if the panel is hidden.
2. Click **Investigate repeat bug**. Read the suggested first check and open the previous incident. Check whether its symptoms and timing match.
3. Expand **Bitbucket and Confluence evidence**. Check the file, snippet, branch and revision. A plausible snippet only becomes evidence for this release once you confirm which revision ran.
4. On the evidence-graph feature build, expand an **Evidence graph** connection or ask **How can I verify it?** under **Ask about this investigation**. The conversation uses the results already loaded for this ticket.

## Features and technology

| Feature | How it works | Why it helps |
|---|---|---|
| Jira issue panel | React Custom UI uses Forge Bridge to call a JavaScript resolver. The panel shows the selected issue, status, assignee and labels. | Start from the ticket you are already investigating. |
| Previous incident search | Jira Query Language (JQL) retrieves completed tickets in the same project. JavaScript ranks them by BM25 word matching and overlap between predefined concepts, then combines their rank positions. | Finds candidates without requiring someone to manually link the same bug twice. |
| Historical cause and fix | The resolver reads the selected historical ticket and recent comments, looking for explicit cause and resolution statements. | See what the team previously documented and where the suggestion came from. |
| Prevention tracking | Jira issue links provide related tasks and current statuses. A second search suggests possible unlinked prevention work. | Find out whether someone finished the regression test or follow-up. |
| Code evidence | The Bitbucket Cloud API searches for identifiers and symptom terms. When indexed search yields no hits, the app inspects a limited set of recent branch tips and source files. It can also show a matching commit diff. | Jump to a candidate implementation and inspect the exact revision. Partial results mean the search did not cover everything. |
| Runbook lookup | Forge calls Confluence search using Confluence Query Language (CQL) and the viewer’s access. | Find relevant operating notes alongside the code. |
| Evidence graph and Q&A | React renders expandable relationships from the investigation response. Recorded Jira links and inferred search matches have distinct labels. Rules select cited evidence for questions about incidents, files, documents, verification and tasks. | A teammate can ask why an item appeared, open its source, or see that the evidence is missing. |

The current graph is an expandable list of connections built in memory. Search uses a small domain vocabulary, and Q&A uses rules. Running this version requires no Rovo agent, LLM key, embedding service, vector database or graph database. It can display a past fix and a candidate code change. An engineer still reproduces the bug, writes the patch and verifies it.

## System design

```mermaid
flowchart TD
    A["Jira issue panel in React"] -->|"Forge Bridge"| B["Investigation resolver"]
    B --> C["Jira history and linked tasks"]
    B --> D["Bitbucket source and changes"]
    B --> E["Confluence pages"]
    C --> F["Investigation result"]
    D --> F
    E --> F
    F --> G["Panel, evidence graph and Q&A"]
```

The resolver runs on the Forge Node.js 24 runtime. It takes the issue key from Jira’s panel context. After reading the ticket, it searches Jira history and external evidence in parallel. It ranks Jira candidates, reads the best match, and returns one report to the panel. A Bitbucket or Confluence failure can appear alongside a successful Jira result. Follow-up questions reuse that report. Running a new investigation refreshes the evidence.

### Where the code lives

| Path in the GitHub app repository | Responsibility |
|---|---|
| `manifest.yml` | Jira panel registration, runtime, permissions, external host and built UI path |
| `src/index.js` | Forge entry points for loading the issue and running an investigation |
| `src/investigation.js` | Jira REST calls and conversion of formatted descriptions and comments into text |
| `src/hybrid.js` | Query terms, concept vocabulary and ranking |
| `src/recurrence.js` | Coordinates retrieval, historical cause/fix extraction and prevention work |
| `src/codeEvidence.js` | Bitbucket source, commit evidence, Confluence search and diagnostics |
| `static/hello-world/src/App.js` | React issue panel, investigation controls and result views |
| `static/hello-world/src/investigationEvidence.js` | Relationships and rules for answering follow-up questions |
| `static/hello-world/src/investigation.css` | Panel styling |

**Two repositories serve different purposes.** GitHub contains the Forge app you deploy. Bitbucket contains the example checkout service the app investigates. The flash-sale drill is on Bitbucket branch `feature/flash-sale-recovery-drill`. The earlier payment-retry regression is on `demo/checkout-regression`. [GitHub app](https://github.com/KKK2504/ContextGraph-AI) · [Bitbucket demo](https://bitbucket.org/one-atlas-qgjn/contextgraph-checkout-demo/branches/)

## Set up a development checkout

You need Git, Node.js and npm, the Forge CLI, a Jira development site, and contributor access to the team’s registered Forge app. The manifest already contains its app ID. Ask the app owner for access when deploying the shared app. Use an account that can read the relevant Jira issues, Confluence pages and Bitbucket repository.

Run in PowerShell for a new clone:

```powershell
git clone https://github.com/KKK2504/ContextGraph-AI.git
Set-Location .\ContextGraph-AI
git fetch origin
git switch --track origin/feature/investigation-evidence-graph
node --version
npm --version
npm install -g @forge/cli
forge login
```

For an existing clone, check `git status -sb` first. If it contains unfinished work, create a separate worktree from inside that clone with `git worktree add --detach ..\ContextGraphAI-demo origin/feature/investigation-evidence-graph`, then enter the new folder. A detached checkout is useful for testing a specific revision. Use a named feature branch for new commits.

### Connect Bitbucket

The resolver reads `BITBUCKET_EMAIL` and `BITBUCKET_API_TOKEN` from the Forge environment. A development environment that already has working values can reuse them. For first setup, use a Bitbucket API token with read access for the identity, workspace, repository and code-search requests. The implementation checks that the token owner matches the Jira viewer. A teammate using a different Jira account may see an identity mismatch with shared credentials.

Run the following commands individually and enter values at the CLI prompts. Keep the token out of Git, screenshots and chat.

```powershell
forge variables set --environment development BITBUCKET_EMAIL
forge variables set --encrypt --environment development BITBUCKET_API_TOKEN
```

The manifest requests Jira read access and Confluence search access. Confluence results also depend on the viewer’s product and space access. [Forge setup](https://developer.atlassian.com/platform/forge/set-up-forge/)

## Build and deploy to development

Run the whole block from the **GitHub app root**, where `manifest.yml` lives. The root packages run the backend. The separate UI packages build the static files that Jira displays.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    git status -sb
    git log -1 --oneline

    npm ci --include=dev
    if ($LASTEXITCODE -ne 0) { throw 'Root dependency install failed.' }

    npm --prefix .\static\hello-world ci --legacy-peer-deps --include=dev
    if ($LASTEXITCODE -ne 0) { throw 'UI dependency install failed.' }

    npm --prefix .\static\hello-world run build
    if ($LASTEXITCODE -ne 0) { throw 'UI build failed.' }
    if (-not (Test-Path '.\static\hello-world\build\index.html')) {
        throw 'Missing built UI. Check the React build output.'
    }

    forge lint
    if ($LASTEXITCODE -ne 0) { throw 'Forge lint failed.' }
    forge deploy --environment development
    if ($LASTEXITCODE -ne 0) { throw 'Development deployment failed.' }
}
```

**Known lockfile issue.** If root `npm ci` reports that the locked Forge dependency versions disagree with `package.json`, run `npm install --package-lock-only --include=dev`, review `git diff -- package-lock.json`, then rerun the block. Include the verified lockfile repair in a reviewed commit so teammates can reproduce the build.

For a first installation, run `forge install --environment development` and select the intended site and Jira. Use `forge install list` to check existing installations. For an existing installation with changed scopes, use `forge install --upgrade --environment development` and review the requested permissions. For an ordinary code update, redeploy and refresh the Jira ticket. Check with teammates before replacing a shared demo deployment.

## Demo and acceptance checks

These are expected results to test. Earlier builds sometimes returned the payment-retry incident for unrelated tickets. A passing deployment or a shared keyword alone does not establish a correct diagnosis.

| Ticket | What happened | What a useful investigation should surface |
|---|---|---|
| CGAI-6 | Checkout stopped after one payment attempt. | Compare CGAI-4, check CGAI-5, and find the change from three attempts to one in `service.cjs`. |
| CGAI-7 | A capture at minute five dispatched an order just as its reservation expired. | Compare CGAI-13 and its boundary rule. Inspect `flash-sale/src/inventory.cjs`. Using `>` admits equality. Using `>=` expires the hold at the deadline. CGAI-15 covers prevention. |
| CGAI-16 | A worker restarted after the carrier accepted a shipment and produced another tracking number. | Compare CGAI-14. Inspect `warehouse.cjs` for a delivery-specific carrier key. Replaying with a stable order ID should yield one shipment. |
| CGAI-17 | Payment and shipment succeeded, but the receipt arrived late. | Inspect `receipts.cjs`. The queue clock uses seconds. Multiplying a retry delay by 1,000 schedules it far too late. |

The flash-sale stories cover refresh without a second authorization (CGAI-9), expiry and compensation (CGAI-10), dispatch replay (CGAI-11), and the support timeline (CGAI-12). To run the fixtures in a separate Bitbucket clone:

```powershell
git clone --branch feature/flash-sale-recovery-drill https://bitbucket.org/one-atlas-qgjn/contextgraph-checkout-demo.git
Set-Location .\contextgraph-checkout-demo
node --test flash-sale/test/recovery.test.cjs
```

The seeded release is designed to produce five passing and three failing tests. Each intended failure represents a separate defect. For the graph UI smoke test, investigate CGAI-7, expand a candidate, inspect its source, and ask about verification. Also try a ticket key absent from the report and check that the panel explains the missing evidence.

## How the team should use branches

1. **Root `develop`** holds integrated work. At the start of a development cycle, create `develop-YYYY-MM-DD` from the team's agreed integration tip. If an earlier dated branch still has pending work, agree which changes carry forward before cutting the branch.
2. **Dated development branch** brings together the features planned for that cycle. For the December 10 cycle use `develop-2026-12-10`. It contains the redesigned investigation panel and the incident-retrieval changes.
3. **Feature branch** holds one change. Cut it from the latest agreed dated branch. For work specifically extending this unmerged graph feature, use `feature/investigation-evidence-graph` as the base and target it for review.
4. **Integration and promotion.** Open a pull request from feature to dated development. Build, lint and review the combined revision. Deploy that revision to Forge development and record the commit and Jira smoke-test results. After the team accepts the combined build, open a PR from dated development to root `develop`.

Example for a new independent feature, from a clean checkout:

```powershell
git fetch origin
git switch -c feature/improve-source-citations origin/develop-2026-12-10
# Edit the feature, then inspect and stage only your changes.
git status -sb
git add -p
git commit -m "Improve source citations in investigation results"
git push -u origin feature/improve-source-citations
```

Open the PR with **base** `develop-2026-12-10` and **compare** `feature/improve-source-citations`. Include the affected ticket, expected result and checks performed. Git branches and Forge environments are separate. Deploying publishes the files in the current checkout. It does not merge branches. A previous deployment from a retrieval-only branch brought back the older UI, so check the commit before building.

## Common problems

| Symptom | First check |
|---|---|
| UI reverted or graph missing | Check `git log -1 --oneline`, verify the graph feature is in the revision, rebuild the React UI, then deploy that checkout. |
| Forge reports a missing static resource | Build `static/hello-world` and verify `build/index.html` inside it. |
| No Bitbucket code returned | Read the search terms and partial-results message. Check repository access, token identity, branch and revision. The fallback scans a bounded sample. |
| Git clone returns an IP allowlist 403 | Ask the Bitbucket workspace admin to verify access for your network. The GitHub app checkout and Bitbucket sample clone are separate. |
| Confluence search returns 403 | Check viewer access, site installation, granted scopes and access to the relevant space. |
| Wrong historical incident wins | Compare the shared terms, read the original ticket, and check whether the expected historical incident is completed and belongs to the same project. Record the wrong result as a retrieval failure. |
| VS Code shows a different branch than the terminal | Run `git worktree list` and `git status -sb`. Each worktree has its own checkout. |

**Feature status.** This guide describes the evidence-graph feature branch. The graph and rules-based Q&A have had logic checks. A successful React build and live Jira smoke test for that feature still need to be recorded.
