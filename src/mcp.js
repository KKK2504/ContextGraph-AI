import { investigate } from './recurrence';

export async function investigateRepeatBug(payload) {
  const issueKey = typeof payload?.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(issueKey)) {
    throw new Error('Enter a Jira issue key such as CGAI-16.');
  }

  const { match, evidence, check } = await investigate(issueKey);
  const candidateFiles = (evidence.code?.files || []).map(({ path, url, revision, line }) => ({
    path, url, revision, line
  }));

  return {
    issueKey,
    possiblePreviousIncident: match,
    candidateFiles,
    partialCodeResults: evidence.code?.partial ?? false,
    codeSearchError: evidence.codeError || null,
    firstCheck: check || 'Verify the reported failure against the candidate files.'
  };
}
