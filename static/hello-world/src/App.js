
import React, { useEffect, useState } from 'react';
import { events, invoke } from '@forge/bridge';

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

export default App;
