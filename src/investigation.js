import api, { route } from '@forge/api';

function normalizeKey(value) {
  const key = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(key)) {
    throw new Error('Provide a Jira issue key such as PAY-310.');
  }
  return key;
}

// Jira descriptions and comments use nested Atlassian Document Format nodes.
function plainText(node) {
  if (typeof node === 'string') return node;
  if (node?.text) return node.text;
  return (node?.content || []).map(plainText).join(' ');
}

async function read(path, options) {
  const response = await api.asUser().requestJira(path, options);
  if (!response.ok) throw new Error(`Jira could not return evidence (HTTP ${response.status}).`);
  return response.json();
}

export async function readEvidence({ issueKey }) {
  const key = normalizeKey(issueKey);
  const issue = await read(route`/rest/api/3/issue/${key}?fields=summary,description,status,resolution,issuelinks`);
  const comments = await read(route`/rest/api/3/issue/${key}/comment?orderBy=-created&maxResults=8`);
  const fields = issue.fields;
  return {
    key: issue.key,
    summary: fields.summary,
    description: plainText(fields.description).slice(0, 4000),
    status: fields.status?.name,
    resolution: fields.resolution?.name,
    recentComments: comments.comments.map(comment => plainText(comment.body).slice(0, 1200)),
    links: (fields.issuelinks || []).map(link => {
      const other = link.outwardIssue || link.inwardIssue;
      return {
        relation: link.outwardIssue ? link.type.outward : link.type.inward,
        key: other.key,
        summary: other.fields?.summary,
      };
    }),
  };
}

export async function searchHistory({ issueKey, symptom }) {
  const key = normalizeKey(issueKey);
  const project = key.split('-')[0];
  // Only use literal words in the JQL expression supplied to Jira.
  const phrase = String(symptom || '').match(/[\p{L}\p{N}_]+/gu)?.slice(0, 6).join(' ').slice(0, 100);
  if (!phrase) throw new Error('Provide an error code or symptom to search for.');
  const result = await read(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: `project = "${project}" AND key != "${key}" AND statusCategory = Done AND text ~ "${phrase}" ORDER BY updated DESC`,
      fields: ['summary', 'description'],
      maxResults: 8,
    }),
  });
  return result.issues.map(issue => ({
    key: issue.key,
    summary: issue.fields.summary,
    excerpt: plainText(issue.fields.description).slice(0, 600),
  }));
}
