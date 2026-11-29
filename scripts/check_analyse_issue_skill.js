#!/usr/bin/env node
'use strict';

const { validateAnalyseIssueSkill } = require('./lib/analyse_issue_skill_policy');

try {
  const result = validateAnalyseIssueSkill();
  console.log('check_analyse_issue_skill: analyse-issue skill mirror and exit contracts OK');
  process.exit(result.ok ? 0 : 1);
} catch (error) {
  console.error(`check_analyse_issue_skill: ${error.message}`);
  process.exit(1);
}
