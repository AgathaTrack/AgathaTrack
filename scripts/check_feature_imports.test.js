'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const {
  stronglyConnected,
  featureCycleViolations,
  layerOrderViolation,
} = require('./check_feature_imports');

const SCRIPT = path.join(__dirname, 'check_feature_imports.js');
const FIXTURE = path.join(__dirname, 'test/fixtures/feature-imports/base');

function write(root, rel, text) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/**
 * Copy the base fixture Dart tree into a temp dir so each test can mutate it.
 * pubspec and frozen manifest are generated here (not committed) so repo tooling
 * never mistakes the fixture for a real package.
 */
function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'feature-imports-'));
  fs.cpSync(FIXTURE, root, { recursive: true });
  write(root, 'flutter_app/pubspec.yaml', 'name: fixture_app\n');
  write(root, 'docs/engineering/frozen-domains/manifest.json', JSON.stringify({
    sourceRoots: ['flutter_app/lib/features/organization'],
    activeSurfacesToRemove: ['flutter_app/lib/features/pet_care/presentation/removed_surface.dart'],
  }));
  return root;
}

function remove(root, rel) {
  fs.rmSync(path.join(root, rel));
}

function run(root, ...args) {
  const res = spawnSync(process.execPath, [SCRIPT, '--root', root, ...args], { encoding: 'utf8' });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

function baseline(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'scripts/feature-import-baseline.json'), 'utf8'));
}

function initRepo() {
  const root = makeRepo();
  assert.equal(run(root, '--init').code, 0);
  return root;
}

const LIB = 'flutter_app/lib/features';

test('init baselines existing violations by identity and passes', () => {
  const root = initRepo();
  const data = baseline(root);
  assert.equal(run(root).code, 0);
});

