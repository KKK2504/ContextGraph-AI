import api, { fetch, route } from '@forge/api';

function ticketTerms(issue) {
  const text = [issue.summary, issue.description, ...issue.recentComments].join(' ');
  const identifiers = text.match(/\b(?:[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+|[A-Z][a-zA-Z]+(?:Exception|Error))\b/g) || [];
  const words = issue.summary.toLowerCase().match(/[a-z][a-z0-9]{3,}/g) || [];
  const stop = new Set('with from after before when then user returns release error issue fails failure'.split(' '));
  return [...new Set([...identifiers, ...words.filter(word => !stop.has(word))])].filter(term => term.length <= 80).slice(0, 3);
}

async function json(response) {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

class EvidenceError extends Error {}

async function lookup(label, send) {
  try {
    const response = await send();
    if (!response.ok) throw new EvidenceError(label + ' returned HTTP ' + response.status + '.');
    return await response.json();
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    throw new EvidenceError(label + ' could not complete the request.');
  }
}

function diagnostic(result, fallback) {
  if (result.status === 'fulfilled') return null;
  return result.reason instanceof EvidenceError ? result.reason.message : fallback;
}

async function documents(terms) {
  const cql = 'type = page AND (' + terms.map(term => 'text ~ "' + term + '"').join(' OR ') + ')';
  const data = await lookup('Confluence page search', () => api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=3`));
  return data.results.map(page => ({
    title: page.title,
    excerpt: (page.excerpt || '').replace(/@@@(?:end_)?hl@@@/g, ''),
    url: page.content?.id && '/wiki/pages/viewpage.action?pageId=' + encodeURIComponent(page.content.id)
  }));
}

async function codeSearch(terms) {
  const { BITBUCKET_EMAIL: email, BITBUCKET_API_TOKEN: token } = process.env;
  if (!email || !token) throw new EvidenceError('Set BITBUCKET_EMAIL and BITBUCKET_API_TOKEN in this Forge environment and redeploy.');
  const authorization = 'Basic ' + Buffer.from(email + ':' + token).toString('base64');
  const request = (path, options = {}) => fetch('https://api.bitbucket.org' + path, {
    ...options, redirect: 'error', headers: { ...options.headers, Authorization: authorization }
  });
  const [jiraUser, bitbucketUser] = await Promise.all([
    lookup('Jira identity check', () => api.asUser().requestJira(route`/rest/api/3/myself`)),
    lookup('Bitbucket identity check', () => request('/2.0/user'))
  ]);
  if (!jiraUser.accountId || jiraUser.accountId !== bitbucketUser.account_id) {
    throw new EvidenceError('The Bitbucket token owner must match the Jira viewer.');
  }
  const memberships = await lookup('Bitbucket workspace discovery', () => request('/2.0/user/workspaces?pagelen=10'));
  const hits = new Map();
  let partial = Boolean(memberships.next);
  const spaces = memberships.values.map(row => row.workspace.slug || row.workspace.uuid);
  for (const term of terms) {
    await Promise.all(spaces.map(async space => {
      try {
        const response = await request(`/2.0/workspaces/${encodeURIComponent(space)}/codesearch`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: { search_term: term, filters: { attribute: 'branches', eq: 'true' } }, config: { max_results: 10 } })
        });
        const data = await json(response);
        partial ||= Boolean(data.pagination?.has_more);
        for (const file of data.matched_files) {
          const chunk = file.matched_chunks?.find(item => item.source_code);
          if (!chunk) continue;
          const key = [space, file.url, file.version, file.path].join(':');
          const hit = hits.get(key);
          if (hit) { hit.score += 1; continue; }
          hits.set(key, { path: file.path, url: file.url, revision: file.version, branch: file.branch_or_tag_name,
            line: chunk.line_range?.start, snippet: chunk.source_code.slice(0, 1800),
            score: terms.length - terms.indexOf(term), defaultBranch: file.is_default_branch });
        }
      } catch { partial = true; }
    }));
  }
  const files = [...hits.values()].sort((a, b) => b.score - a.score || Number(!!b.defaultBranch) - Number(!!a.defaultBranch)).slice(0, 3);
  for (const file of files) {
    const parts = /^https:\/\/bitbucket\.org\/([^/]+)\/([^/]+)\//i.exec(file.url);
    if (!parts || !file.revision) continue;
    try {
      const [, workspace, repo] = parts;
      const history = await json(await request(`/2.0/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(file.revision)}?path=${encodeURIComponent(file.path)}&pagelen=3`));
      for (const commit of history.values) {
        const response = await request(`/2.0/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(repo)}/diff/${encodeURIComponent(commit.hash)}?path=${encodeURIComponent(file.path)}&context=3`);
        if (!response.ok) continue;
        const diff = await response.text();
        const hunk = diff.split(/^@@ /m).slice(1).find(block =>
          /^-(?!-)/m.test(block) && /^\+(?!\+)/m.test(block) &&
          terms.some(term => block.toLowerCase().includes(term.toLowerCase()) || file.snippet.split('\n').some(line => line.trim().length > 10 && block.includes(line.trim()))));
        if (hunk) {
          file.change = { diff: ('@@ ' + hunk).slice(0, 1600), url: commit.links.html.href, message: commit.message.split('\n')[0] };
          break;
        }
      }
    } catch { partial = true; }
  }
  return { files, partial, workspaces: spaces.length };
}

export async function searchEvidence(issue) {
  const terms = ticketTerms(issue);
  if (!terms.length) return { terms };
  const [code, pages] = await Promise.allSettled([codeSearch(terms), documents(terms)]);
  return { terms, codeError: diagnostic(code, 'Unexpected Bitbucket response.'), pageError: diagnostic(pages, 'Unexpected Confluence response.'), code: code.status === 'fulfilled' ? code.value : null, pages: pages.status === 'fulfilled' ? pages.value : null };
}
