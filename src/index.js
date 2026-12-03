import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { investigate } from './recurrence';

const resolver = new Resolver();

resolver.define('getIssueContext', async (req) => {
  const issueKey = req.context.extension.issue.key;

  const response = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,assignee,labels`
    );

  if (!response.ok) {
    throw new Error(
      `Failed to fetch Jira issue ${issueKey}. Status: ${response.status}`
    );
  }

  const issue = await response.json();
  const fields = issue.fields || {};

  return {
    key: issue.key,
    summary: fields.summary || '',
    description: fields.description || null,
    status: fields.status?.name || 'Unknown',
    assignee: fields.assignee?.displayName || 'Unassigned',
    labels: fields.labels || [],
  };
});

resolver.define('investigateRepeatBug', req => investigate(req.context.extension.issue.key));

export const handler = resolver.getDefinitions();
