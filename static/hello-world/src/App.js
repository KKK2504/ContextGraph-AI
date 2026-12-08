
import React, { useEffect, useState } from 'react';
import { events, invoke, router } from '@forge/bridge';

function App() {
  const [issue, setIssue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const loadIssueContext = async () => {
      try {
        setLoading(true);
        setError(null);

        const result = await invoke('getIssueContext');

        if (isMounted) {
          setIssue(result);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || 'Unable to load issue context');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadIssueContext();

    const subscriptionPromise = events.on(
      'JIRA_ISSUE_CHANGED',
      loadIssueContext
    );

    return () => {
      isMounted = false;

      subscriptionPromise.then((subscription) => {
        subscription.unsubscribe();
      });
    };
  }, []);

  if (loading && !issue) {
    return <div>Loading issue context...</div>;
  }

  if (error) {
    return <div>Error: {error}</div>;
  }

  if (!issue) {
    return <div>No issue context available.</div>;
  }

  return (
    <div>
      <h2>ContextGraph AI</h2>

      <p><strong>Issue:</strong> {issue.key}</p>
      <p><strong>Summary:</strong> {issue.summary}</p>
      <p><strong>Status:</strong> {issue.status}</p>
      <p><strong>Assignee:</strong> {issue.assignee}</p>

      <Investigation key={issue.key} issueKey={issue.key} />
      <h3>Labels</h3>
      {issue.labels.length > 0 ? (
        issue.labels.map((label) => (
          <div key={label}>{label}</div>
        ))
      ) : (
        <p>No labels available.</p>
      )}

      <h3>Description</h3>
      <p>
        {issue.description
          ? 'Description successfully retrieved.'
          : 'No description available.'}
      </p>
    </div>
  );
}

function Investigation({ issueKey }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    setBusy(true);
    setResult(null);
    setError('');
    try {
      const report = await invoke('investigateRepeatBug');
      if (report.current === issueKey) setResult(report);
      else setError('The selected ticket changed. Reopen the panel and try again.');
    } catch {
      setError('Could not read investigation evidence from Jira. Try again or check your ticket access.');
    } finally {
      setBusy(false);
    }
  }
  const match = result?.match;
  return (
    <section aria-label="Repeat bug investigation">
      <h3>Repeat bug investigation</h3>
      <button type="button" onClick={run} disabled={busy}>
        {busy ? 'Investigating…' : 'Investigate repeat bug'}
      </button>
      <div aria-live="polite">
        {error && <p>{error}</p>}
        {result?.evidence && <CodeEvidence evidence={result.evidence} />}
        {result && !match && <p>No sufficiently similar completed ticket found in this project.</p>}
        {match && <>
          <h4>Possible previous incident</h4>
          <p>{match.key} · {match.title}</p>
          <p>Shared terms: {match.matched.join(', ')}</p>
          {match.shared?.length > 0 && <p>Shared concepts: {match.shared.join(', ')}</p>}
          <p><strong>Past cause:</strong> {match.cause || 'No explicit cause found in the reviewed notes.'}</p>
          <p><strong>Past fix:</strong> {match.fix || 'No explicit fix found in the reviewed notes.'}</p>
          <h4>Linked prevention work</h4>
          {match.tasks.length ? <ul>{match.tasks.map(task => <li key={task.key}>{task.key} · {task.title} · {task.status}</li>)}</ul> :
            <p>No identifiable prevention task found among the linked tickets.</p>}
          {match.suggestions?.length > 0 && <>
            <h4>Possible prevention tasks</h4>
            <ul>{match.suggestions.map(task => <li key={task.key}>{task.key} · {task.title} · {task.status} · Shared evidence: {task.evidence.join(', ')}</li>)}</ul>
          </>}
          <p><strong>First check:</strong> {result.check}</p>
        </>}
      </div>
    </section>
  );
}

function CodeEvidence({ evidence }) {
  const { code, pages, terms } = evidence;
  if (!terms.length) return <p>Add an error code or symptom to the ticket to search for evidence.</p>;
  return <section>
    <h4>Bitbucket code evidence</h4>
    <p>Search terms: {terms.join(', ')}</p>
    {!code ? <p>Bitbucket search unavailable. Check workspace access and app permissions.</p> : <>
      <p>Workspaces searched: {code.workspaces}{code.partial && ' · Partial results'}</p>
      {!code.files.length && <p>No matching code returned.</p>}
      {code.files.map(file => <article key={[file.url, file.path, file.revision].join(':')}>
        <strong>{file.path}</strong> · {file.branch} · {file.revision?.slice(0, 8)}
        {file.line && <p>From line {file.line}</p>}
        <pre style={{whiteSpace: 'pre-wrap'}}>{file.snippet}</pre>
        {/^https:\/\/bitbucket\.org\//i.test(file.url) && <button onClick={() => router.open(file.url)}>Open source</button>}
        {file.change && <>
          <p>Possible contributing change: {file.change.message}</p>
          <pre style={{whiteSpace: 'pre-wrap'}}>{file.change.diff}</pre>
          <button onClick={() => router.open(file.change.url)}>Inspect commit</button>
        </>}
      </article>)}
      {code.files.length > 0 && <p>Verify that the affected deployment ran the cited revision before confirming the cause.</p>}
    </>}
    <h4>Related Confluence pages</h4>
    {!pages ? <p>Confluence search unavailable. Check site access and app permissions.</p> :
      pages.length ? pages.map(page => <div key={page.url || page.title}>
        <strong>{page.title}</strong><p>{page.excerpt}</p>
        {page.url && <button onClick={() => router.open(page.url)}>Open page</button>}
      </div>) : <p>No matching pages returned.</p>}
  </section>;
}

export default App;
