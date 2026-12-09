const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'checkout-drill-'));
try {
  const source = fs.readFileSync(path.join(__dirname, 'checkout.cjs'), 'utf8');
  const healthy = 'minute>=hold.until';
  if (!source.includes(healthy)) throw Error('Expiry check has changed');
  fs.writeFileSync(path.join(dir, 'checkout.cjs'), source.replace(healthy, 'minute>hold.until'));
  fs.copyFileSync(path.join(__dirname, 'checkout.test.cjs'), path.join(dir, 'checkout.test.cjs'));
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'checkout.test.cjs'], { cwd: dir, encoding: 'utf8' });
  if (result.error) throw result.error;
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status !== 1 || !/^not ok \d+ - callback at minute 5 reaches refund_requested/m.test(result.stdout) || !/^# fail 1$/m.test(result.stdout)) throw Error('Unexpected release replay result');
} finally {
  fs.rmSync(dir, {recursive:true, force:true});
}
