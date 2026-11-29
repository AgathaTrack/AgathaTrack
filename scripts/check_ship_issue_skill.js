#!/usr/bin/env node
'use strict';

const { validateShipIssueSkill } = require('./lib/ship_issue_skill_policy');

try {
  const result = validateShipIssueSkill();
  console.log('check_ship_issue_skill: ship-issue router and mirrors OK');
  process.exit(result.ok ? 0 : 1);
} catch (error) {
  console.error(`check_ship_issue_skill: ${error.message}`);
  process.exit(1);
}