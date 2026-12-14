// Compare explicit release metadata from the source records. A graph link alone
// establishes an association, not that a particular revision shipped.
function field(description, name) {
  const lines = (description || '').split(/\r?\n/).filter(line => line.startsWith(name + ':'));
  return lines.length === 1 ? lines[0].slice(name.length + 1).trim() : '';
}

export function productionVerdict(report, incidentUtc) {
  const nodes = connection => (connection?.edges || []).map(edge => edge?.node).filter(Boolean);
  const prs = nodes(report.prs);
  const deployments = nodes(report.deployments);
  if (!prs.length) return 'Timing unverified. No linked fix pull request is visible.';
  const production = deployments.filter(d => d.environment?.type === 'PRODUCTION' && d.state === 'SUCCESSFUL');
  if (!production.length) return 'Timing unverified. No successful production deployment is visible.';
  const incident = Date.parse(incidentUtc);
  if (!Number.isFinite(incident)) return 'Timing unverified. Enter the incident time from the failure log in UTC.';
  const matches = [];
  for (const deployment of production) {
    const pr = prs.find(p => p.url && p.url === field(deployment.description, 'Fix PR'));
    const revision = field(pr?.description, 'Fix revision').toLowerCase();
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(revision) ||
        revision !== field(deployment.description, 'Deployed revision').toLowerCase()) continue;
    const completed = field(deployment.description, 'Completed UTC');
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(completed) || !Number.isFinite(Date.parse(completed))) continue;
    matches.push({ pr, deployment, completed, time: Date.parse(completed), revision });
  }
  if (!matches.length) return 'Timing unverified. Supply matching fix and deployed revisions, the fix PR URL, and deployment completion time in the linked records.';
  return matches.map(({ pr, deployment, completed, time, revision }) => ({
    pr, deployment, completed, revision,
    verdict: time < incident ? 'This fix revision reached production before the incident.' :
      time > incident ? 'This deployment completed after the incident.' : 'Deployment and incident have the same recorded time.'
  }));
}
