
import React, { useEffect, useState } from 'react';
import { events, invoke, router } from '@forge/bridge';

import './investigation.css';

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
    <main className="cg-panel">
      <header>
        <div className="cg-meta"><strong>{issue.key}</strong><span className="cg-status">{issue.status}</span></div>
        <h2>{issue.summary}</h2>
        <div className="cg-meta">
          <span>Assignee · {issue.assignee || 'Unassigned'}</span>
          {issue.labels?.length > 0 && <span>Labels · {issue.labels.join(', ')}</span>}
        </div>
      </header>
      <Investigation key={issue.key} issueKey={issue.key} />
    </main>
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
      <button className="cg-run" type="button" onClick={run} disabled={busy}>
        {busy ? 'Investigating…' : 'Investigate repeat bug'}
      </button>
      <div aria-live="polite">
        {error && <p>{error}</p>}
        {result?.check && <p className="cg-next"><strong>First check</strong><br />{result.check}</p>}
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

        </>}
        {result?.evidence && <details open={!match}><summary>Bitbucket and Confluence evidence</summary><CodeEvidence evidence={result.evidence} /></details>}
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
    {!code ? <p>Bitbucket search unavailable. {evidence.codeError}</p> : <>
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
    {!pages ? <p>Confluence search unavailable. {evidence.pageError}</p> :
      pages.length ? pages.map(page => <div key={page.url || page.title}>
        <strong>{page.title}</strong><p>{page.excerpt}</p>
        {page.url && <button onClick={() => router.open(page.url)}>Open page</button>}
      </div>) : <p>No matching pages returned.</p>}
  </section>;
}

export default App;
