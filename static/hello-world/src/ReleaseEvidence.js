import React, { useState } from 'react';
import { requestTeamworkGraph, router, view } from '@forge/bridge';

import { productionVerdict } from './productionVerdict';

const query = `query contextGraph_releaseEvidence($id: ID!) {
  prs: jiraWorkItemLinkedExternalPullRequests(id: $id, first: 10) {
    edges { node { ... on ExternalPullRequest { id title description status url } } }
    pageInfo { hasNextPage }
  }
  deployments: jiraWorkItemLinkedExternalDeployments(id: $id, first: 10) {
    edges { node { ... on ExternalDeployment { id displayName description state createdAt url environment { displayName type } } } }
    pageInfo { hasNextPage }
  }
}`;

function Timing({ result }) {
  if (typeof result === 'string') return <p>{result}</p>;
  return <ul>{result.map(({ pr, deployment, verdict, revision, completed }) =>
    <li key={deployment.id}><strong>{verdict}</strong>
      <p>{pr.title} · {deployment.displayName} · {completed} · {revision}</p>
      {/^https:\/\//i.test(pr.url) && <button onClick={() => router.open(pr.url)}>Open fix PR</button>}
      {/^https:\/\//i.test(deployment.url) && <button onClick={() => router.open(deployment.url)}>Open deployment</button>}
    </li>)}</ul>;
}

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
  const [incident, setIncident] = useState('');
  const timing = report => productionVerdict(report, incident ? incident + 'Z' : '');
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
        <h4>Did the fix reach production?</h4>
        <label>Incident time (UTC, from the failure log) <input type="datetime-local" step="1" value={incident} onChange={e => setIncident(e.target.value)} /></label>
        <Timing result={timing(report)} />
        <Records title="Linked pull requests" connection={report.prs} />
        <Records title="Linked deployments" connection={report.deployments} />
      </>}
    </div>
  </section>;
}
