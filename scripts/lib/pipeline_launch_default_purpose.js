'use strict';

const { buildLaunchRecord } = require('../issue_pipeline_v2_launch');

const DEFAULT_LAUNCH_PURPOSE = /purpose=(\w+)/.exec(
  buildLaunchRecord({ runId: '_', agent: '_' }),
)?.[1];

module.exports = { DEFAULT_LAUNCH_PURPOSE };