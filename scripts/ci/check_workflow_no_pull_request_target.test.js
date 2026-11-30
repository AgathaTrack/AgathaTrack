'use strict';

const { spawnSync } = require('child_process');
const path = require('path');

const script = path.join(__dirname, 'check_workflow_no_pull_request_target.js');
const result = spawnSync(process.execPath, [script], { stdio: 'inherit' });
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}