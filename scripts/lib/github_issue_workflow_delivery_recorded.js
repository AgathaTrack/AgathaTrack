'use strict';

const { DELIVERED_MARKER, DELIVERY_RECORDED_LABEL } = require('./github_issue_workflow_markers');
const { isPipelineTrustedLogin } = require('./github_issue_workflow_trusted_identity');

/** Engine, pool agent or configured owner: the logins whose `v2:delivered` record counts. */
function isDeliveryRecordAuthor(login, config) {
  const owner = String(config?.limits?.ownerAssignee || '').toLowerCase();
  return isPipelineTrustedLogin(login, config) || Boolean(owner) && String(login || '').toLowerCase() === owner;
}

/** PR of the newest trusted `v2:delivered`, or null. The label alone proves nothing. */
function newestTrustedDeliveredPr(comments, config) {
  const marker = (comments || [])
    .filter((comment) => isDeliveryRecordAuthor(comment.user?.login, config))
    .map((comment) => DELIVERED_MARKER.exec(comment.body || ''))
    .filter(Boolean)
    .at(-1);
  return marker ? Number(marker[1]) : null;
}

module.exports = { DELIVERY_RECORDED_LABEL, isDeliveryRecordAuthor, newestTrustedDeliveredPr };
