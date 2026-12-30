'use strict';

const fs = require('fs');
const path = require('path');

/** Active features whose entrypoint R7 checks (care_item is separate). */
const ACTIVE_FEATURE_ENTRYPOINTS = new Set([
  'about',
  'auth',
  'care_intelligence',
  'care_taxonomy',
  'experience',
  'health_tracking',
  'help',
  'notifications',
  'people',
  'pet_care',
  'pet_profile',
  'pet_tags',
  'sharing',
  'subscription',
  'support',
  'vet',
  'weight_tracking',
]);

const EXPORT_DIRECTIVE = /^\s*export\s+['"]([^'"]+)['"]/gm;

/** True when a feature file sits in a `data/` directory at any depth inside its feature. */
function isFeatureDataFile(rel) {
  return rel.split('/').slice(4, -1).includes('data');
}

/**
 * R7: data files an entrypoint makes public, directly or through barrels of the same feature.
 * `helpers` supplies featureOf, isEntrypoint and resolveSpec from check_feature_imports.js.
 */
function scanEntrypointDataExports(root, pkg, files, { featureOf, isEntrypoint, resolveSpec }) {
  const known = new Set(files);
  const out = new Set();
  for (const entrypoint of files) {
    const feature = featureOf(entrypoint);
    if (!isEntrypoint(entrypoint) || !ACTIVE_FEATURE_ENTRYPOINTS.has(feature)) continue;
    const visited = new Set([entrypoint]);
    const queue = [entrypoint];
    while (queue.length) {
      const rel = queue.pop();
      const text = fs.readFileSync(path.join(root, rel), 'utf8');
      for (const match of text.matchAll(EXPORT_DIRECTIVE)) {
        const target = resolveSpec(match[1], rel, pkg);
        if (!target || featureOf(target) !== feature || visited.has(target)) continue;
        visited.add(target);
        if (isFeatureDataFile(target)) out.add(`R7|${entrypoint}|${target}`);
        else if (known.has(target)) queue.push(target);
      }
    }
  }
  return [...out].sort();
}

module.exports = { ACTIVE_FEATURE_ENTRYPOINTS, scanEntrypointDataExports };