test('R1: a domain feature importing experience fails', () => {
  const root = initRepo();
  write(root, `${LIB}/pet_profile/presentation/profile.dart`,
    "import 'package:fixture_app/features/experience/presentation/shell.dart';\n");
  write(root, `${LIB}/vet/presentation/vet_card.dart`,
    "import 'package:fixture_app/features/experience/presentation/shell.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R1\|flutter_app\/lib\/features\/vet\/presentation\/vet_card\.dart/);
});

test('R2: a relative import of another feature data layer fails', () => {
  const root = initRepo();
  write(root, `${LIB}/health_tracking/domain/entry.dart`, "import '../../vet/data/vet_store.dart';\n");
  write(root, `${LIB}/pet_profile/domain/reader.dart`, "import '../../vet/data/vet_store.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R2\|flutter_app\/lib\/features\/pet_profile\/domain\/reader\.dart\|flutter_app\/lib\/features\/vet\/data\/vet_store\.dart/);
});

test('R3: export of another feature presentation fails, composition layer is exempt', () => {
  const root = initRepo();
  write(root, `${LIB}/pet_profile/pet_profile.dart`,
    "export 'package:fixture_app/features/vet/presentation/vet_card.dart';\n");
  write(root, `${LIB}/experience/presentation/vets_tab.dart`,
    "import 'package:fixture_app/features/vet/presentation/vet_card.dart';\n");
  write(root, 'flutter_app/lib/core/router/routes.dart',
    "import 'package:fixture_app/features/vet/presentation/vet_card.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R3\|flutter_app\/lib\/features\/pet_profile\/pet_profile\.dart/);
  assert.doesNotMatch(res.out, /NEW R3\|flutter_app\/lib\/features\/experience/);
  assert.doesNotMatch(res.out, /NEW R3\|flutter_app\/lib\/core\/router/);
});

test('R4: a new feature edge fails even without a layer violation', () => {
  const root = initRepo();
  write(root, `${LIB}/vet/domain/vet.dart`,
    "import 'package:fixture_app/features/pet_profile/domain/pet.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R4\|vet->pet_profile/);
});

test('swapping one baselined violation for a different one still fails', () => {
  const root = initRepo();
  write(root, `${LIB}/pet_profile/presentation/profile.dart`,
    "import 'package:fixture_app/features/experience/presentation/shell.dart';\n");
  assert.equal(run(root, '--accept-new', 'fixture R1').code, 0);
  write(root, `${LIB}/pet_profile/presentation/other.dart`,
    "import 'package:fixture_app/features/experience/presentation/shell.dart';\n");
  remove(root, `${LIB}/pet_profile/presentation/profile.dart`);
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R1\|flutter_app\/lib\/features\/pet_profile\/presentation\/other\.dart/);
  assert.match(res.out, /RESOLVED R1\|flutter_app\/lib\/features\/pet_profile\/presentation\/profile\.dart/);
});

test('stale entries fail until --update-baseline shrinks the baseline', () => {
  const root = initRepo();
  write(root, `${LIB}/vet/domain/vet.dart`,
    "import 'package:fixture_app/features/pet_profile/domain/pet.dart';\n");
  assert.equal(run(root, '--accept-new', 'fixture edge').code, 0);
  const before = baseline(root).edges.length;
  write(root, `${LIB}/vet/domain/vet.dart`, '// resolved\n');
  const stale = run(root);
  assert.equal(stale.code, 1);
  assert.match(stale.out, /RESOLVED R4\|vet->pet_profile/);
  assert.equal(run(root, '--update-baseline').code, 0);
  assert.equal(baseline(root).edges.length, before - 1);
  assert.equal(run(root).code, 0);
});

test('--update-baseline refuses to add new violations', () => {
  const root = initRepo();
  write(root, `${LIB}/vet/presentation/vet_card.dart`,
    "import 'package:fixture_app/features/experience/presentation/shell.dart';\n");
  const res = run(root, '--update-baseline');
  assert.equal(res.code, 1);
  assert.match(res.out, /only removes entries/);
});

test('--accept-new records the reason for each accepted identity', () => {
  const root = initRepo();
  write(root, `${LIB}/vet/domain/vet.dart`,
    "import 'package:fixture_app/features/pet_profile/domain/pet.dart';\n");
  assert.equal(run(root, '--accept-new', 'approved in #123').code, 0);
  const data = baseline(root);
  assert.ok(data.edges.includes('vet->pet_profile'));
  assert.deepEqual(
    data.exceptions.map((x) => [x.identity, x.reason]).sort((a, b) => a[0].localeCompare(b[0])),
    [
      ['R4|vet->pet_profile', 'approved in #123'],
      [
        'R6|flutter_app/lib/features/vet/domain/vet.dart|flutter_app/lib/features/pet_profile/domain/pet.dart',
        'approved in #123',
      ],
    ],
  );
  assert.equal(run(root).code, 0);
});

test('frozen roots, removed surfaces and generated files are ignored; part directives count', () => {
  const root = initRepo();
  const bad = "import 'package:fixture_app/features/experience/presentation/shell.dart';\n";
  write(root, `${LIB}/organization/presentation/org.dart`, bad);
  write(root, `${LIB}/vet/presentation/vet_card.g.dart`, bad);
  write(root, `${LIB}/pet_care/presentation/removed_surface.dart`, bad);
  assert.equal(run(root).code, 0);
  write(root, `${LIB}/vet/presentation/vet_part.dart`,
    "part 'package:fixture_app/features/experience/presentation/shell.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R1\|flutter_app\/lib\/features\/vet\/presentation\/vet_part\.dart/);
});

test('stronglyConnected reports only multi-feature components', () => {
  const comps = stronglyConnected(['a->b', 'b->a', 'b->c', 'c->d']);
  assert.deepEqual(comps, [['a', 'b']]);
});

test('R6: cross-feature import must target the feature entrypoint', () => {
  const root = initRepo();
  write(root, `${LIB}/pet_profile/domain/reader.dart`,
    "import 'package:fixture_app/features/vet/domain/vet.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R6\|flutter_app\/lib\/features\/pet_profile\/domain\/reader\.dart/);
});

test('R6: entrypoint import replaces baselined data-layer cross-import', () => {
  const root = initRepo();
  write(root, `${LIB}/health_tracking/domain/reader.dart`,
    "import '../../pet_profile/data/pet_store.dart';\n");
  assert.equal(run(root, '--accept-new', 'fixture R2').code, 0);
  write(root, `${LIB}/health_tracking/domain/reader.dart`,
    "import '../../pet_profile/pet_profile.dart';\n");
  const stale = run(root);
  assert.equal(stale.code, 1);
  assert.match(stale.out, /RESOLVED R2\|flutter_app\/lib\/features\/health_tracking\/domain\/reader\.dart/);
  assert.equal(run(root, '--update-baseline').code, 0);
  assert.equal(run(root).code, 0);
});

test('R5: two-feature cycle is reported and cannot be accepted', () => {
  const root = initRepo();
  write(root, `${LIB}/vet/vet.dart`,
    "import 'package:fixture_app/features/pet_profile/pet_profile.dart';\n");
  write(root, `${LIB}/pet_profile/pet_profile.dart`,
    "export 'domain/pet.dart';\nimport 'package:fixture_app/features/vet/vet.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R5\|scc\|pet_profile,vet/);
  const accept = run(root, '--accept-new', 'nope');
  assert.equal(accept.code, 1);
  assert.match(accept.out, /structural violations must be fixed/);
});

test('R8: up-stack feature edge fails layer order', () => {
  const root = initRepo();
  write(root, `${LIB}/care_taxonomy/domain/tax.dart`,
    "import 'package:fixture_app/features/pet_profile/pet_profile.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R8\|care_taxonomy->pet_profile/);
});

test('R8: support is an L7 leaf that may import auth only', () => {
  assert.equal(layerOrderViolation('support', 'auth'), false);
  for (const [from, to] of [
    ['support', 'people'],
    ['support', 'help'],
    ['help', 'support'],
    ['experience', 'support'],
    ['auth', 'support'],
  ]) {
    assert.equal(layerOrderViolation(from, to), true, `${from}->${to}`);
  }
});

test('R8: a feature without a FEATURE_LAYER entry fails and cannot be accepted', () => {
  const root = initRepo();
  write(root, `${LIB}/brand_new/brand_new.dart`, 'class BrandNew {}\n');
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R8\|unmapped-feature\|brand_new/);
  const accept = run(root, '--accept-new', 'not allowed');
  assert.equal(accept.code, 1);
  assert.match(accept.out, /structural violations must be fixed/);
});

test('stronglyConnected and layerOrderViolation helpers', () => {
  assert.equal(layerOrderViolation('care_taxonomy', 'pet_profile'), true);
  assert.equal(layerOrderViolation('pet_profile', 'care_taxonomy'), false);
  assert.deepEqual(featureCycleViolations(['a->b', 'b->a']), ['R5|scc|a,b']);
});

test('R7: entrypoint must not export data layer', () => {
  const root = initRepo();
  write(root, `${LIB}/vet/vet.dart`, "export 'data/vet_store.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R7\|flutter_app\/lib\/features\/vet\/vet\.dart\|flutter_app\/lib\/features\/vet\/data\/vet_store\.dart/);
});

test('R7: support entrypoint is checked, including nested data directories', () => {
  const root = initRepo();
  write(root, `${LIB}/support/staff/data/staff_api.dart`, 'class StaffApi {}\n');
  write(root, `${LIB}/support/support.dart`, "export 'staff/data/staff_api.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R7\|\S+\/support\/support\.dart\|\S+\/support\/staff\/data\/staff_api\.dart/);
});

test('R7: data export behind nested barrels fails, and an export loop terminates', () => {
  const root = initRepo();
  write(root, `${LIB}/support/staff/data/staff_api.dart`, 'class StaffApi {}\n');
  write(root, `${LIB}/support/support.dart`, "export 'staff/staff.dart';\n");
  write(root, `${LIB}/support/staff/staff.dart`, "export '../support.dart';\nexport 'inner.dart';\n");
  write(root, `${LIB}/support/staff/inner.dart`, "import 'data/staff_api.dart';\n");
  assert.equal(run(root).code, 0, 'an import is not an export');
  write(root, `${LIB}/support/staff/inner.dart`, "export 'data/staff_api.dart';\n");
  const res = run(root);
  assert.equal(res.code, 1);
  assert.match(res.out, /NEW R7\|\S+\/support\/support\.dart\|\S+\/support\/staff\/data\/staff_api\.dart/);
});
