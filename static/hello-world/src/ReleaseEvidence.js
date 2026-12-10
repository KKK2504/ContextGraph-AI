import React, { useState } from 'react';
import { requestTeamworkGraph, router, view } from '@forge/bridge';

const query = `query contextGraph_releaseEvidence($id: ID!) {
  prs: jiraWorkItemLinkedExternalPullRequests(id: $id, first: 10) {
    edges { node { ... on ExternalPullRequest { id title status url } } }
    pageInfo { hasNextPage }
  }
  deployments: jiraWorkItemLinkedExternalDeployments(id: $id, first: 10) {
    edges { node { ... on ExternalDeployment { id displayName state createdAt url environment { displayName type } } } }
    pageInfo { hasNextPage }
  }
}`;

function Records({ title, connection }) {
  const records = (connection?.edges || []).map(edge => edge?.node).filter(node => node?.id);
  return <section>
    <h4>{title}</h4>
    {!connection && <p>This part of the graph could not be read.</p>}
    {connection && !records.length && <p>No linked records visible to your account.</p>}
    <ul>{records.map(item => <li key={item.id}>
      <strong>{item.title || item.displayName || title}</strong>
      <p>{[item.status || item.state, item.environment?.displayName, item.environment?.type, item.createdAt].filter(Boolean).join(' · ')}</p>
      {/^https:\/\//i.test(item.url || '') && <button onClick={() => router.open(item.url)}>Open record</button>}
    </li>)}</ul>
    {connection?.pageInfo?.hasNextPage && <p>Showing the first ten linked records.</p>}
  </section>;
}

export default function ReleaseEvidence({ issueKey }) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  async function check() {
    setBusy(true);
    setError('');
    setReport(null);
    try {
      const context = await view.getContext();
      const issue = context.extension?.issue;
      if (!context.cloudId || !issue?.id || issue.key !== issueKey) throw Error();
      const id = 'ari:cloud:jira:' + context.cloudId + ':issue/' + issue.id;
      const { data, errors } = await requestTeamworkGraph(query, { id });
      if (!data?.prs && !data?.deployments) throw Error();
      setReport(data);
      if (errors?.length) setError('Teamwork Graph returned partial evidence.');
    } catch {
      setError('Could not read Teamwork Graph. Check the app’s graph permissions and try again.');
    } finally {
      setBusy(false);
    }
  }
  return <section aria-label="Release evidence">
    <h3>Release evidence</h3>
    <button type="button" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check linked releases'}</button>
    <div aria-live="polite">
      {error && <p>{error}</p>}
      {report && <>
        <p>Teamwork Graph links for {issueKey}. Compare the deployed revision and environment with the incident before attributing a cause.</p>
        <Records title="Linked pull requests" connection={report.prs} />
        <Records title="Linked deployments" connection={report.deployments} />
      </>}
    </div>
  </section>;
}
