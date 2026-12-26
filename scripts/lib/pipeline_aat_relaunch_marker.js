'use strict';

const { commitOf } = require('../issue_pipeline_v2_secrets');

/** Blocking fail reasons that relaunch delivery once per merge (PIPE-AAT-D-021). */
const REMEDIATION_REASONS = new Set(['scope', 'implementation', 'quality']);

function buildAatRelaunch({ mergeSha, failed, reason = 'scope', agent = null, runId = null, cursorAgentId = null, nonce = null }) {
  const why = REMEDIATION_REASONS.has(reason) ? reason : 'scope';
  const who =
    `${agent ? ` agent=${agent}` : ''}${runId ? ` run=${runId}` : ''}` +
    `${cursorAgentId ? ` cursor_agent=${cursorAgentId}` : ''}` +
    `${!failed && nonce ? ` commit=${commitOf(nonce)}` : ''}`;
  const marker = failed
    ? `<!-- v2:aat-relaunch merge=${mergeSha} reason=${why}${who} failed=1 -->`
    : `<!-- v2:aat-relaunch merge=${mergeSha} reason=${why}${who} -->`;
  const text = failed
    ? `Relaunching delivery after the acceptance ${why} fail failed. It is retried on the launch backoff.`
    : why === 'scope'
      ? 'Delivery was relaunched once after an acceptance scope fail. It continues the existing programme.'
      : `Delivery was relaunched once after an acceptance ${why} fail. It lands the blocking fix as one PR that says Refs, and babysits it to merge.`;
  return `${marker}\n${text}`;
}

module.exports = { REMEDIATION_REASONS, buildAatRelaunch };