/**
 * Pet list for household members and temporary carers
 * (PEOPLE-CARE-TEAM-R-054, R-055).
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { getPetDetailForUser, listAllAccessiblePets } from '../../lib/pets/petCoreQueryService.js';
import {
  createOwner,
  openStrictHarness,
  removeOwner,
} from './helpers/careHarness.js';

let harness;
let pool;
let owner;
let householdId;
let today;
const people = {};

const joinHousehold = (userId, tier) => pool.query(
  'INSERT INTO household_members (household_id, user_id, access_tier) VALUES ($1, $2, $3)',
  [householdId, userId, tier],
);
const share = (userId, role) => pool.query(
  'INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, $4)',
  [randomUUID(), owner.petId, userId, role],
);
async function temporaryCarer(userId, { from = -1, to = 1 } = {}) {
  const absenceId = randomUUID();
  await pool.query(
    `INSERT INTO planned_absences (id, user_id, starts_on, ends_on)
     VALUES ($1, $2, CURRENT_DATE + $3::int, CURRENT_DATE + $4::int)`,
    [absenceId, owner.userId, from, to],
  );
  await pool.query(
    `INSERT INTO planned_absence_guest_grants
       (id, planned_absence_id, pet_id, grantee_user_id, granted_by_user_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), absenceId, owner.petId, userId, owner.userId],
  );
}

const rowsFor = async (name) => (await listAllAccessiblePets(pool, people[name].userId))
  .filter((pet) => pet.id === owner.petId);

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool, { timeZone: 'UTC' });
  for (const name of ['fullAccess', 'logger', 'temporary', 'expired', 'both', 'stranger']) {
    people[name] = await createOwner(pool);
  }
  householdId = randomUUID();
  await pool.query("INSERT INTO households (id, name) VALUES ($1, 'Home')", [householdId]);
  await pool.query('INSERT INTO household_pets (household_id, pet_id) VALUES ($1, $2)', [householdId, owner.petId]);
  await pool.query("UPDATE pets SET insurance = 'Policy 42' WHERE id = $1", [owner.petId]);
  await joinHousehold(people.fullAccess.userId, 'full_access');
  await joinHousehold(people.logger.userId, 'can_log_care');
  await joinHousehold(people.both.userId, 'full_access');
  await share(people.both.userId, 'carer');
  await temporaryCarer(people.temporary.userId, { to: 3 });
  await temporaryCarer(people.expired.userId, { from: -9, to: -3 });
  const day = await pool.query("SELECT to_char(CURRENT_DATE + 3, 'YYYY-MM-DD') AS d");
  today = day.rows[0].d;
});

afterAll(async () => {
  await pool.query('DELETE FROM households WHERE id = $1', [householdId]);
  for (const person of [...Object.values(people), owner]) await removeOwner(pool, person);
  await pool.end();
});

describe('pet list for household members and temporary carers', () => {
  it('lists the pet for household Full access with the whole profile', async () => {
    const [pet, ...rest] = await rowsFor('fullAccess');
    expect(rest).toHaveLength(0);
    expect(pet).toMatchObject({
      is_shared: true,
      household_access_tier: 'full_access',
      temporary_care_until: null,
      can_manage_care_items: true,
      insurance: 'Policy 42',
    });
  });

  it('lists the pet for household Can log care without private profile fields', async () => {
    const [pet] = await rowsFor('logger');
    expect(pet).toMatchObject({
      is_shared: true,
      household_access_tier: 'can_log_care',
      can_manage_care_items: false,
      insurance: '',
      weight: null,
    });
  });

  it('lists the pet for a temporary carer with the last day of care', async () => {
    const [pet] = await rowsFor('temporary');
    expect(pet).toMatchObject({
      is_shared: true,
      temporary_care_until: today,
      can_manage_care_items: false,
      insurance: '',
    });
    const detail = await getPetDetailForUser(pool, people.temporary.userId, owner.petId);
    expect(detail.pet).toMatchObject({ is_shared: true, insurance: '', temporary_care_until: today });
  });

  it('lists the pet once when a direct share and a household overlap', async () => {
    const rows = await rowsFor('both');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      household_access_tier: 'full_access',
      can_manage_care_items: true,
      insurance: 'Policy 42',
    });
  });

  it('does not list the pet after temporary care ends or without access', async () => {
    expect(await rowsFor('expired')).toHaveLength(0);
    expect(await rowsFor('stranger')).toHaveLength(0);
  });

  it('leaves the owner row unmarked', async () => {
    const [pet] = (await listAllAccessiblePets(pool, owner.userId)).filter((p) => p.id === owner.petId);
    expect(pet).toMatchObject({ is_shared: false, temporary_care_until: null, insurance: 'Policy 42' });
  });
});
