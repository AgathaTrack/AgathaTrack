import request from 'supertest';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp } from '../bin/server.js';
import { handlePetAccessQuery, handleManageEntryQuery } from './helpers/petAccessMocks.js';
import { createTransactionalMockPool } from './helpers/transactionMockPool.js';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';
const userId = 'test-user-id';
const token = jwt.sign({ id: userId, email: 'test@example.com' }, JWT_SECRET, { expiresIn: '1h' });

function stubAccountExistenceQuery(sql) {
  if (sql.includes('SELECT 1 FROM users WHERE id')) {
    return { rows: [{ '?column?': 1 }] };
  }
  return null;
}

function stubCareOccurrenceEngineQueries(sql) {
  if (sql.includes('SELECT home_timezone FROM pets')) return { rows: [{ home_timezone: 'UTC' }] };
  if (sql.includes('FROM care_occurrences') && sql.includes('ANY($1::uuid[])')) return { rows: [] };
  if (sql.includes('SELECT * FROM care_occurrences') && sql.includes("WHERE health_entry_id = $1 AND status = 'pending'")) {
    return { rows: [] };
  }
  if (sql.includes('AS slot_date')) return { rows: [] };
  if (sql.includes("status = 'completed' OR status = 'skipped'")) return { rows: [] };
  if (sql.includes("COALESCE(close_reason, 'user') = 'user'")) return { rows: [] };
  return null;
}

function makeHealthRow(overrides = {}) {
  return {
    id: 'he-1',
    pet_id: 'pet-1',
    user_id: userId,
    pet_name: 'Fluffy',
    name: 'Annual Checkup',
    type: 'vet_visit',
    dosage: '1ml',
    frequency: 'yearly',
    frequency_days: null,
    frequency_interval: 1,
    start_date: new Date('2025-01-01'),
    next_due_date: new Date('2026-01-01'),
    completed_on: null,
    recurrence_anchor: 'from_completion',
    repeat_end_date: null,
    notes: 'Bring records',
    health_issue_id: null,
    remind_days_before: 7,
    status: 'active',
    care_family: 'wellness_review',
    care_setting: 'vet',
    care_planning: 'planned',
    care_importance: 'recommended',
    importance_overridden: false,
    care_source: 'guardian_defined',
    care_blocks: {},
    provider_contact_id: null,
    provider_typed_name: null,
    completed_at: null,
    created_at: new Date('2025-01-01'),
    updated_at: new Date('2025-01-02'),
    ...overrides,
  };
}

function entryIdFromUpdate(params) {
  if (!params) return 'he-1';
  return params[params.length - 2] ?? params[0];
}

