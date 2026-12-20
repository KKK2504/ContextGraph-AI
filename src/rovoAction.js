// Backend for the Rovo agent's "investigate_repeat_bug" action.
// It reuses the same investigation the Jira panel runs, so both give the same findings.
import { investigate } from './recurrence';

// Rovo passes the action's inputs (here: issueKey) as properties of the payload.
// The value is written by an AI model, so it can be wrong or malformed. investigate()
// validates the key format, and every Jira and Confluence read runs with asUser(),
// so people only see what they already have permission to see.
export async function investigateRepeatBug(payload) {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();

  try {
    const { match, evidence, check } = await investigate(issueKey);

    // Send back only what the agent needs for its answer. Diffs are left out to keep it small.
    return {
      issueKey,
      // An explicit flag, so the agent does not fill an empty match with something else.
      previousIncidentFound: Boolean(match),
      possiblePreviousIncident: match,
      firstCheck: check || null,
      searchTerms: evidence.terms,
      candidateFiles: (evidence.code?.files || []).map(({ path, url, revision, line, snippet }) => ({
        path, url, revision, line, snippet
      })),
      relatedPages: evidence.pages || [],
      partialCodeResults: evidence.code?.partial ?? false,
      codeSearchError: evidence.codeError || null,
      pageSearchError: evidence.pageError || null
    };
  } catch (error) {
    // Returning the message lets the agent explain the problem instead of failing silently.
    return { issueKey, error: error.message };
  }
}
