'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const SCRIPT = path.join(__dirname, 'check_file_size.js');

function repoWith(files, allowlist) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'file-size-'));
  for (const [rel, lines] of Object.entries(files)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '// line\n'.repeat(lines));
  }
  if (allowlist) {
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'scripts/file-size-allowlist.json'),
      JSON.stringify(allowlist, null, 2),
    );
  }
  fs.mkdirSync(path.join(root, 'docs/engineering/frozen-domains'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'docs/engineering/frozen-domains/manifest.json'),
    JSON.stringify({ sourceRoots: [], serverRoots: [] }),
  );
  return root;
}

function run(root, extraArgs = []) {
  const res = spawnSync(process.execPath, [SCRIPT, '--root', root, ...extraArgs], {
    encoding: 'utf8',
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

test('a 501-line file under server/routes still fails (blocking root)', () => {
  const res = run(repoWith({ 'server/routes/big.js': 501 }));
  assert.equal(res.code, 1);
  assert.match(res.out, /\[501 lines\] server\/routes\/big\.js/);
});

test('a 501-line file under server/lib fails when not allowlisted (D7 blocking)', () => {
  const res = run(repoWith({ 'server/lib/big.js': 501, 'server/services/ok.js': 20 }));
  assert.equal(res.code, 1);
  assert.match(res.out, /\[501 lines\] server\/lib\/big\.js/);
  assert.doesNotMatch(res.out, /Report-only \(D7\)/);
});

test('a 501-line file under server/services fails when not allowlisted', () => {
  const res = run(repoWith({ 'server/services/sharing/big.js': 501 }));
  assert.equal(res.code, 1);
  assert.match(res.out, /server\/services\/sharing\/big\.js/);
});

test('allowlisted server/lib file growing past maxLines fails', () => {
  const root = repoWith(
    { 'server/lib/big.js': 502 },
    {
      'server/lib/big.js': {
        maxLines: 501,
        owner: 'test',
        reason: 'fixture',
        review_date: '2099-01-01',
      },
    },
  );
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /grew beyond ratchet ceiling 501/);
});

test('expired review_date on allowlist emits warning without failing alone', () => {
  const root = repoWith(
    { 'server/lib/big.js': 400 },
    {
      'server/lib/big.js': {
        maxLines: 501,
        owner: 'test',
        reason: 'fixture',
        review_date: '2000-01-01',
      },
    },
  );
  const res = run(root);
  assert.equal(res.code, 0);
  assert.match(res.out, /::warning::.*review date\(s\) passed/);
  assert.match(res.out, /server\/lib\/big\.js/);
});

test('Flutter lib files over the limit still fail; generated files are skipped', () => {
  const root = repoWith({
    'flutter_app/lib/features/x/big.dart': 501,
    'flutter_app/lib/features/x/big.g.dart': 900,
  });
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /flutter_app\/lib\/features\/x\/big\.dart/);
  assert.doesNotMatch(res.out, /big\.g\.dart/);
});

test('Flutter size summary includes classification buckets', () => {
  const root = repoWith({
    'flutter_app/lib/features/x/presentation/screens/a_screen.dart': 10,
    'flutter_app/lib/features/x/presentation/widgets/w.dart': 10,
    'flutter_app/lib/features/x/data/m.dart': 10,
  });
  const res = run(root);
  assert.equal(res.code, 0);
  assert.match(res.out, /Flutter size summary/);
  assert.match(res.out, /screens:/);
  assert.match(res.out, /widgets:/);
  assert.match(res.out, /data:/);
});

test('a 501-line .js under scripts/ fails when not allowlisted (S13 root)', () => {
  const res = run(repoWith({ 'scripts/big_tool.js': 501 }));
  assert.equal(res.code, 1);
  assert.match(res.out, /\[501 lines\] scripts\/big_tool\.js/);
});

test('a 501-line .js under .github/scripts/ fails when not allowlisted (S13 root)', () => {
  const res = run(repoWith({ '.github/scripts/big-handler.js': 501 }));
  assert.equal(res.code, 1);
  assert.match(res.out, /\[501 lines\] \.github\/scripts\/big-handler\.js/);
});

test('a nested 501-line .js under scripts/test/ fails when not allowlisted', () => {
  const res = run(repoWith({ 'scripts/test/big.test.js': 501 }));
  assert.equal(res.code, 1);
  assert.match(res.out, /scripts\/test\/big\.test\.js/);
});

test('an allowlisted script over 500 lines passes at its ratchet ceiling', () => {
  const root = repoWith(
    { 'scripts/legacy_tool.js': 540 },
    {
      'scripts/legacy_tool.js': {
        maxLines: 540,
        owner: 'test',
        reason: 'fixture',
        review_date: '2099-01-01',
      },
    },
  );
  const res = run(root);
  assert.equal(res.code, 0);
  assert.match(res.out, /Grandfathered files: 1/);
  assert.match(res.out, /540 \/ 540 max\s+scripts\/legacy_tool\.js/);
});

test('allowlisted script growing past its maxLines fails', () => {
  const root = repoWith(
    { 'scripts/legacy_tool.js': 541 },
    {
      'scripts/legacy_tool.js': {
        maxLines: 540,
        owner: 'test',
        reason: 'fixture',
        review_date: '2099-01-01',
      },
    },
  );
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /scripts\/legacy_tool\.js.*grew beyond ratchet ceiling 540/);
});

test('.mjs under scripts/ is not scanned by the file-size gate', () => {
  const res = run(repoWith({ 'scripts/ci/big-steps.mjs': 900 }));
  assert.equal(res.code, 0);
  assert.doesNotMatch(res.out, /big-steps\.mjs/);
});

test('a large .dart fixture under scripts/ is not scanned (scripts roots are .js only)', () => {
  const res = run(repoWith({ 'scripts/test/fixtures/big.dart': 900, 'scripts/ok.js': 10 }));
  assert.equal(res.code, 0);
  assert.doesNotMatch(res.out, /big\.dart/);
});

test('a large .dart under .github/scripts/ is not scanned', () => {
  const res = run(repoWith({ '.github/scripts/big.dart': 900 }));
  assert.equal(res.code, 0);
  assert.doesNotMatch(res.out, /big\.dart/);
});

test('the gate header names the scan roots including scripts/ and .github/scripts', () => {
  const res = run(repoWith({ 'scripts/small.js': 10 }));
  assert.equal(res.code, 0);
  assert.match(res.out, /scripts, \.github\/scripts\)/);
});
