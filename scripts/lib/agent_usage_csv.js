'use strict';

/**
 * CSV parsing and row normalisation for the Cursor usage-events export.
 * Pure functions, no I/O. Used by scripts/lib/agent_usage_report_lib.js.
 *
 * Timestamps are read as UTC. Accepted forms: ISO 8601 (with or without
 * a zone), "YYYY-MM-DD HH:MM[:SS] [UTC]" and date-only "YYYY-MM-DD".
 * Anything else throws with the row number, so a changed export format
 * fails loudly instead of producing a wrong report.
 */

const REQUIRED_COLUMNS = {
  date: 'date',
  agentId: 'cloud agent id',
  model: 'model',
  inputCacheWrite: 'input (w/ cache write)',
  inputNoCacheWrite: 'input (w/o cache write)',
  cacheRead: 'cache read',
  output: 'output tokens',
  total: 'total tokens',
};

/**
 * RFC 4180-style parser: quoted fields, doubled quotes, embedded commas and
 * newlines, CRLF or LF line endings, optional UTF-8 BOM.
 * @param {string} text
 * @returns {string[][]} records (blank lines dropped)
 */
function parseCsv(text) {
  const src = String(text).replace(/^﻿/, '');
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('CSV: unterminated quoted field');
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

function normaliseHeader(value) {
  return String(value ?? '')
    .replace(/^﻿/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** Token counts may carry thousands separators ("1,234,567"). Blank means 0. */
function parseCount(value, where) {
  const cleaned = String(value ?? '').trim().replace(/[,_]/g, '');
  if (cleaned === '') return 0;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error(`${where}: not a number: "${value}"`);
  }
  return Number(cleaned);
}

function parseTimestamp(value, where) {
  let iso = String(value ?? '').trim().replace(/\s*UTC$/i, 'Z');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(iso)) iso = iso.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) {
    iso += 'Z';
  }
  const ms = Date.parse(iso);
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!day || Number.isNaN(ms)) {
    throw new Error(`${where}: unrecognised Date value "${value}"`);
  }
  // Date.parse rolls 2026-02-30 over to March 2; a malformed row must not move to another day.
  const calendar = new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])));
  if (calendar.toISOString().slice(0, 10) !== day[0]) {
    throw new Error(`${where}: impossible calendar date in "${value}"`);
  }
  return ms;
}

/**
 * Parse the export text into event rows.
 * @param {string} text full CSV text including the header row
 * @returns {Array<{record:number, at:number, day:string, hour:string, agentId:string,
 *   model:string, maxMode:boolean, inputCacheWrite:number, inputNoCacheWrite:number,
 *   cacheRead:number, output:number, total:number}>}
 *   `agentId` is '' for IDE/local usage. `hour` is "YYYY-MM-DDTHH" (UTC).
 */
function normalizeUsageRows(text) {
  const records = parseCsv(text);
  if (records.length === 0) throw new Error('CSV is empty');
  const header = records[0].map(normaliseHeader);
  const index = {};
  for (const [key, name] of Object.entries(REQUIRED_COLUMNS)) index[key] = header.indexOf(name);
  const missing = Object.keys(REQUIRED_COLUMNS)
    .filter((key) => index[key] === -1)
    .map((key) => REQUIRED_COLUMNS[key]);
  if (missing.length > 0) {
    throw new Error(`CSV is missing column(s): ${missing.join(', ')}`);
  }
  const maxModeIndex = header.indexOf('max mode');

  const rows = [];
  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    const where = `row ${r + 1}`;
    const get = (key) => String(rec[index[key]] ?? '').trim();
    const at = parseTimestamp(get('date'), where);
    const iso = new Date(at).toISOString();
    rows.push({
      record: r + 1,
      at,
      day: iso.slice(0, 10),
      hour: iso.slice(0, 13),
      agentId: get('agentId'),
      model: get('model') || '(unknown)',
      maxMode: maxModeIndex === -1 ? false : isTruthy(rec[maxModeIndex]),
      inputCacheWrite: parseCount(get('inputCacheWrite'), where),
      inputNoCacheWrite: parseCount(get('inputNoCacheWrite'), where),
      cacheRead: parseCount(get('cacheRead'), where),
      output: parseCount(get('output'), where),
      total: parseCount(get('total'), where),
    });
  }
  return rows;
}

function isTruthy(value) {
  return !['', 'no', 'false', '0', 'off'].includes(String(value ?? '').trim().toLowerCase());
}

/** Median of a numeric array, or null when empty. */
function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

module.exports = { parseCsv, normalizeUsageRows, median, isTruthy, REQUIRED_COLUMNS };
