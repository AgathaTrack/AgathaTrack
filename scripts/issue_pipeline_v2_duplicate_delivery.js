'use strict';

/** Logins that author pipeline PRs (same set as `buildReleaseFacts` in issue_pipeline_v2.js). */
const PIPELINE_AUTHORS = new Set(['pawpet-claude', 'pawpet-bot']);

/**
 * PIPE-V2-D-CLOSE-003 (D6): two or more open pipeline-authored linked PRs into the same base mean two
 * drivers for one issue. Returns `[{ base, numbers }]` for each such base, empty when there is none.
 */
function duplicateDeliveryGroups(facts) {
  const byBase = new Map();
  for (const pr of facts.linkedPrs || []) {
    if (pr.state !== 'open' || !PIPELINE_AUTHORS.has(pr.author) || !pr.base) continue;
    byBase.set(pr.base, [...(byBase.get(pr.base) || []), pr.number]);
  }
  return [...byBase]
    .filter(([, numbers]) => numbers.length >= 2)
    .map(([base, numbers]) => ({ base, numbers }));
}

function duplicateGroupsNeedHumanHold(facts, duplicates) {
  if (!duplicates.length) {
    return false;
  }
  const children = facts.umbrella?.children || [];
  if (!children.length) {
    return true;
  }
  const byNumber = new Map((facts.linkedPrs || []).map((pr) => [pr.number, pr]));
  for (const { numbers } of duplicates) {
    const refs = numbers.map((n) => byNumber.get(n)?.refsChild ?? null);
    if (refs.some((r) => r == null)) {
      return true;
    }
    if (new Set(refs).size !== refs.length) {
      return true;
    }
  }
  return false;
}

function umbrellaChildDeliveryInFlight(facts) {
  const children = facts.umbrella?.children || [];
  if (!children.length) {
    return false;
  }
  return (facts.linkedPrs || []).some(
    (pr) => pr.state === 'open' && PIPELINE_AUTHORS.has(pr.author) && pr.refsChild != null,
  );
}

module.exports = {
  PIPELINE_AUTHORS,
  duplicateDeliveryGroups,
  duplicateGroupsNeedHumanHold,
  umbrellaChildDeliveryInFlight,
};