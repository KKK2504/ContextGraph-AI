import { productionVerdict } from './productionVerdict';

const revision = 'a'.repeat(40);
const prUrl = 'https://bitbucket.org/example/checkout/pull-requests/1';
const incident = '2026-12-10T12:00:00Z';

function fixture(completed, type = 'PRODUCTION', deployed = revision) {
  const pr = { url: prUrl, description: 'Fix revision: ' + revision };
  const deployment = {
    state: 'SUCCESSFUL', environment: { type },
    description: ['Fix PR: ' + prUrl, 'Deployed revision: ' + deployed, 'Completed UTC: ' + completed].join('\n')
  };
  return { prs: { edges: [{ node: pr }] }, deployments: { edges: [{ node: deployment }] } };
}

test('production completion before, after, and simultaneous with a logged failure', () => {
  expect(productionVerdict(fixture('2026-12-10T11:59:00Z'), incident)[0].verdict).toContain('before');
  expect(productionVerdict(fixture('2026-12-10T12:01:00Z'), incident)[0].verdict).toContain('after');
  expect(productionVerdict(fixture(incident), incident)[0].verdict).toContain('same recorded time');
});

test('missing links, times, staging and different revisions remain unverified', () => {
  expect(productionVerdict({}, incident)).toContain('unverified');
  expect(productionVerdict(fixture(incident), '')).toContain('unverified');
  expect(productionVerdict(fixture(''), incident)).toContain('unverified');
  expect(productionVerdict(fixture(incident, 'STAGING'), incident)).toContain('unverified');
  expect(productionVerdict(fixture(incident, 'PRODUCTION', 'b'.repeat(40)), incident)).toContain('unverified');
});
