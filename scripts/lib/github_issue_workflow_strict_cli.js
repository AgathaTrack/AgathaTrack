'use strict';

const { readBody } = require('./github_issue_workflow_lib');

const INVALID_ARGUMENTS = 'invalid-arguments';

const FINISH_WORK_FLAGS = new Set([
  'issue',
  'pr',
  'no-work',
  'reason',
  'by',
  'body',
  'body-file',
  'dry-run',
]);

const RELEASE_WORK_FLAGS = new Set(['issue', 'reason', 'by', 'body', 'body-file', 'dry-run']);

function unknownFlags(flags, allowed) {
  return Object.keys(flags || {}).filter((key) => !allowed.has(key));
}

function parseBooleanFlag(value) {
  return value === true || value === 'true';
}

function refusal(code, message, extra = {}) {
  return {
    ok: false,
    refused: true,
    code,
    message,
    ...extra,
  };
}

function invalidArguments(message, errors = []) {
  return refusal(INVALID_ARGUMENTS, message, { errors });
}

function parseCloseoutArgv(argv, command) {
  const allowed = command === 'release-work' ? RELEASE_WORK_FLAGS : FINISH_WORK_FLAGS;
  const flags = {};
  const errors = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      errors.push(`unexpected positional argument: ${arg}`);
      continue;
    }
    const key = arg.slice(2);
    if (!allowed.has(key)) {
      errors.push(`unknown flag: --${key}`);
      continue;
    }
    if (key === 'no-work') {
      flags[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else if (key === 'dry-run') {
      flags[key] = true;
    } else {
      errors.push(`--${key} requires a value`);
    }
  }
  return { flags, errors };
}

function validateIssueNumber(flags) {
  const issueNumber = Number(flags.issue);
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    return { issueNumber: null, error: '--issue must be a positive integer' };
  }
  return { issueNumber, error: null };
}

function validateFinishWorkArgv(argv) {
  const { flags, errors } = parseCloseoutArgv(argv, 'finish-work');
  if (errors.length > 0) {
    return { ok: false, refusal: invalidArguments('finish-work: invalid arguments', errors) };
  }
  const issueCheck = validateIssueNumber(flags);
  if (issueCheck.error) {
    return { ok: false, refusal: invalidArguments(issueCheck.error) };
  }
  const noWork = parseBooleanFlag(flags['no-work']);
  const hasPr = flags.pr != null && flags.pr !== '';
  if (noWork && hasPr) {
    return {
      ok: false,
      refusal: invalidArguments('finish-work: --pr and --no-work are mutually exclusive'),
    };
  }
  if (noWork && !String(flags.reason || '').trim()) {
    return { ok: false, refusal: invalidArguments('finish-work: --no-work requires --reason') };
  }
  let prNumber = null;
  if (hasPr) {
    prNumber = Number(flags.pr);
    if (!Number.isInteger(prNumber) || prNumber < 1) {
      return { ok: false, refusal: invalidArguments('finish-work: --pr must be a positive integer') };
    }
  }
  const body = readBody(flags);
  return {
    ok: true,
    issueNumber: issueCheck.issueNumber,
    prNumber,
    noWork,
    reason: flags.reason != null ? String(flags.reason) : null,
    by: flags.by != null ? String(flags.by) : null,
    body,
    dryRun: parseBooleanFlag(flags['dry-run']),
    flags,
  };
}

function validateReleaseWorkArgv(argv) {
  const { flags, errors } = parseCloseoutArgv(argv, 'release-work');
  if (errors.length > 0) {
    return { ok: false, refusal: invalidArguments('release-work: invalid arguments', errors) };
  }
  const issueCheck = validateIssueNumber(flags);
  if (issueCheck.error) {
    return { ok: false, refusal: invalidArguments(issueCheck.error) };
  }
  const body = readBody(flags);
  return {
    ok: true,
    issueNumber: issueCheck.issueNumber,
    reason: flags.reason != null ? String(flags.reason) : null,
    by: flags.by != null ? String(flags.by) : null,
    body,
    dryRun: parseBooleanFlag(flags['dry-run']),
    flags,
  };
}

module.exports = {
  INVALID_ARGUMENTS,
  FINISH_WORK_FLAGS,
  RELEASE_WORK_FLAGS,
  refusal,
  invalidArguments,
  parseCloseoutArgv,
  validateFinishWorkArgv,
  validateReleaseWorkArgv,
};