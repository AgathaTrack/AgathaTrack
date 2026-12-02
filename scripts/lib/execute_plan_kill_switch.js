'use strict';

/** Kill-switch values for EXECUTE_PLAN_DRIVER (fail-safe: unknown → off). */

const KILL_SWITCH_VALUES = new Set(['off', 'dry-run', 'on']);

/** Anything but `on` / `dry-run` (unset, typo) is `off`: the safe reading of the kill switch. */
function normalizeKillSwitch(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  return KILL_SWITCH_VALUES.has(v) ? v : 'off';
}

function killSwitchAllocatesRunner(raw) {
  return normalizeKillSwitch(raw) !== 'off';
}

module.exports = { normalizeKillSwitch, killSwitchAllocatesRunner, KILL_SWITCH_VALUES };