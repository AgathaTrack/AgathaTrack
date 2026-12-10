#!/usr/bin/env node
'use strict';

/**
 * Weekly Cursor agent usage report (tokens only). Logic lives in
 * scripts/lib/agent_usage_report_lib.js; this file only parses flags and does I/O.
 *
 *   node scripts/agent_usage_report.js --csv usage.csv [--prs prs.json | --fetch-prs]
 *     [--repo owner/name] [--from YYYY-MM-DD --to YYYY-MM-DD]
 *     [--previous last-week.json] [--out report.md] [--json report.json]
 *
 * With --out, the JSON goes to --json or next to the Markdown (report.md -> report.json).
 * Without --out, Markdown goes to stdout and JSON is written only when --json is given.
 * Exit codes: 0 success, 1 error (message on stderr).
 *
 * See docs/agent-efficiency/pr-review-cost-efficiency.md §Weekly usage report.
 */

const fs = require('fs');
const path = require('path');
const lib = require('./lib/agent_usage_report_lib.js');

const USAGE = `Usage: node scripts/agent_usage_report.js --csv <usage.csv> [options]
  --prs <file.json>     PR list (gh search/issues JSON, or an array of PR objects)
  --fetch-prs           fetch PRs for the window with gh api (REST search)
  --repo <owner/name>   repository for --fetch-prs and PR links (default AgathaTrack/AgathaTrack)
  --from / --to <date>  reporting window, UTC days inclusive, applied to usage and PRs; give both
                        (default: the CSV's first to last UTC day, labelled "inferred")
  --previous <file>     previous report JSON; deltas only for explicit, equal-length, non-overlapping windows
  --out <file.md>       write Markdown here
  --json <file.json>    write machine-readable output here
  --help                show this text`;

const VALUE_FLAGS = new Set(['--csv', '--prs', '--repo', '--from', '--to', '--previous', '--out', '--json']);
const BOOLEAN_FLAGS = new Set(['--fetch-prs', '--help']);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (BOOLEAN_FLAGS.has(flag)) {
      args[flag.slice(2)] = true;
    } else if (VALUE_FLAGS.has(flag)) {
      if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) {
        throw new Error(`${flag} needs a value`);
      }
      args[flag.slice(2)] = argv[++i];
    } else {
      throw new Error(`unknown argument: ${flag}`);
    }
  }
  if (args.help) return args;
  if (!args.csv) throw new Error('--csv is required');
  if (args.prs && args['fetch-prs']) throw new Error('use either --prs or --fetch-prs, not both');
  if ((args.from === undefined) !== (args.to === undefined)) throw new Error('--from and --to must be given together');
  return args;
}

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`cannot read ${label} ${file}: ${err.message}`);
  }
}

function jsonPathFor(outFile) {
  return outFile.endsWith('.md') ? `${outFile.slice(0, -3)}.json` : `${outFile}.json`;
}

function main(argv, { stdout = process.stdout } = {}) {
  const args = parseArgs(argv);
  if (args.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }

  const csvText = fs.readFileSync(args.csv, 'utf8');
  const input = {
    csvText,
    csvName: path.basename(args.csv),
    previous: args.previous ? readJson(args.previous, '--previous') : null,
    previousName: args.previous ? path.basename(args.previous) : null,
    from: args.from,
    to: args.to,
    prRepo: args.repo,
  };

  if (args.prs) {
    const parsed = lib.prItemsFrom(readJson(args.prs, '--prs'));
    input.prItems = parsed.items;
    input.prGroups = parsed.groups ?? null;
    input.prShape = parsed.shape;
    input.prSource = `file ${path.basename(args.prs)}`;
  } else if (args['fetch-prs']) {
    Object.assign(input, lib.fetchPrInputs({ csvText, repo: args.repo, from: args.from, to: args.to }));
  }

  const report = lib.buildReport(input);
  const markdown = lib.renderMarkdown(report);
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (report.noUsage) {
    // No baseline JSON for an empty window: it would look like a real zero-usage week.
    if (args.out) fs.writeFileSync(args.out, markdown);
    else stdout.write(markdown);
    console.error('agent_usage_report: no usage events in the window; no JSON baseline written');
    return 0;
  }

  if (args.out) {
    fs.writeFileSync(args.out, markdown);
    const jsonFile = args.json ?? jsonPathFor(args.out);
    fs.writeFileSync(jsonFile, json);
    stdout.write(`wrote ${args.out} and ${jsonFile}\n`);
  } else {
    stdout.write(markdown);
    if (args.json) fs.writeFileSync(args.json, json);
  }
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`agent_usage_report: ${err.message}`);
    process.exitCode = 1;
  }
}

module.exports = { parseArgs, main, jsonPathFor };
