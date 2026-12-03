import { readEvidence, searchHistory } from './investigation';

// Rank historical tickets using terms shared with the open issue.
export function terms(text) {
  const ignored = new Set('after before issue ticket current again error fails failed when with from this that have user users should could would'.split(' '));
  return [...new Set(text.toLowerCase().match(/[a-z][a-z0-9_]{2,}/g) || [])].filter(word => !ignored.has(word));
}

export async function investigate(issueKey) {
  const current = await readEvidence({ issueKey });
  const words = terms(current.summary + ' ' + current.description);
  const keywords = [...new Set([...words.filter(word => word.includes('_')), ...words])].slice(0, 4);
  const batches = await Promise.all(keywords.map(symptom => searchHistory({ issueKey, symptom })));
  const candidates = [...new Map(batches.flat().map(item => [item.key, item])).values()];
  const ranked = candidates.map(item => {
    const historical = new Set(terms(item.summary + ' ' + item.excerpt));
    const matched = words.filter(word => historical.has(word));
    const score = matched.reduce((sum, word) => sum + (word.includes('_') ? 3 : 1), 0);
    return { item, matched, score };
  }).filter(match => match.score >= 2).sort((a, b) => b.score - a.score);
  if (!ranked.length) return { current: issueKey, match: null };
  const { item, matched } = ranked[0];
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
  return { current: issueKey, match: { key: past.key, title: past.summary, matched, cause, fix, tasks },
    check: cause ? 'Check the current logs or configuration for the cause documented below before treating this as a recurrence.' :
      'Compare the failure logs from both tickets. The shared terms alone cannot establish a common cause.' };
}
