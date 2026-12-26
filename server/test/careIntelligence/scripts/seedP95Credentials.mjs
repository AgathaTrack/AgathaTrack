#!/usr/bin/env node
/** Emit JWT + pet id for p95 measurement (stdout JSON). */
import { createDbPool } from '../../db/helpers/careHarness.js';
import { seedPet } from '../../db/helpers/careEligibilityFixtures.js';

const pool = createDbPool();
try {
  const owner = await seedPet(pool);
  console.log(JSON.stringify({ token: owner.token, petId: owner.petId }));
} finally {
  await pool.end();
}