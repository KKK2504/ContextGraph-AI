# ContextGraph AI privacy notice

Effective December 21, 2026

This notice covers the ContextGraph AI Forge app distributed for installation on Jira Cloud by Karan K K.

## What happens during an investigation

When you investigate an issue, the app reads Jira issue details, comments, issue links, and related work items to find similar incidents and show documented fixes. These records may include names, account identifiers, and personal information that someone included in a ticket. The app processes the results to display evidence in Jira. When you use the Rovo agent, the investigation results are available to Atlassian Rovo to generate its response.

The app can search connected Confluence pages. When Bitbucket evidence is enabled, it sends search terms derived from the incident to Bitbucket Cloud and can retrieve repository metadata and source snippets. It compares Jira and Bitbucket account identifiers to check the identity used for that lookup. Use synthetic issues for hackathon testing and keep secrets and sensitive personal details out of demo tickets.

## Storage and platform services

The distributed investigation code processes retrieved records during the request and displays results in the interface. It does not maintain a separate database of investigated issues. When configured, the integration uses a Bitbucket email and credential stored in Forge environment settings. Jira, Confluence, Bitbucket, Rovo and Forge may retain source records, conversations or operational logs under their own settings and policies. The separate experimental project-knowledge service is outside this Forge installation.

## Questions and requests

For questions about this app or its handling of personal information, contact Karan K K through the customer support contact on the Forge installation page. For access to, correction of, or deletion of a source ticket, page or repository record, contact the administrator of the site that holds it. A site administrator can uninstall the app to stop future investigations on that installation.
