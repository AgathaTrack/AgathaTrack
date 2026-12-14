import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../bin/server.js';
import { handlePetAccessQuery } from '../helpers/petAccessMocks.js';
import { createTransactionalMockPool } from '../helpers/transactionMockPool.js';
import { evaluateWeightSafeguard } from '../../routes/careIntelligence/weightSafeguardEvaluator.js';
import { weightContextFromPetRow } from '../../lib/careIntelligence/provenance.js';
import {
  evidenceFingerprint,
  magnitudeBucket,
  MAGNITUDE_BUCKET_SIZE,
  REACTIVATION_BUCKET_HYSTERESIS,
  safeguardToMap,
  shouldResurfaceDismissedWeightSafeguard,
} from '../../routes/careIntelligence/safeguardsService.js';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';
const userId = 'test-user-id';
const token = jwt.sign({ id: userId, email: 'test@example.com' }, JWT_SECRET, { expiresIn: '1h' });

const decliningSeries = [
  { date: '2026-01-01', weight: 6.0, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-01-20', weight: 5.7, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-02-10', weight: 5.3, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-03-01', weight: 5.0, unit: 'kg', measurement_source: 'guardian' },
];

describe('weightSafeguardEvaluator', () => {
  it('surfaces weight trend down safeguard when review relevant', () => {
    const result = evaluateWeightSafeguard({
      pet: { id: 'pet-1', species: 'dog', date_of_birth: '2018-01-01' },
      measurements: decliningSeries,
      weightContext: {
        management_context: 'none',
        reference_authority: null,
        reference_value: null,
      },
    });
    expect(result).not.toBeNull();
    expect(result.safeguard_type).toBe('weight_trend_down');
    expect(result.copy_key).toBe('careSafeguardWeightTrendDown');
  });

  it('does not surface when management context explains change', () => {
    const result = evaluateWeightSafeguard({
      pet: { id: 'pet-1', date_of_birth: '2018-01-01' },
      measurements: decliningSeries,
      weightContext: {
        management_context: 'vet_managed',
        reference_authority: 'vet_target',
        reference_value: 5.0,
      },
    });
    expect(result).toBeNull();
  });

  it('does not surface with insufficient measurements', () => {
    const result = evaluateWeightSafeguard({
      pet: { id: 'pet-1', date_of_birth: '2018-01-01' },
      measurements: decliningSeries.slice(0, 1),
      weightContext: { management_context: 'none' },
    });
    expect(result).toBeNull();
  });

  it('suppresses when management context is set via pet row (production path)', () => {
    const petRow = {
      id: 'pet-1',
      date_of_birth: '2018-01-01',
      weight_reference_value: 5.0,
      weight_reference_authority: 'vet_target',
      weight_management_context: 'vet_managed',
    };
    const weightContext = weightContextFromPetRow(petRow);
    expect(weightContext.management_context).toBe('vet_managed');
    const result = evaluateWeightSafeguard({
      pet: petRow,
      measurements: decliningSeries,
      weightContext,
    });
    expect(result).toBeNull();
  });
});

describe('safeguardToMap', () => {
  it('maps row to API shape', () => {
    const mapped = safeguardToMap({
      id: 'sg-1',
      pet_id: 'pet-1',
      safeguard_type: 'weight_trend_down',
      safeguard_key: 'weight_trend_down:pet-1',
      status: 'active',
      policy_version: '1.0.0',
      copy_key: 'careSafeguardWeightTrendDown',
      evidence_json: { measurement_count: 4 },
      dismissed_at: null,
      created_at: '2026-09-09T00:00:00Z',
      updated_at: '2026-09-09T00:00:00Z',
    });
    expect(mapped.evidence.measurement_count).toBe(4);
    expect(mapped.status).toBe('active');
  });
});

describe('evidenceFingerprint', () => {
  it('is stable for equivalent evidence', () => {
    const a = evidenceFingerprint({
      measurement_count: 4,
      direction: 'down',
      classification: 'unexplained_material',
    });
    const b = evidenceFingerprint({
      measurement_count: 4,
      direction: 'down',
      classification: 'unexplained_material',
      reasons: ['extra'],
    });
    expect(a).toBe(b);
  });

  it('differs when delta_pct crosses a magnitude bucket boundary', () => {
    const base = { measurement_count: 4, direction: 'down', classification: 'unexplained_material' };
    // -5% and -10% land in adjacent buckets (−1 and −2).
    expect(evidenceFingerprint({ ...base, delta_pct: -0.05 }))
      .not.toBe(evidenceFingerprint({ ...base, delta_pct: -0.1 }));
  });

  it('does NOT flap across a bucket edge: deltas within the same 5% band share a fingerprint', () => {
    // 24.9% ↔ 25.1% of a 5% band edge both round into the same bucket — the
    // boundary-flapping risk the bucketing guards against.
    const base = { measurement_count: 4, direction: 'down', classification: 'unexplained_material' };
    const justBelow = evidenceFingerprint({ ...base, delta_pct: -0.249 });
    const justAbove = evidenceFingerprint({ ...base, delta_pct: -0.251 });
    expect(justBelow).toBe(justAbove);
  });

  it('is immune to IEEE-754 jitter near a bucket edge', () => {
    // -0.05 expressed with float tail wobble must not shift the bucket/fingerprint.
    const base = { measurement_count: 4, direction: 'down', classification: 'unexplained_material' };
    expect(evidenceFingerprint({ ...base, delta_pct: -0.05000000001 }))
      .toBe(evidenceFingerprint({ ...base, delta_pct: -0.04999999999 }));
  });
});

describe('magnitudeBucket', () => {
  it('rounds delta_pct to 0.1pp then buckets into 5% bands', () => {
    const base = { measurement_count: 4, direction: 'down', classification: 'unexplained_material' };
    expect(magnitudeBucket({ ...base, delta_pct: -0.05 })).toBe(-1);
    expect(magnitudeBucket({ ...base, delta_pct: -0.1 })).toBe(-2);
    expect(magnitudeBucket({ ...base, delta_pct: -0.15 })).toBe(-3);
    expect(magnitudeBucket({ ...base, delta_pct: 0.05 })).toBe(1);
  });

  it('collapses values on either side of a band edge into one bucket (no flapping)', () => {
    const base = { measurement_count: 4, direction: 'down', classification: 'unexplained_material' };
    expect(magnitudeBucket({ ...base, delta_pct: -0.049 })).toBe(-1);
    expect(magnitudeBucket({ ...base, delta_pct: -0.051 })).toBe(-1);
    expect(magnitudeBucket({ ...base, delta_pct: -0.249 })).toBe(-5);
    expect(magnitudeBucket({ ...base, delta_pct: -0.251 })).toBe(-5);
  });

  it('returns null when delta_pct is absent or non-finite', () => {
    expect(magnitudeBucket({ measurement_count: 4 })).toBeNull();
    expect(magnitudeBucket({ measurement_count: 4, delta_pct: Number.NaN })).toBeNull();
    expect(magnitudeBucket({ measurement_count: 4, delta_pct: null })).toBeNull();
  });

  it('exposes the bucket size and reactivation hysteresis constants', () => {
    expect(MAGNITUDE_BUCKET_SIZE).toBe(0.05);
    expect(REACTIVATION_BUCKET_HYSTERESIS).toBe(2);
  });
});

describe('safeguard reactivation hysteresis', () => {
  it('requires a worsening of >=2 buckets to resurface a dismissed safeguard', () => {
    const dismissedBucket = magnitudeBucket({ delta_pct: -0.05 });
    const candidateBucket = magnitudeBucket({ delta_pct: -0.07 });
    expect(
      shouldResurfaceDismissedWeightSafeguard(dismissedBucket, candidateBucket),
    ).toBe(false);
    const worsenedBucket = magnitudeBucket({ delta_pct: -0.15 });
    expect(
      shouldResurfaceDismissedWeightSafeguard(dismissedBucket, worsenedBucket),
    ).toBe(true);
  });

  it('does not treat recovery as worsening for weight decline safeguards', () => {
    const dismissedBucket = magnitudeBucket({ delta_pct: -0.25 });
    const improvedBucket = magnitudeBucket({ delta_pct: -0.15 });
    expect(
      shouldResurfaceDismissedWeightSafeguard(dismissedBucket, improvedBucket),
    ).toBe(false);
  });

  it('allows legacy dismissed rows without stored magnitude buckets to resurface on fingerprint change', () => {
    expect(shouldResurfaceDismissedWeightSafeguard(null, -3)).toBe(true);
    expect(shouldResurfaceDismissedWeightSafeguard(-3, null)).toBe(true);
  });
});

describe('Care safeguards API', () => {
  let app;
  let safeguards;
  let weightEntries;
  let pets;
  let auditEvents;

  beforeAll(() => {
    safeguards = [];
    auditEvents = [];
    weightEntries = [];
    pets = [{
      id: 'pet-1',
      species: 'Dog',
      date_of_birth: '2018-01-01',
      weight_management_context: 'none',
      weight_reference_authority: null,
      weight_reference_value: null,
    }];

    const mockPool = createTransactionalMockPool(async (sql, params) => {
        const access = handlePetAccessQuery(sql, params, {
          userId,
          ownedPetIds: ['pet-1'],
        });
        if (access) return access;

        if (sql.includes('SELECT * FROM pets WHERE id = $1 FOR UPDATE')) {
          const pet = pets.find((p) => p.id === params[0]);
          return { rows: pet ? [pet] : [] };
        }

        if (sql.includes('FROM pets p') && sql.includes('WHERE p.id')) {
          const pet = pets.find((p) => p.id === params[0]);
          return { rows: pet ? [pet] : [] };
        }

        if (sql.includes('UPDATE welfare_suggestions')
          || sql.includes('UPDATE care_recommendations')
          || sql.includes('UPDATE notifications')) {
          return { rows: [] };
        }

        if (sql.includes('FROM weight_entries') && sql.includes('WHERE pet_id')) {
          return { rows: weightEntries.filter((w) => w.pet_id === params[0]) };
        }

        if (sql.includes('FROM care_safeguards WHERE pet_id = $1')
          && !sql.includes('DELETE') && !sql.includes('UPDATE')) {
          return { rows: safeguards.filter((s) => s.pet_id === params[0]) };
        }

        if (sql.includes('DELETE FROM care_safeguards')) {
          safeguards = safeguards.filter(
            (s) => !(s.pet_id === params[0] && s.status === 'active'),
          );
          return { rows: [] };
        }

        if (sql.includes('INSERT INTO care_safeguards')) {
          const row = {
            id: params[0],
            pet_id: params[1],
            safeguard_type: params[2],
            safeguard_key: params[3],
            status: 'active',
            policy_version: params[4],
            copy_key: params[5],
            evidence_json: JSON.parse(params[6]),
            dismissed_at: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          const idx = safeguards.findIndex(
            (s) => s.pet_id === row.pet_id && s.safeguard_key === row.safeguard_key,
          );
          if (idx >= 0) {
            safeguards[idx] = { ...safeguards[idx], ...row };
            return { rows: [safeguards[idx]] };
          }
          safeguards.push(row);
          return { rows: [row] };
        }

        if (sql.includes('UPDATE care_safeguards') && sql.includes("status = 'dismissed'")) {
          const idx = safeguards.findIndex(
            (s) => s.id === params[1] && s.pet_id === params[2] && s.status === 'active',
          );
          if (idx < 0) return { rows: [] };
          safeguards[idx] = {
            ...safeguards[idx],
            status: 'dismissed',
            dismissed_at: new Date().toISOString(),
            evidence_json: JSON.parse(params[0]),
          };
          return { rows: [safeguards[idx]] };
        }

        if (sql.includes('UPDATE care_safeguards') && sql.includes('evidence_json = $1')) {
          const idParam = sql.includes('dismissed_at = NULL') ? params[3] : params[3];
          const idx = safeguards.findIndex((s) => s.id === idParam);
          if (idx < 0) return { rows: [] };
          safeguards[idx] = {
            ...safeguards[idx],
            evidence_json: JSON.parse(params[0]),
            policy_version: params[1],
            copy_key: params[2],
            ...(sql.includes("status = 'active'") ? { status: 'active', dismissed_at: null } : {}),
          };
          return { rows: [safeguards[idx]] };
        }

        if (sql.includes('SELECT * FROM care_safeguards')
          && sql.includes("status = 'active'")) {
          const row = safeguards.find(
            (s) => s.id === params[0] && s.pet_id === params[1] && s.status === 'active',
          );
          return { rows: row ? [row] : [] };
        }

        if (sql.includes('INSERT INTO audit_events')) {
          auditEvents.push({
            action: params[3],
            resourceType: params[4],
            resourceId: params[5],
            petId: params[7],
            metadata: params[9],
          });
          return { rows: [{ id: 'audit-1' }] };
        }

        return { rows: [] };
      });

    app = createApp(mockPool);
  });

  beforeEach(() => {
    safeguards = [];
    weightEntries = [
      { pet_id: 'pet-1', weight: 6.0, unit: 'kg', date: '2026-01-01', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 5.7, unit: 'kg', date: '2026-01-20', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 5.3, unit: 'kg', date: '2026-02-10', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 5.0, unit: 'kg', date: '2026-03-01', measurement_source: 'guardian' },
    ];
  });

  it('GET returns active safeguard when weight trend qualifies', async () => {
    const res = await request(app)
      .get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].safeguard_type).toBe('weight_trend_down');
  });

  it('POST dismiss marks safeguard dismissed', async () => {
    const list = await request(app)
      .get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    const safeguardId = list.body[0].id;

    const before = auditEvents.length;
    const dismiss = await request(app)
      .post(`/api/pets/pet-1/care-safeguards/${safeguardId}/dismiss`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(dismiss.status).toBe(200);
    expect(dismiss.body.status).toBe('dismissed');
    expect(auditEvents.length).toBe(before + 1);
    expect(auditEvents[auditEvents.length - 1].action).toBe('care_safeguard.dismissed');
    expect(auditEvents[auditEvents.length - 1].resourceType).toBe('care_safeguard');
    expect(auditEvents[auditEvents.length - 1].petId).toBe('pet-1');

    const after = await request(app)
      .get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    expect(after.body).toHaveLength(0);
  });

  it('does NOT resurface a dismissed safeguard for a sub-hysteresis magnitude wobble', async () => {
    // Original decline ~16.7% (bucket -3). Dismiss, then worsen only slightly to
    // ~18.3% (bucket -4): a 1-bucket change, below REACTIVATION_BUCKET_HYSTERESIS.
    const list = await request(app).get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    await request(app).post(`/api/pets/pet-1/care-safeguards/${list.body[0].id}/dismiss`)
      .set('Authorization', `Bearer ${token}`).send({});

    // Wobble: add one more declining point keeping the trend in an adjacent bucket.
    weightEntries.push({
      pet_id: 'pet-1', weight: 4.9, unit: 'kg', date: '2026-03-20', measurement_source: 'guardian',
    });

    const after = await request(app).get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(200);
    expect(after.body).toHaveLength(0);
  });

  it('resurfaces a dismissed safeguard when the trend worsens by >=2 magnitude buckets', async () => {
    // Original decline ~16.7% (bucket -3). Dismiss, then worsen to ~27% (bucket -5):
    // a 2-bucket change meets REACTIVATION_BUCKET_HYSTERESIS and reactivates.
    const list = await request(app).get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    await request(app).post(`/api/pets/pet-1/care-safeguards/${list.body[0].id}/dismiss`)
      .set('Authorization', `Bearer ${token}`).send({});

    // Worsen materially: extend the monotonic decline well past the 2-bucket bar.
    weightEntries.push(
      { pet_id: 'pet-1', weight: 4.6, unit: 'kg', date: '2026-03-20', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 4.38, unit: 'kg', date: '2026-04-10', measurement_source: 'guardian' },
    );

    const after = await request(app).get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(200);
    expect(after.body).toHaveLength(1);
    expect(after.body[0].status).toBe('active');
  });

  it('deletes the active safeguard when the trend no longer qualifies (no-candidate path)', async () => {
    // Declining series seeds an active safeguard.
    const seeded = await request(app).get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    expect(seeded.body).toHaveLength(1);
    expect(safeguards.filter((s) => s.pet_id === 'pet-1' && s.status === 'active')).toHaveLength(1);

    // Swap to a stable (non-declining) series: evaluateWeightSafeguard returns null,
    // so syncPetSafeguards issues DELETE ... WHERE status = 'active'.
    weightEntries = [
      { pet_id: 'pet-1', weight: 5.0, unit: 'kg', date: '2026-01-01', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 5.0, unit: 'kg', date: '2026-01-20', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 5.0, unit: 'kg', date: '2026-02-10', measurement_source: 'guardian' },
      { pet_id: 'pet-1', weight: 5.0, unit: 'kg', date: '2026-03-01', measurement_source: 'guardian' },
    ];

    const after = await request(app).get('/api/pets/pet-1/care-safeguards')
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(200);
    expect(after.body).toHaveLength(0);
    expect(safeguards.filter((s) => s.pet_id === 'pet-1' && s.status === 'active')).toHaveLength(0);
  });
});
