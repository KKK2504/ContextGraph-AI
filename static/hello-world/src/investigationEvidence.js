export function relationships(report) {
  const rows = [];
  const {current, match, evidence} = report;
  if (match) {
    rows.push({from: current, label: 'Possible previous incident', target: match.key, kind: 'incident',
      detail: [match.title, match.cause, match.fix].filter(Boolean).join('\n'), url: '/browse/' + match.key});
    for (const task of match.tasks || []) {
      rows.push({from: match.key, label: 'Linked prevention work', target: task.key, kind: 'task', recorded: true,
        detail: task.title + ' · ' + task.status, url: '/browse/' + task.key});
    }
    for (const task of match.suggestions || []) {
      rows.push({from: match.key, label: 'Possible prevention work', target: task.key, kind: 'task',
        detail: task.title + ' · ' + task.status, url: '/browse/' + task.key});
    }
  }
  for (const file of evidence?.code?.files || []) {
    rows.push({from: current, label: 'Candidate code', kind: 'code', target: file.path,
      detail: [file.branch, file.revision, file.line && 'From line ' + file.line, file.snippet].filter(Boolean).join('\n'),
      url: /^https:\/\/bitbucket\.org\//i.test(file.url) ? file.url : null});
  }
  for (const page of evidence?.pages || []) {
    rows.push({from: current, label: 'Related documentation', kind: 'page', target: page.title,
      detail: page.excerpt, url: page.url?.startsWith('/wiki/') ? page.url : null});
  }
  return rows;
}

export function answer(question, rows) {
  const q = question.toLowerCase();
  const keys = q.match(/\b[a-z][a-z0-9]*-\d+\b/g) || [];
  if (keys.some(key => !rows.some(r => [r.from,r.target].some(t => t.toLowerCase() === key)))) {
    return {text: 'This investigation did not retrieve every named ticket. A comparison would need evidence from each one.', sources: []};
  }
  const verify = /verif|prove|test|rule out|disprove/.test(q);
  const kind = verify || /code|revision|branch|line|file/.test(q) ? 'code'
    : /prevent|task|status/.test(q) ? 'task'
    : /document|runbook|confluence/.test(q) ? 'page'
    : /cause|why|incident|fix/.test(q) ? 'incident' : null;
  const terms = q.match(/[a-z0-9_-]{3,}/g) || [];
  const sources = rows.filter(r => {
    if (keys.length && !keys.some(k => [r.from,r.target].some(t => t.toLowerCase() === k))) return false;
    return kind ? r.kind === kind : terms.some(t => r.target.toLowerCase().includes(t));
  });
  if (!sources.length) return {text: 'The retrieved evidence does not answer that question. You can ask about a listed file, incident, document, or prevention task.', sources};
  const text = verify ? 'Confirm the deployed revision, then replay the reported failure against the cited code. Change only the suspected condition and repeat the same test. This investigation has no execution result.'
    : kind === 'incident' ? 'These notes describe the candidate historical incident. Its documented cause is a hypothesis for the current ticket.'
    : 'Here is the matching evidence from this investigation.';
  return {text, sources};
}
