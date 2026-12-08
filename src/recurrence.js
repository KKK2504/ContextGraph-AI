import { searchEvidence } from './codeEvidence';
import { readEvidence, searchHistory } from './investigation';
import { rank, searchWords } from './hybrid';

export async function investigate(issueKey) {
  const current = await readEvidence({ issueKey });
  const query = current.summary + ' ' + current.description;
  const [evidence, candidates] = await Promise.all([
    searchEvidence(current), searchHistory({ issueKey, searchTerms: searchWords(query) })
  ]);
  const ranked = rank(query, candidates);
  if (!ranked.length) return { current: issueKey, evidence, match: null };
  const { item, matched, shared } = ranked[0];
  const past = await readEvidence({ issueKey: item.key });
  const notes = [past.description, ...past.recentComments].flatMap(text => text.split(/(?<=[.!?])\s+|\n+/));
  const cause = notes.find(note => /root cause|caused by|cause was/i.test(note));
  const fix = notes.find(note => /fixed by|resolved by|fix was|resolution:|fix:/i.test(note));
  const followups = past.links.filter(link => /prevent|regression|add.*test|follow.up|guardrail|monitor|alert/i.test(link.summary || '')).slice(0, 4);
  const tasks = await Promise.all(followups.map(async link => {
    try {
      const task = await readEvidence({ issueKey: link.key });
      return { key: task.key, title: task.summary, status: task.status };
    } catch {
      return { key: link.key, title: link.summary, status: 'Unable to verify status' };
    }
  }));
  const preventionQuery = [past.summary, cause, fix].filter(Boolean).join(' ');
  const possible = await searchHistory({ issueKey, searchTerms: searchWords(preventionQuery), completedOnly: false });
  const linkedKeys = new Set(past.links.map(link => link.key));
  const suggestions = rank(preventionQuery, possible.filter(candidate =>
    candidate.key !== past.key && !linkedKeys.has(candidate.key) &&
    /regression|prevent|add.*test|guardrail|monitor|alert/i.test(candidate.summary)
  )).slice(0, 3).map(row => ({ key: row.item.key, title: row.item.summary, status: row.item.status, evidence: [...new Set([...row.matched, ...row.shared])] }));
  return { current: issueKey, evidence, match: { key: past.key, title: past.summary, matched, shared, cause, fix, tasks, suggestions },
    check: cause ? 'Check the current logs or configuration for the cause documented below before treating this as a recurrence.' :
      'Compare the failure logs from both tickets. The shared terms alone cannot establish a common cause.' };
}
