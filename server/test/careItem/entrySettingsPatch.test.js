/** Settings edits: accepted fields and how they join the stored item (CARE-SCHEDULE-MANAGEMENT-R-018). */
import { describe, expect, it } from '@jest/globals';

import { parseSettingsPatch, withSettings } from '../../lib/health/entrySettingsPatch.js';

const parse = (fields, extra = {}) => parseSettingsPatch({ fields, version: 'v1', ...extra });
const codeOf = (run) => {
  try {
    run();
  } catch (error) {
    return [error.status, error.code];
  }
  return null;
};

describe('parseSettingsPatch', () => {
  it('keeps the sent settings, the version and the preview token', () => {
    expect(parse({ frequency: 'daily', repeat_end_date: null }, { preview_token: 't' })).toEqual({
      fields: { frequency: 'daily', repeat_end_date: null }, version: 'v1', previewToken: 't',
    });
  });

  it.each([
    ['no settings', undefined],
    ['an empty set', {}],
    ['a list', ['frequency']],
  ])('refuses %s', (_, fields) => {
    expect(codeOf(() => parse(fields))).toEqual([400, 'fields_required']);
  });

  it.each(['name', 'notes', 'next_due_date', 'start_date', 'status', 'pet_id', 'constructor'])(
    'does not accept %s here',
    (field) => expect(codeOf(() => parse({ [field]: 'x' }))).toEqual([400, 'unsupported_field']),
  );

  it.each([
    ['frequency', 'hourly'],
    ['frequency', null],
    ['frequency_interval', 0],
    ['frequency_interval', 1.5],
    ['recurrence_anchor', null],
    ['schedule_times', ['25:00']],
    ['schedule_times', '08:00'],
    ['repeat_end_date', 'soon'],
    ['remind_days_before', -1],
    ['care_blocks', []],
    ['care_family', null],
  ])('refuses %s = %j', (field, value) => {
    expect(codeOf(() => parse({ [field]: value }))).toEqual([400, 'invalid_field']);
  });

  it('needs the version it was read at', () => {
    expect(codeOf(() => parse({ frequency: 'daily' }, { version: undefined }))).toEqual([409, 'version_required']);
  });
});

describe('withSettings', () => {
  const stored = {
    name: 'Tablet', notes: 'With food', frequency: 'weekly', frequency_interval: 2, frequency_days: 3,
    recurrence_anchor: 'from_due_date', repeat_end_date: '2027-06-01', care_family: 'medication',
  };

  it('changes what was sent and keeps the rest', () => {
    expect(withSettings(stored, { frequency_interval: 4 })).toMatchObject({
      name: 'Tablet', notes: 'With food', frequency: 'weekly', frequency_interval: 4,
      frequency_days: 3, repeat_end_date: '2027-06-01',
    });
  });

  it('clears the times when they are sent as null, and only then', () => {
    expect(withSettings(stored, { schedule_times: null }).schedule_times).toEqual([]);
    expect(withSettings(stored, { frequency: 'daily' })).not.toHaveProperty('schedule_times');
  });

  it('leaves no interval or end date on care that stops repeating', () => {
    expect(withSettings(stored, { frequency: 'once' })).toMatchObject({
      frequency: 'once', frequency_interval: 1, frequency_days: null, repeat_end_date: null,
    });
  });
});
