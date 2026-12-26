import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'reconcileGoldenManifest.json'), 'utf8'),
);

describe('01C golden harness manifest', () => {
  it('records baseline parent of #3093 and labelled post-slice deltas', () => {
    expect(manifest.baseline_merge).toBe('f3c69200');
    expect(manifest.baseline_commit).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.delta_prs).toEqual([3107, 3124, 3141, 3150]);
  });

  it('links registry golden rules test and welfare companion artifacts', () => {
    expect(manifest.baseline_commit).toBe('21997c56a23eced9bbcc241e904dd8bd8b185740');
    expect(manifest.companion_artifacts).toEqual(
      expect.arrayContaining([
        'server/test/careIntelligence/fixtures/welfareSafeguardGoldenExpected.json',
        'server/test/careIntelligence/intelligenceContextWelfareSafeguard.test.js',
      ]),
    );
  });
});