describe('Health Entries API', () => {
  let app;
  let lastQuery;
  let queryLog;
  let uploadDir;
  let lastInsertedEntry;

  beforeAll(() => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'health-documents-'));
    process.env.HEALTH_UPLOAD_DIR = uploadDir;
    const mockPool = createTransactionalMockPool(async (sql, params) => {
        lastQuery = { sql, params };
        if (queryLog) queryLog.push({ sql, params });

        const access = handlePetAccessQuery(sql, params, { userId, ownedPetIds: ['pet-1', 'pet-2'] });
        if (access) return access;

        if (sql.includes('SELECT 1 FROM users WHERE id')) {
          return { rows: [{ '?column?': 1 }] };
        }

        const manageEntry = handleManageEntryQuery(sql, params, { tableName: 'care_items he' });
        if (manageEntry) return manageEntry;

        const occurrenceStub = stubCareOccurrenceEngineQueries(sql);
        if (occurrenceStub) return occurrenceStub;
        // Which of these pets the caller manages (careItemManagementByPet).
        if (sql.includes('AS is_owner')) return { rows: [{ id: 'pet-1', is_owner: true }] };
        if (sql.includes('UPDATE care_items SET') && sql.includes('RETURNING *') && !sql.includes('SET name')) {
          const id = params[params.length - 1];
          if (lastInsertedEntry && lastInsertedEntry.id === id) return { rows: [lastInsertedEntry] };
          return { rows: [makeHealthRow({ id })] };
        }

        // Pet ownership check used by create (non-LIMIT legacy pattern).
        if (sql.includes('SELECT 1 FROM pets WHERE id') && !sql.includes('LIMIT 1')) {
          if (params && params[0] === 'pet-notmine') return { rows: [] };
          return { rows: [{ exists: 1 }] };
        }

        if (sql.includes('SELECT he.*') && sql.includes('WHERE he.id')) {
          if (params && params[0] === 'nonexistent') return { rows: [] };
          if (params && params[0] === 'he-zero') {
            return { rows: [makeHealthRow({ id: params[0], frequency: 'daily', frequency_interval: 0 })] };
          }
          if (params && params[0] === 'he-once') {
            return { rows: [makeHealthRow({ id: params[0], frequency: 'once' })] };
          }
          return { rows: [makeHealthRow({ id: params[0] })] };
        }

        if (sql.includes('SELECT he.*') && sql.includes('FROM care_items')) {
          return { rows: [makeHealthRow(), makeHealthRow({ id: 'he-2', name: 'Vaccination' })] };
        }

        if (sql.includes('SELECT care_family, care_source, recurrence_anchor') && sql.includes('FROM care_items WHERE id')) {
          if (params && params[0] === 'nonexistent') return { rows: [] };
          if (params && params[0] === 'he-uncat') {
            return {
              rows: [{
                care_family: null,
                care_source: 'guardian_defined',
                recurrence_anchor: null,
                care_setting: 'other',
                care_planning: 'planned',
                care_importance: 'optional',
                importance_overridden: false,
                remind_days_before: 7,
              }],
            };
          }
          const row = makeHealthRow({ id: params[0] });
          return {
            rows: [{
              care_family: row.care_family,
              care_source: row.care_source,
              recurrence_anchor: row.recurrence_anchor,
              care_setting: row.care_setting,
              care_planning: row.care_planning,
              care_importance: row.care_importance,
              importance_overridden: row.importance_overridden,
              remind_days_before: row.remind_days_before,
              provider_contact_id: row.provider_contact_id,
              provider_typed_name: row.provider_typed_name,
              care_blocks: row.care_blocks,
              dosage: row.dosage,
            }],
          };
        }

        if (sql.includes('SELECT * FROM care_items WHERE id = $1 FOR UPDATE')) {
          if (lastInsertedEntry && lastInsertedEntry.id === params[0]) {
            return { rows: [lastInsertedEntry] };
          }
          return { rows: [makeHealthRow({ id: params[0] })] };
        }

        if (sql.includes('SELECT * FROM care_items WHERE id')) {
          if (params && params[0] === 'nonexistent') return { rows: [] };
          if (params && params[0] === 'he-uncat') {
            return {
              rows: [makeHealthRow({
                id: params[0],
                care_family: null,
                recurrence_anchor: null,
                care_setting: 'other',
                care_importance: 'optional',
                frequency: 'once',
              })],
            };
          }
          if (lastInsertedEntry && lastInsertedEntry.id === params[0]) {
            return { rows: [lastInsertedEntry] };
          }
          return { rows: [makeHealthRow({ id: params[0] })] };
        }

        if (sql.includes('INSERT INTO care_items')) {
          lastInsertedEntry = makeHealthRow({
            id: params[0],
            pet_id: params[1],
            user_id: params[2],
            name: params[3],
            type: params[4],
            dosage: params[5],
            frequency: params[6],
            frequency_days: params[7],
            frequency_interval: params[8],
            start_date: params[9],
            next_due_date: params[10],
            completed_on: params[11],
            recurrence_anchor: params[12],
            repeat_end_date: params[13],
            notes: params[14],
            health_issue_id: params[15],
            remind_days_before: params[16],
            schedule_times: params[17],
            status: params[18],
            care_family: params[19],
            care_setting: params[20],
            care_planning: params[21],
            care_importance: params[22],
            importance_overridden: params[23],
            care_source: params[24],
            schedule_policy_version: params[25],
            provider_contact_id: params[26],
            provider_typed_name: params[27],
            care_blocks: JSON.parse(params[28] || '{}'),
            completed_at: null,
          });
          return { rows: [lastInsertedEntry] };
        }

        if (sql.includes('INSERT INTO care_occurrences')) {
          return { rows: [{ id: params[0] }] };
        }

        if (sql.includes('UPDATE care_items SET next_due_date')) {
          if (lastInsertedEntry && lastInsertedEntry.id === params[1]) {
            lastInsertedEntry = {
              ...lastInsertedEntry,
              next_due_date: params[0] ? new Date(params[0]) : null,
            };
          }
          return { rows: [makeHealthRow({ id: params[1], next_due_date: params[0] ? new Date(params[0]) : null })] };
        }

        if (sql.includes('SELECT id FROM care_occurrences') && sql.includes('status = \'pending\'')) {
          if (sql.includes('LIMIT 1')) {
            if (params && params[0] === 'he-no-pending') return { rows: [] };
            return { rows: [{ id: 'occ-pending-1' }] };
          }
          return { rows: [] };
        }

        if (
          sql.includes('SELECT * FROM care_occurrences')
          && sql.includes("status = 'pending'")
          && sql.includes('WHERE id = $1')
        ) {
          return {
            rows: [{
              id: params[0],
              health_entry_id: params[1],
              scheduled_date: new Date('2026-01-01'),
              scheduled_time: null,
              status: 'pending',
            }],
          };
        }

        if (
          sql.includes('UPDATE care_occurrences SET status = \'completed\'')
          && sql.includes('completion_timing')
        ) {
          return {
            rows: [{
              id: params[5],
              health_entry_id: params[6],
              scheduled_date: new Date('2026-01-01'),
              status: 'completed',
              completed_on: new Date(params[0]),
              completion_timing: params[4],
            }],
          };
        }

        if (sql.includes('SELECT scheduled_date FROM care_occurrences') && sql.includes("status = 'pending'")) {
          return { rows: [] };
        }

        if (sql.includes('SELECT scheduled_date, completed_on FROM care_occurrences')) {
          return {
            rows: [{
              scheduled_date: new Date('2026-01-01'),
              completed_on: new Date('2026-01-01'),
            }],
          };
        }

        if (sql.includes('SELECT 1 FROM care_occurrences WHERE health_entry_id = $1 AND status = \'pending\'')) {
          return { rows: [] };
        }

        if (sql.includes('INSERT INTO care_schedule_events')) {
          return { rows: [] };
        }

        if (
          sql.includes('SELECT * FROM care_occurrences')
          && sql.includes("status IN ('completed', 'skipped')")
          && sql.includes('ORDER BY marked_at DESC')
        ) {
          const entryId = params[0];
          if (entryId === 'he-no-history') return { rows: [] };
          if (entryId === 'he-skipped-last') {
            return {
              rows: [{
                id: 'occ-skipped',
                health_entry_id: entryId,
                status: 'skipped',
                scheduled_date: new Date('2026-01-01'),
                marked_at: new Date('2026-01-02'),
              }],
            };
          }
          return {
            rows: [{
              id: 'occ-completed-1',
              health_entry_id: entryId,
              status: 'completed',
              scheduled_date: new Date('2026-01-01'),
              completed_on: new Date('2026-01-01'),
              marked_at: new Date('2026-01-02'),
            }],
          };
        }

        if (
          sql.includes('SELECT * FROM care_schedule_events')
          && sql.includes('ORDER BY occurred_at DESC')
        ) {
          const entryId = params[0];
          if (entryId === 'he-skipped-last') {
            return {
              rows: [{
                id: 'evt-skipped',
                health_entry_id: entryId,
                health_occurrence_id: 'occ-skipped',
                event_type: 'skipped',
                from_date: '2026-01-01',
                occurred_at: new Date('2026-01-02'),
              }],
            };
          }
          return { rows: [] };
        }

        if (
          sql.includes('UPDATE care_occurrences SET status = \'pending\'')
          && sql.includes('completion_timing = NULL')
        ) {
          return {
            rows: [{
              id: params[0],
              health_entry_id: params[1],
              status: 'pending',
              scheduled_date: new Date('2026-01-01'),
              completed_on: null,
              completion_timing: null,
            }],
          };
        }

        if (sql.includes('SELECT scheduled_date, scheduled_time FROM care_occurrences')) {
          return { rows: [{ scheduled_date: new Date('2026-06-30'), scheduled_time: null }] };
        }

        if (sql.includes("UPDATE care_items SET status = 'completed', completed_on")) {
          if (params && params[2] === 'nonexistent') return { rows: [] };
          return { rows: [makeHealthRow({ id: params[2], status: 'completed', completed_at: params[1], completed_on: params[0], next_due_date: null })] };
        }

        if (sql.includes("UPDATE care_items SET status = 'active', completed_on = NULL, completed_at = $1")) {
          if (params && params[2] === 'nonexistent') return { rows: [] };
          return { rows: [makeHealthRow({ id: params[2], status: 'active', completed_on: null, completed_at: params[0], next_due_date: params[1] })] };
        }

        if (sql.includes('UPDATE care_items SET status = \'active\', completed_on = NULL, completed_at = NULL')) {
          if (params && params[1] === 'nonexistent') return { rows: [] };
          return { rows: [makeHealthRow({ id: params[1], status: 'active', completed_at: null, completed_on: null })] };
        }

        if (sql.includes("UPDATE care_items SET status = 'completed', repeat_end_date")) {
          if (params && params[1] === 'nonexistent') return { rows: [] };
          return { rows: [makeHealthRow({ id: params[1], status: 'completed', repeat_end_date: params[0] })] };
        }

        if (sql.includes("UPDATE care_items SET status = 'active', repeat_end_date = NULL")) {
          if (params && params[0] === 'nonexistent') return { rows: [] };
          return { rows: [makeHealthRow({ id: params[0], status: 'active', repeat_end_date: null, next_due_date: null })] };
        }

        if (sql.includes("UPDATE care_items SET status = 'completed'") ||
            sql.includes('UPDATE care_items SET status = \'completed\'')) {
          if (params && (params[2] === 'nonexistent' || params[3] === 'nonexistent')) return { rows: [] };
          return { rows: [makeHealthRow({ id: entryIdFromUpdate(params), status: 'active', completed_at: params[0], next_due_date: params[1] })] };
        }

        if (sql.includes('UPDATE care_items SET name')) {
          if (params && params[25] === 'nonexistent') return { rows: [] };
          return {
            rows: [makeHealthRow({
              id: params[25],
              name: params[0],
              type: params[1],
              dosage: params[2],
              frequency: params[3],
              care_family: params[14],
              care_setting: params[15],
              care_planning: params[16],
              care_importance: params[17],
              importance_overridden: params[18],
              care_source: params[19],
              schedule_policy_version: params[20],
              provider_contact_id: params[21],
              provider_typed_name: params[22],
              care_blocks: JSON.parse(params[23] || '{}'),
            })],
          };
        }

        if (sql.includes("UPDATE health_history SET status = 'undone'")) {
          return { rows: [] };
        }

        if (sql.includes("INSERT INTO health_history") && sql.includes("'skipped'")) {
          return { rows: [] };
        }

        if (sql.includes('SELECT id FROM health_history WHERE health_entry_id') && sql.includes("'skipped'")) {
          return { rows: [] };
        }

        if (sql.includes('SELECT hh.*') && sql.includes('WHERE hh.id = $1')) {
          return {
            rows: [{
              id: params[0],
              health_entry_id: 'he-1',
              status: 'skipped',
              notes: '',
              due_date: new Date('2025-06-01'),
              completed_on: null,
              changed_at: new Date('2025-06-01'),
              marked_by_user_id: userId,
              marked_by_name: 'Test User',
            }],
          };
        }

        if (sql.includes('SELECT * FROM health_history WHERE id = $1 AND health_entry_id')) {
          if (params && params[0] === 'hh-missing') return { rows: [] };
          if (params && params[0] === 'hh-completed') {
            return {
              rows: [{
                id: params[0],
                health_entry_id: params[1],
                status: 'completed',
                due_date: new Date('2025-06-01'),
              }],
            };
          }
          return {
            rows: [{
              id: params[0],
              health_entry_id: params[1],
              status: 'skipped',
              due_date: new Date('2025-06-01'),
            }],
          };
        }

        if (sql.includes('DELETE FROM health_history WHERE id = $1')) {
          return { rows: [] };
        }

        if (sql.includes('SELECT * FROM health_history WHERE health_entry_id = $1') && sql.includes('ORDER BY changed_at DESC LIMIT 1')) {
          if (params && params[0] === 'he-no-history') return { rows: [] };
          if (params && params[0] === 'he-skipped-last') {
            return {
              rows: [{
                id: 'hh-skipped',
                health_entry_id: params[0],
                status: 'skipped',
                due_date: new Date('2025-06-01'),
              }],
            };
          }
          return {
            rows: [{
              id: 'hh-1',
              health_entry_id: params[0],
              status: 'completed',
              due_date: new Date('2025-06-01'),
              completed_on: new Date('2025-06-01'),
            }],
          };
        }

        if (sql.includes('INSERT INTO health_history')) {
          return { rows: [] };
        }

        if (sql.includes('DELETE FROM care_items')) {
          return { rows: [] };
        }

        if (sql.includes('ho.scheduled_date AS due_date')) {
          return {
            rows: [{
              id: 'occ-done-1',
              health_entry_id: params[0],
              status: 'completed',
              notes: '',
              due_date: new Date('2025-06-01'),
              completed_on: new Date('2025-06-01'),
              changed_at: new Date('2025-06-01'),
              marked_by_user_id: userId,
              marked_by_name: 'Test User',
            }],
          };
        }

        if (sql.includes('SELECT * FROM health_event_photos') && sql.includes('ORDER BY')) {
          return {
            rows: [{
              id: 'photo-1',
              health_entry_id: params[0],
              url: '/uploads/photo1.jpg',
              created_at: new Date(),
            }],
          };
        }

        if (sql.includes('INSERT INTO health_event_photos')) {
          return {
            rows: [{
              id: params[0],
              health_entry_id: params[1],
              url: params[2],
              created_at: new Date(),
            }],
          };
        }

        if (sql.includes('DELETE FROM health_event_photos')) {
          return { rows: [] };
        }

        return { rows: [] };
    });
    app = createApp(mockPool);
  });

  afterAll(() => {
    delete process.env.HEALTH_UPLOAD_DIR;
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    queryLog = [];
    lastInsertedEntry = null;
  });

  describe('Auth guard', () => {
    it('GET /api/health-entries returns 401 without token', async () => {
      const res = await request(app).get('/api/health-entries');
      expect(res.statusCode).toBe(401);
    });

    it('GET /api/health-entries/export returns 401 without token', async () => {
      const res = await request(app).get('/api/health-entries/export');
      expect(res.statusCode).toBe(401);
    });

    it('POST /api/health-entries returns 401 without token', async () => {
      const res = await request(app).post('/api/health-entries').send({});
      expect(res.statusCode).toBe(401);
    });

    it('GET /api/health-entries/:id returns 401 without token', async () => {
      const res = await request(app).get('/api/health-entries/he-1');
      expect(res.statusCode).toBe(401);
    });

    it('PUT /api/health-entries/:id returns 401 without token', async () => {
      const res = await request(app).put('/api/health-entries/he-1').send({});
      expect(res.statusCode).toBe(401);
    });

    it('DELETE /api/health-entries/:id returns 401 without token', async () => {
      const res = await request(app).delete('/api/health-entries/he-1');
      expect(res.statusCode).toBe(401);
    });


    it('POST /api/health-entries/:id/close returns 401 without token', async () => {
      const res = await request(app).post('/api/health-entries/he-1/close');
      expect(res.statusCode).toBe(401);
    });

    it('POST /api/health-entries/:id/reopen route is removed', async () => {
      const res = await request(app).post('/api/health-entries/he-1/reopen');
      expect(res.statusCode).toBe(404);
    });

  });

  describe('GET /api/health-entries (list)', () => {
    it('returns array of health entries', async () => {
      const res = await request(app)
        .get('/api/health-entries')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(2);
    });

    it('returns entries with all mapped fields', async () => {
      const res = await request(app)
        .get('/api/health-entries')
        .set('Authorization', `Bearer ${token}`);
      const entry = res.body[0];
      expect(entry).toHaveProperty('id');
      expect(entry).toHaveProperty('pet_id');
      expect(entry).toHaveProperty('user_id');
      expect(entry).toHaveProperty('pet_name');
      expect(entry).toHaveProperty('name');
      expect(entry).toHaveProperty('type');
      expect(entry).toHaveProperty('dosage');
      expect(entry).toHaveProperty('frequency');
      expect(entry).toHaveProperty('frequency_days');
      expect(entry).toHaveProperty('frequency_interval');
      expect(entry).toHaveProperty('start_date');
      expect(entry).toHaveProperty('next_due_date');
      expect(entry).toHaveProperty('notes');
      expect(entry).toHaveProperty('health_issue_id');
      expect(entry).toHaveProperty('remind_days_before');
      expect(entry).toHaveProperty('status');
      expect(entry).toHaveProperty('completed_at');
      expect(entry).toHaveProperty('created_at');
      expect(entry).toHaveProperty('updated_at');
    });

    it('returns start_date and next_due_date as date-only strings', async () => {
      const res = await request(app)
        .get('/api/health-entries')
        .set('Authorization', `Bearer ${token}`);
      const entry = res.body[0];
      expect(entry.start_date).toBe('2025-01-01');
      expect(entry.next_due_date).toBe('2026-01-01');
      expect(entry.start_date).not.toMatch(/T/);
      expect(entry.next_due_date).not.toMatch(/T/);
    });

    it('filters by pet_id query param', async () => {
      queryLog = [];
      const res = await request(app)
        .get('/api/health-entries?pet_id=pet-1')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      const listQuery = queryLog.find((q) => q.sql.includes('SELECT he.*') && q.sql.includes('he.pet_id = $1'));
      expect(listQuery.params).toContain('pet-1');
      queryLog = null;
    });
  });

  describe('GET /api/health-entries/export (CSV)', () => {
    it('returns CSV with correct content type', async () => {
      const res = await request(app)
        .get('/api/health-entries/export')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
    });

    it('CSV has header row', async () => {
      const res = await request(app)
        .get('/api/health-entries/export')
        .set('Authorization', `Bearer ${token}`);
      const lines = res.text.split('\n');
      expect(lines[0]).toBe('id,pet_name,name,type,dosage,frequency,start_date,next_due_date,completed_on,recurrence_anchor,notes');
    });

    it('escapes commas/quotes and neutralizes formula injection', async () => {
      const pool = {
        query: async (sql) => {
          const existence = stubAccountExistenceQuery(sql);
          if (existence) return existence;
          if (sql.includes('AS is_owner')) return { rows: [{ id: makeHealthRow().pet_id, is_owner: true }] };
          return {
            rows: [makeHealthRow({
              name: 'Med, "special"',
              notes: '=cmd|/c calc',
            })],
          };
        },
        end: async () => {},
      };
      const a = createApp(pool);
      const res = await request(a)
        .get('/api/health-entries/export')
        .set('Authorization', `Bearer ${token}`);
      // Comma/quote field is wrapped in quotes with doubled inner quotes.
      expect(res.text).toContain('"Med, ""special"""');
      // Formula-trigger cell is prefixed with a single quote so spreadsheets
      // don't execute it.
      expect(res.text).toContain("'=cmd|/c calc");
    });

    it('serializes calendar date columns as YYYY-MM-DD', async () => {
      const pool = {
        query: async (sql) => {
          const existence = stubAccountExistenceQuery(sql);
          if (existence) return existence;
          return {
            rows: [makeHealthRow({
              start_date: new Date('2025-01-01T00:00:00.000Z'),
              next_due_date: new Date('2026-02-01T00:00:00.000Z'),
              completed_on: null,
            })],
          };
        },
        end: async () => {},
      };
      const a = createApp(pool);
      const res = await request(a)
        .get('/api/health-entries/export')
        .set('Authorization', `Bearer ${token}`);
      const dataLine = res.text.split('\n')[1];
      expect(dataLine).toContain('2025-01-01');
      expect(dataLine).toContain('2026-02-01');
      expect(dataLine).not.toMatch(/T\d{2}:/);
    });
  });

  describe('GET /api/health-entries/:id', () => {
    it('returns a single health entry', async () => {
      const res = await request(app)
        .get('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body).toHaveProperty('id', 'he-1');
      expect(res.body).toHaveProperty('name');
      expect(res.body).toHaveProperty('pet_name');
    });

    it('returns 404 for nonexistent entry', async () => {
      const res = await request(app)
        .get('/api/health-entries/nonexistent')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
      expect(res.body).toHaveProperty('error', 'Entry not found');
    });

    it('returns null care_family when uncategorised in the database', async () => {
      const pool = createTransactionalMockPool(async (sql, params) => {
        const existence = stubAccountExistenceQuery(sql);
        if (existence) return existence;
        const access = handlePetAccessQuery(sql, params, { userId, ownedPetIds: ['pet-1'] });
        if (access) return access;
        const manageEntry = handleManageEntryQuery(sql, params, { tableName: 'care_items he' });
        if (manageEntry) return manageEntry;
        const occurrenceStub = stubCareOccurrenceEngineQueries(sql);
        if (occurrenceStub) return occurrenceStub;
        if (sql.includes('SELECT he.*') && sql.includes('WHERE he.id')) {
          return {
            rows: [makeHealthRow({
              id: params[0],
              type: 'other',
              care_family: null,
            })],
          };
        }
        return { rows: [] };
      });
      const a = createApp(pool);
      const res = await request(a)
        .get('/api/health-entries/he-null-family')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.care_family).toBeNull();
    });

    it('maps legacy family_event and procedure types to other on read', async () => {
      for (const legacyType of ['family_event', 'procedure']) {
        const pool = createTransactionalMockPool(async (sql, params) => {
          const existence = stubAccountExistenceQuery(sql);
          if (existence) return existence;
          const access = handlePetAccessQuery(sql, params, { userId, ownedPetIds: ['pet-1'] });
          if (access) return access;
          const manageEntry = handleManageEntryQuery(sql, params, { tableName: 'care_items he' });
          if (manageEntry) return manageEntry;
          const occurrenceStub = stubCareOccurrenceEngineQueries(sql);
          if (occurrenceStub) return occurrenceStub;
          if (sql.includes('SELECT he.*') && sql.includes('WHERE he.id')) {
            return { rows: [makeHealthRow({ id: params[0], type: legacyType })] };
          }
          return { rows: [] };
        });
        const a = createApp(pool);
        const res = await request(a)
          .get('/api/health-entries/he-legacy')
          .set('Authorization', `Bearer ${token}`);
        expect(res.statusCode).toBe(200);
        expect(res.body).toHaveProperty('type', 'other');
      }
    });
  });

  describe('POST /api/health-entries (create)', () => {
    it('creates a health entry with all fields', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Flea Treatment',
        dosage: '0.5ml',
        frequency: 'monthly',
        frequency_days: 30,
        frequency_interval: 1,
        start_date: '2025-06-01',
        next_due_date: '2025-07-01',
        notes: 'Apply topically',
        health_issue_id: 'issue-1',
        remind_days_before: 3,
        status: 'active',
        care_family: 'parasite_prevention',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      expect(res.body).toHaveProperty('name', 'Flea Treatment');
      expect(res.body).toHaveProperty('type', 'preventive');
      expect(res.body).toHaveProperty('care_setting', 'home');
      expect(res.body).toHaveProperty('care_planning', 'planned');
      expect(res.body).toHaveProperty('care_importance', 'essential');
      expect(res.body).toHaveProperty('dosage', '0.5ml');
      expect(res.body).toHaveProperty('frequency', 'monthly');
      expect(res.body).toHaveProperty('status', 'active');
      expect(res.body.recurrence_anchor).toBe('from_completion');
      const insertParams = queryLog.find(q => q.sql.includes('INSERT INTO care_items')).params;
      expect(insertParams[4]).toBe('preventive');
      expect(insertParams[12]).toBe('from_completion');
      expect(insertParams[25]).toBe('1.0.0');
    });

    it('defaults medication care_family to a fixed schedule when anchor omitted (D-CSM-020)', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Daily tablet',
        frequency: 'daily',
        next_due_date: '2025-07-01',
        care_family: 'medication',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      expect(res.body.recurrence_anchor).toBe('from_due_date');
    });

    it('persists care_blocks and syncs dosage for medication product dose', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Metacam',
        frequency: 'daily',
        next_due_date: '2025-07-01',
        care_family: 'medication',
        care_blocks: {
          product_dose: {
            product_name: 'Meloxicam',
            dose_amount: '1',
            dose_unit: 'tablet',
          },
        },
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      expect(res.body.dosage).toBe('1 tablet');
      expect(res.body.care_blocks.product_dose.product_name).toBe('Meloxicam');
    });

    it('exposes legacy dosage as product dose on read for medication', async () => {
      const pool = createTransactionalMockPool(async (sql, params) => {
        const existence = stubAccountExistenceQuery(sql);
        if (existence) return existence;
        const access = handlePetAccessQuery(sql, params, { userId, ownedPetIds: ['pet-1'] });
        if (access) return access;
        const manageEntry = handleManageEntryQuery(sql, params, { tableName: 'care_items he' });
        if (manageEntry) return manageEntry;
        const occurrenceStub = stubCareOccurrenceEngineQueries(sql);
        if (occurrenceStub) return occurrenceStub;
        if (sql.includes('SELECT he.*') && sql.includes('WHERE he.id')) {
          return {
            rows: [makeHealthRow({
              id: params[0],
              care_family: 'medication',
              dosage: '2 ml',
              care_blocks: {},
            })],
          };
        }
        return { rows: [] };
      });
      const a = createApp(pool);
      const res = await request(a)
        .get('/api/health-entries/he-med')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.care_blocks.product_dose.dose_amount).toBe('2 ml');
    });

    it('derives type vet_visit from wellness_review family and defaults frequency to once', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Simple',
        next_due_date: '2025-01-01',
        care_family: 'wellness_review',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      const insertParams = queryLog.find(q => q.sql.includes('INSERT INTO care_items')).params;
      expect(insertParams[4]).toBe('vet_visit');
      expect(insertParams[6]).toBe('once');
      expect(insertParams[10]).toBe('2025-01-01');
      expect(insertParams[19]).toBe('wellness_review');
      expect(insertParams[20]).toBe('vet');
      expect(res.body.care_family).toBe('wellness_review');
      expect(res.body.type).toBe('vet_visit');
    });

    it('rejects one-off create without care_family', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Mystery visit',
        frequency: 'once',
        next_due_date: '2025-03-01',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/care_family is required/i);
    });

    it('accepts one-off create with explicit care_family', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Grooming visit',
        frequency: 'once',
        next_due_date: '2025-03-01',
        care_family: 'grooming',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      expect(res.body.care_family).toBe('grooming');
    });

    it('normalizes legacy ISO timestamp inputs to date-only for storage', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Legacy',
        next_due_date: '2026-06-30T09:00:00.000Z',
        start_date: '2026-06-30T00:00:00.000Z',
        care_family: 'wellness_review',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      const insertParams = queryLog.find(q => q.sql.includes('INSERT INTO care_items')).params;
      expect(insertParams[9]).toBe('2026-06-30');
      expect(insertParams[10]).toBe('2026-06-30');
      const occurrenceDates = queryLog
        .filter((q) => q.sql.includes('INSERT INTO care_occurrences') && q.params[1] === res.body.id)
        .map((q) => q.params[2]);
      expect(occurrenceDates).toContain('2026-06-30');
    });

    it('accepts camelCase field aliases', async () => {
      const entry = {
        petId: 'pet-2',
        name: 'Test',
        startDate: '2025-01-01',
        nextDueDate: '2025-02-01',
        healthIssueId: 'hi-1',
        careFamily: 'wellness_review',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      const insertParams = queryLog.find(q => q.sql.includes('INSERT INTO care_items')).params;
      expect(insertParams[1]).toBe('pet-2');
      expect(insertParams[9]).toBe('2025-01-01');
      expect(insertParams[10]).toBe('2025-02-01');
      expect(insertParams[15]).toBe('hi-1');
    });

    it('returns 403 when the pet belongs to another user', async () => {
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send({ pet_id: 'pet-notmine', name: 'Sneaky' });
      expect(res.statusCode).toBe(403);
    });

    it('returns 403 when no pet_id is provided', async () => {
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Orphan' });
      expect(res.statusCode).toBe(403);
    });

    it('derives other type from grooming family on create', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Grooming',
        next_due_date: '2025-01-01',
        care_family: 'grooming',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      expect(res.body).toHaveProperty('type', 'other');
      expect(res.body).toHaveProperty('care_setting', 'other');
    });

    it('rejects recurring create without care_family', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Weekly weigh-in',
        frequency: 'weekly',
        next_due_date: '2025-07-01',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/care_family is required/i);
    });

    it('accepts recurring create with explicit care_family', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Weekly weigh-in',
        frequency: 'weekly',
        next_due_date: '2025-07-01',
        care_family: 'weight_monitoring',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      const insertParams = queryLog.find((q) => q.sql.includes('INSERT INTO care_items')).params;
      expect(insertParams[19]).toBe('weight_monitoring');
    });

    it('rejects client-sent type on create', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Legacy care',
        type: 'vet_visit',
        next_due_date: '2025-01-01',
        care_family: 'wellness_review',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/server-derived/i);
    });

    it('rejects unplanned recurring create', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Impossible',
        care_family: 'grooming',
        care_planning: 'unplanned',
        frequency: 'weekly',
        completed_on: '2025-01-01',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/unplanned entries cannot recur/i);
    });

    it('accepts unplanned record create with completed_on', async () => {
      const entry = {
        pet_id: 'pet-1',
        name: 'Emergency vet',
        care_family: 'wellness_review',
        care_planning: 'unplanned',
        frequency: 'once',
        completed_on: '2025-01-15',
      };
      const res = await request(app)
        .post('/api/health-entries')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(201);
      expect(res.body.care_planning).toBe('unplanned');
      expect(res.body.completed_on).toBe('2025-01-15');
      expect(res.body.remind_days_before).toBe(0);
    });
  });

  describe('PUT /api/health-entries/:id (update)', () => {
    const versionOf = async (id) => (await request(app)
      .get(`/api/health-entries/${id}`)
      .set('Authorization', `Bearer ${token}`)).body.version;

    it('updates a health entry', async () => {
      const entry = {
        name: 'Updated',
        dosage: '2ml',
        frequency: 'daily',
        next_due_date: '2026-01-01',
        care_family: 'medication',
        version: await versionOf('he-1'),
      };
      const res = await request(app)
        .put('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`)
        .send(entry);
      expect(res.statusCode).toBe(200);
      expect(res.body).toHaveProperty('name');
    });

    it('returns 404 for nonexistent entry', async () => {
      const res = await request(app)
        .put('/api/health-entries/nonexistent')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Nope', next_due_date: '2026-01-01' });
      expect(res.statusCode).toBe(404);
      expect(res.body).toHaveProperty('error', 'Entry not found');
    });

    it('checks pet access before update', async () => {
      const version = await versionOf('he-1');
      await request(app)
        .put('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Test', next_due_date: '2026-01-01', version });
      const accessQuery = queryLog.find(
        (q) => q.sql.includes('SELECT pet_id FROM care_items') || (q.sql.includes('SELECT 1 FROM care_items he') && q.sql.includes('JOIN pets p')),
      );
      const updateQuery = queryLog.find(q => q.sql.includes('UPDATE care_items SET name'));
      expect(accessQuery).toBeDefined();
      expect(updateQuery.params[updateQuery.params.length - 1]).toBe('he-1');
    });

    it('rejects client-sent type on update', async () => {
      const res = await request(app)
        .put('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`)
        .send({ version: 'any', name: 'Legacy', type: 'medication', next_due_date: '2026-01-01', care_family: 'medication' });
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/server-derived/i);
    });

    it('updates an uncategorised one-off entry without supplying care_family', async () => {
      const res = await request(app)
        .put('/api/health-entries/he-uncat')
        .set('Authorization', `Bearer ${token}`)
        .send({
          version: await versionOf('he-uncat'),
          name: 'Still uncategorised',
          frequency: 'once',
          next_due_date: '2026-02-01',
        });
      expect(res.statusCode).toBe(200);
      expect(res.body.care_family).toBeNull();
    });
  });

  describe('PATCH /api/health-entries/:id (partial save)', () => {
    const patch = (id, body) => request(app)
      .patch(`/api/health-entries/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
    const versionsOf = async (id) => (await request(app)
      .get(`/api/health-entries/${id}`)
      .set('Authorization', `Bearer ${token}`)).body.field_versions;

    it('writes only the fields that were sent', async () => {
      const field_versions = await versionsOf('he-1');
      queryLog = [];
      const res = await patch('he-1', { fields: { notes: '' }, field_versions });
      expect(res.statusCode).toBe(200);
      const writes = queryLog.filter((q) => q.sql.includes('SET notes'));
      expect(writes).toHaveLength(1);
      expect(writes[0].sql).toMatch(/SET notes = \$1, updated_at = NOW\(\) WHERE id = \$2/);
      expect(writes[0].params).toEqual(['', 'he-1']);
    });

    it('refuses a field that changed since it was read, and writes nothing', async () => {
      const field_versions = { ...await versionsOf('he-1'), name: 'older' };
      queryLog = [];
      const res = await patch('he-1', { fields: { name: 'Mine', notes: 'Mine' }, field_versions });
      expect(res.statusCode).toBe(409);
      expect(res.body).toMatchObject({ code: 'fields_changed', fields: ['name'] });
      expect(queryLog.filter((q) => /SET (name|notes)/.test(q.sql))).toEqual([]);
    });

    it.each([
      ['no fields', {}, 400, 'fields_required'],
      ['a schedule field', { fields: { frequency: 'daily' } }, 400, 'unsupported_field'],
      ['no version for the field', { fields: { name: 'Mine' } }, 409, 'version_required'],
      ['an empty name', { fields: { name: ' ' }, field_versions: { name: 'v' } }, 400, 'name_required'],
      ['a reminder that is not a number of days', {
        fields: { remind_days_before: -1 }, field_versions: { remind_days_before: 'v' },
      }, 400, 'invalid_reminder'],
    ])('refuses %s', async (_name, body, status, code) => {
      const res = await patch('he-1', body);
      expect([res.statusCode, res.body.code]).toEqual([status, code]);
    });

    it('returns 404 for an item the person cannot reach, and 401 when signed out', async () => {
      expect((await patch('nonexistent', { fields: { name: 'x' } })).statusCode).toBe(404);
      expect((await request(app).patch('/api/health-entries/he-1').send({})).statusCode).toBe(401);
    });
  });

  describe('PATCH /api/health-entries/:id/settings', () => {
    const settings = (id, body, query = '') => request(app)
      .patch(`/api/health-entries/${id}/settings${query}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
    const versionOf = async (id) => (await request(app)
      .get(`/api/health-entries/${id}`)
      .set('Authorization', `Bearer ${token}`)).body.version;

    it('saves the item with the changed settings', async () => {
      const version = await versionOf('he-1');
      const res = await settings('he-1', { fields: { care_importance: 'essential' }, version });
      expect(res.statusCode).toBe(200);
      expect(res.body).toHaveProperty('id', 'he-1');
    });

    it('answers a preview with the effect and its version', async () => {
      const version = await versionOf('he-1');
      const res = await settings('he-1', { fields: { frequency: 'daily' }, version }, '?preview=true');
      expect(res.statusCode).toBe(200);
      expect(res.body).toMatchObject({ version, preview_token: expect.any(String), closes_care: false });
    });

    it.each([
      ['a stale version', { fields: { frequency: 'daily' }, version: 'older' }, 409, 'care_item_changed'],
      ['no version', { fields: { frequency: 'daily' } }, 409, 'version_required'],
      ['a field with its own save', { fields: { name: 'x' }, version: 'v' }, 400, 'unsupported_field'],
    ])('refuses %s', async (_name, body, status, code) => {
      const res = await settings('he-1', body);
      expect([res.statusCode, res.body.code]).toEqual([status, code]);
    });

    it('returns 404 for an item the person cannot reach, and 401 when signed out', async () => {
      expect((await settings('nonexistent', { fields: { frequency: 'daily' }, version: 'v' })).statusCode).toBe(404);
      expect((await request(app).patch('/api/health-entries/he-1/settings').send({})).statusCode).toBe(401);
    });
  });

  describe('PUT /api/health-entries/:id without a current version', () => {
    it.each([
      [{}, 'version_required'],
      [{ version: 'older' }, 'care_item_changed'],
    ])('refuses %j and writes nothing', async (extra, code) => {
      queryLog = [];
      const res = await request(app)
        .put('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Mine', next_due_date: '2026-01-01', ...extra });
      expect([res.statusCode, res.body.code]).toEqual([409, code]);
      expect(queryLog.filter((q) => q.sql.includes('SET name'))).toEqual([]);
    });
  });

  describe('DELETE /api/health-entries/:id', () => {
    it('deletes a health entry', async () => {
      const res = await request(app)
        .delete('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body).toHaveProperty('deleted', true);
    });

    it('scopes delete by entry id', async () => {
      await request(app)
        .delete('/api/health-entries/he-1')
        .set('Authorization', `Bearer ${token}`);
      expect(lastQuery.sql).toContain('DELETE FROM care_items WHERE id = $1');
      expect(lastQuery.params[0]).toBe('he-1');
    });
  });

  // mark-taken, undo-complete, close and reopen run through the occurrence
  // engine in one transaction; they are covered against PostgreSQL in
  // test/db/careOccurrences.integration.test.js.
  describe('GET /api/health-entries/:id/history', () => {
    it('returns 401 without token', async () => {
      const res = await request(app).get('/api/health-entries/he-1/history');
      expect(res.statusCode).toBe(401);
    });

    it('returns history array with mapped fields', async () => {
      const res = await request(app)
        .get('/api/health-entries/he-1/history')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body[0]).toHaveProperty('id');
      expect(res.body[0]).toHaveProperty('health_entry_id');
      expect(res.body[0]).toHaveProperty('status');
      expect(res.body[0]).toHaveProperty('notes');
      expect(res.body[0]).toHaveProperty('changed_at');
    });

    it('returns 404 when the entry belongs to another user (IDOR)', async () => {
      const res = await request(app)
        .get('/api/health-entries/he-notmine/history')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
    });
  });

  describe('GET /api/health-entries/:id/photos', () => {
    it('returns 401 without token', async () => {
      const res = await request(app).get('/api/health-entries/he-1/photos');
      expect(res.statusCode).toBe(401);
    });

    it('returns photos array', async () => {
      const res = await request(app)
        .get('/api/health-entries/he-1/photos')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body[0]).toHaveProperty('id');
      expect(res.body[0]).toHaveProperty('health_entry_id');
      expect(res.body[0]).toHaveProperty('url');
      expect(res.body[0]).toHaveProperty('created_at');
    });

    it('returns 404 when the entry belongs to another user (IDOR)', async () => {
      const res = await request(app)
        .get('/api/health-entries/he-notmine/photos')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
    });
  });

  describe('POST /api/health-entries/:id/photos', () => {
    it('returns 401 without token', async () => {
      const res = await request(app)
        .post('/api/health-entries/he-1/photos')
        .send({ url: '/uploads/test.jpg' });
      expect(res.statusCode).toBe(401);
    });

    it('creates a photo record', async () => {
      const res = await request(app)
        .post('/api/health-entries/he-1/photos')
        .set('Authorization', `Bearer ${token}`)
        .send({ url: '/uploads/test.jpg' });
      expect(res.statusCode).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body).toHaveProperty('health_entry_id');
      expect(res.body).toHaveProperty('url');
    });

    it.each([
      ['JPG', 'document.jpg', 'image/jpeg'],
      ['PNG', 'document.png', 'image/png'],
      ['PDF', 'document.pdf', 'application/pdf'],
    ])('accepts %s document uploads up to 2 MB', async (_label, filename, contentType) => {
      const res = await request(app)
        .post('/api/health-entries/he-1/photos')
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.from('document'), { filename, contentType });
      expect(res.statusCode).toBe(201);
      expect(res.body.url).toMatch(
        /^\/api\/health-files\/[0-9a-f-]{36}$/
      );
    });

    it('rejects unsupported document formats', async () => {
      const res = await request(app)
        .post('/api/health-entries/he-1/photos')
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.from('document'), {
          filename: 'document.txt',
          contentType: 'text/plain',
        });
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toBe('Only JPG, PNG, and PDF documents are allowed');
    });

    it('rejects documents larger than 2 MB', async () => {
      const res = await request(app)
        .post('/api/health-entries/he-1/photos')
        .set('Authorization', `Bearer ${token}`)
        .attach('photo', Buffer.alloc(2 * 1024 * 1024 + 1), {
          filename: 'document.pdf',
          contentType: 'application/pdf',
        });
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toBe('Document must be 2 MB or smaller');
    });

    it('returns 404 when the entry belongs to another user (IDOR)', async () => {
      const res = await request(app)
        .post('/api/health-entries/he-notmine/photos')
        .set('Authorization', `Bearer ${token}`)
        .send({ url: '/uploads/test.jpg' });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('DELETE /api/health-entries/:entryId/photos/:photoId', () => {
    it('returns 401 without token', async () => {
      const res = await request(app)
        .delete('/api/health-entries/he-1/photos/photo-1');
      expect(res.statusCode).toBe(401);
    });

    it('deletes a photo', async () => {
      const res = await request(app)
        .delete('/api/health-entries/he-1/photos/photo-1')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body).toHaveProperty('deleted', true);
    });

    it('returns 404 when the entry belongs to another user (IDOR)', async () => {
      const res = await request(app)
        .delete('/api/health-entries/he-notmine/photos/photo-1')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
    });
  });
});
