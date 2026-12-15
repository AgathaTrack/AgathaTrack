import { v4 as uuidv4 } from 'uuid';

import { dateToIsoDate } from './calendarDate.js';
import {
  clearOrgPetHomeHiddenForPet,
  setIndividualGuardianAndCare,
  setOrgGuardianAndCare,
  userIsOrgAdmin,
} from './petCustody.js';
import { createNotification, resolveAdministrativeNotifications, userDisplayName } from './notificationHelper.js';
import { NOTIFICATION_TYPE_PENDING_CUSTODY_TRANSFER_RECEIVED } from './notificationKind.js';
import { closeActivePlacementForPet } from './fosterPlacements.js';

export const TRANSFER_INDIVIDUAL = 'individual_guardianship';
export const TRANSFER_ORG_TO_ORG = 'org_to_org';
export const TRANSFER_RETURN = 'return_to_org';

export async function requestCustodyTransfer(db, {
  petId,
  transferKind,
  requestedByUserId,
  requestingOrgId,
  toUserId = null,
  toOrgId = null,
  notes = '',
}) {
  const petResult = await db.query('SELECT * FROM pets WHERE id = $1', [petId]);
  if (petResult.rows.length === 0) {
    const err = new Error('Pet not found');
    err.statusCode = 404;
    throw err;
  }
  const pet = petResult.rows[0];

  if (transferKind === TRANSFER_ORG_TO_ORG) {
    if (!requestingOrgId || !toOrgId) {
      const err = new Error('to_org_id is required');
      err.statusCode = 400;
      throw err;
    }
    if (String(pet.organization_id) !== String(requestingOrgId)) {
      const err = new Error('Pet is not in this organisation');
      err.statusCode = 400;
      throw err;
    }
    if (!(await findActiveConnection(db, requestingOrgId, toOrgId))) {
      const err = new Error('Organisations must be connected before transfer');
      err.statusCode = 400;
      throw err;
    }
    if (!(await userIsOrgAdmin(db, requestingOrgId, requestedByUserId))) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    }
  } else if (transferKind === TRANSFER_INDIVIDUAL) {
    if (!requestingOrgId || !toUserId) {
      const err = new Error('to_user_id is required');
      err.statusCode = 400;
      throw err;
    }
    if (String(pet.organization_id) !== String(requestingOrgId)) {
      const err = new Error('Pet is not in this organisation');
      err.statusCode = 400;
      throw err;
    }
    if (!(await userIsOrgAdmin(db, requestingOrgId, requestedByUserId))) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    }
  } else if (transferKind === TRANSFER_RETURN) {
    if (!toOrgId) {
      const err = new Error('to_org_id is required');
      err.statusCode = 400;
      throw err;
    }
    const isUserGuardian = !pet.organization_id && String(pet.user_id) === String(requestedByUserId);
    const isOrgGuardian =
      pet.organization_id &&
      (await userIsOrgAdmin(db, pet.organization_id, requestedByUserId));
    if (!isUserGuardian && !isOrgGuardian) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    }
  } else {
    const err = new Error('Invalid transfer kind');
    err.statusCode = 400;
    throw err;
  }

  const pending = await db.query(
    `SELECT 1 FROM custody_transfers WHERE pet_id = $1 AND status = 'pending' LIMIT 1`,
    [petId],
  );
  if (pending.rows.length > 0) {
    const err = new Error('A custody transfer is already pending for this pet');
    err.statusCode = 409;
    throw err;
  }

  const id = uuidv4();
  await db.query(
    `INSERT INTO custody_transfers (
       id, pet_id, transfer_kind, from_org_id, from_user_id,
       to_org_id, to_user_id, requested_by_user_id, requesting_org_id, notes
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      petId,
      transferKind,
      pet.organization_id || null,
      pet.organization_id ? null : pet.user_id,
      toOrgId,
      toUserId,
      requestedByUserId,
      requestingOrgId || pet.organization_id || null,
      notes || '',
    ],
  );

  if (toUserId) {
    const requester = await db.query(
      'SELECT first_name, last_name, email FROM users WHERE id = $1',
      [requestedByUserId],
    );
    await createNotification(db, {
      userId: toUserId,
      petId,
      petName: pet.name,
      title: 'Custody transfer request',
      message: `${userDisplayName(requester.rows[0] || {})} requested a custody transfer for ${pet.name}.`,
      type: NOTIFICATION_TYPE_PENDING_CUSTODY_TRANSFER_RECEIVED,
    });
  }
  if (toOrgId && transferKind !== TRANSFER_RETURN) {
    const admins = await db.query(
      `SELECT user_id FROM organization_users
       WHERE organization_id = $1 AND role IN ('super_admin', 'admin')`,
      [toOrgId],
    );
    for (const row of admins.rows) {
      await createNotification(db, {
        userId: row.user_id,
        petId,
        petName: pet.name,
        title: 'Org custody transfer request',
        message: `A custody transfer for ${pet.name} is awaiting your organisation's approval.`,
        type: NOTIFICATION_TYPE_PENDING_CUSTODY_TRANSFER_RECEIVED,
      });
    }
  }
  if (toOrgId && transferKind === TRANSFER_RETURN) {
    const admins = await db.query(
      `SELECT user_id FROM organization_users
       WHERE organization_id = $1 AND role IN ('super_admin', 'admin')`,
      [toOrgId],
    );
    for (const row of admins.rows) {
      await createNotification(db, {
        userId: row.user_id,
        petId,
        petName: pet.name,
        title: 'Pet return request',
        message: `A return request for ${pet.name} is awaiting your organisation's approval.`,
        type: NOTIFICATION_TYPE_PENDING_CUSTODY_TRANSFER_RECEIVED,
      });
    }
  }

  return { id, transfer_kind: transferKind, status: 'pending' };
}

async function resolveCustodyTransferNotifications(db, transfer) {
  const targets = new Set();
  if (transfer.to_user_id) targets.add(transfer.to_user_id);
  if (transfer.to_org_id) {
    const admins = await db.query(
      `SELECT user_id FROM organization_users
       WHERE organization_id = $1 AND role IN ('super_admin', 'admin')`,
      [transfer.to_org_id],
    );
    for (const row of admins.rows) {
      targets.add(row.user_id);
    }
  }
  for (const userId of targets) {
    await resolveAdministrativeNotifications(db, {
      userId,
      petId: transfer.pet_id,
      type: NOTIFICATION_TYPE_PENDING_CUSTODY_TRANSFER_RECEIVED,
    });
  }
}

export async function acceptCustodyTransfer(db, transferId, acceptingUserId) {
  const tr = await db.query(
    'SELECT * FROM custody_transfers WHERE id = $1 FOR UPDATE',
    [transferId],
  );
  if (tr.rows.length === 0) {
    const err = new Error('Transfer not found');
    err.statusCode = 404;
    throw err;
  }
  const transfer = tr.rows[0];
  if (transfer.status !== 'pending') {
    const err = new Error('Transfer is not pending');
    err.statusCode = 400;
    throw err;
  }

  const petResult = await db.query('SELECT * FROM pets WHERE id = $1', [transfer.pet_id]);
  if (petResult.rows.length === 0) {
    const err = new Error('Pet not found');
    err.statusCode = 404;
    throw err;
  }
  const pet = petResult.rows[0];

  if (transfer.transfer_kind === TRANSFER_INDIVIDUAL) {
    if (String(transfer.to_user_id) !== String(acceptingUserId)) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    }
    await completeIndividualGuardianshipTransfer(db, {
      pet,
      fromOrgId: transfer.from_org_id,
      toUserId: transfer.to_user_id,
      actorUserId: acceptingUserId,
      notes: transfer.notes,
    });
  } else if (transfer.transfer_kind === TRANSFER_ORG_TO_ORG) {
    if (!(await userIsOrgAdmin(db, transfer.to_org_id, acceptingUserId))) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    }
    await completeOrgToOrgTransfer(db, {
      pet,
      fromOrgId: transfer.from_org_id,
      toOrgId: transfer.to_org_id,
      actorUserId: acceptingUserId,
      notes: transfer.notes,
    });
  } else if (transfer.transfer_kind === TRANSFER_RETURN) {
    if (!(await userIsOrgAdmin(db, transfer.to_org_id, acceptingUserId))) {
      const err = new Error('Forbidden');
      err.statusCode = 403;
      throw err;
    }
    await completeReturnToOrg(db, {
      pet,
      toOrgId: transfer.to_org_id,
      actorUserId: acceptingUserId,
    });
  }

  await db.query(
    `UPDATE custody_transfers
     SET status = 'accepted', responded_at = NOW(), responded_by_user_id = $2
     WHERE id = $1`,
    [transferId, acceptingUserId],
  );

  await resolveCustodyTransferNotifications(db, transfer);

  return { accepted: true, pet_id: pet.id };
}

export async function cancelCustodyTransfer(db, transferId, userId, reason = '') {
  const result = await db.query(
    `UPDATE custody_transfers
     SET status = 'cancelled', cancel_reason = $3, responded_at = NOW(), responded_by_user_id = $2
     WHERE id = $1 AND status = 'pending'
     RETURNING *`,
    [transferId, userId, reason],
  );
  if (result.rows.length === 0) {
    const err = new Error('Transfer not found');
    err.statusCode = 404;
    throw err;
  }
  await resolveCustodyTransferNotifications(db, result.rows[0]);
  return result.rows[0];
}

export async function completeIndividualGuardianshipTransfer(db, {
  pet,
  fromOrgId,
  toUserId,
  actorUserId,
  notes = '',
  closePlacements = true,
}) {
  if (closePlacements) {
    await closeActivePlacementForPet(db, pet.id);
  }
  await applyIndividualGuardianshipTransfer(db, {
    pet,
    fromOrgId,
    toUserId,
    actorUserId,
    notes,
  });
}

export async function applyIndividualGuardianshipTransfer(db, {
  pet,
  fromOrgId,
  toUserId,
  actorUserId,
  notes = '',
}) {
  await createOrgPetShadow(db, {
    organizationId: fromOrgId,
    pet,
    transferType: 'adoption',
    transferredToUserId: toUserId,
    actorUserId,
    notes,
  });
  await setIndividualGuardianAndCare(db, pet.id, toUserId);
  const removedAccess = await db.query(
    'DELETE FROM pet_access WHERE pet_id = $1 AND user_id = $2 RETURNING id',
    [pet.id, toUserId],
  );
  if (removedAccess.rows.length > 0) {
    const { archiveActiveSuggestionsIfUserLostPetAccess } = await import(
      './notifications/suggestionInboxAccess.js'
    );
    await archiveActiveSuggestionsIfUserLostPetAccess(db, toUserId, pet.id);
  }
  await clearOrgPetHomeHiddenForPet(db, pet.id);
}

export async function completeOrgToOrgTransfer(db, {
  pet,
  fromOrgId,
  toOrgId,
  actorUserId,
  notes = '',
}) {
  await closeActivePlacementForPet(db, pet.id);
  await createOrgPetShadow(db, {
    organizationId: fromOrgId,
    pet,
    transferType: 'org_to_org',
    transferredToOrgId: toOrgId,
    actorUserId,
    notes,
  });
  await setOrgGuardianAndCare(db, pet.id, toOrgId);
  await clearOrgPetHomeHiddenForPet(db, pet.id);
}

export async function completeReturnToOrg(db, { pet, toOrgId, actorUserId: _actorUserId }) {
  await deleteShadowForPetAndOrg(db, pet.id, toOrgId);
  await setOrgGuardianAndCare(db, pet.id, toOrgId);
  await clearOrgPetHomeHiddenForPet(db, pet.id);
}

function canonicalOrgPair(orgA, orgB) {
  const a = String(orgA);
  const b = String(orgB);
  return a < b ? [a, b] : [b, a];
}

async function findActiveConnection(db, orgA, orgB) {
  const [low, high] = canonicalOrgPair(orgA, orgB);
  const result = await db.query(
    `SELECT * FROM org_connections
     WHERE org_low_id = $1 AND org_high_id = $2 AND status = 'active'
     LIMIT 1`,
    [low, high],
  );
  return result.rows[0] || null;
}

async function buildPetShadowSnapshot(db, petId) {
  const petResult = await db.query('SELECT * FROM pets WHERE id = $1', [petId]);
  if (petResult.rows.length === 0) return null;
  const pet = petResult.rows[0];
  const [health, weight, vets] = await Promise.all([
    db.query(
      'SELECT id, type, name, dosage, frequency, start_date, next_due_date, notes, status FROM care_items WHERE pet_id = $1 ORDER BY created_at',
      [petId],
    ),
    db.query(
      'SELECT id, weight, unit, date, notes, measured_at FROM weight_entries WHERE pet_id = $1 ORDER BY measured_at',
      [petId],
    ),
    pet.vet_id
      ? db.query('SELECT id, name, clinic, phone, email FROM vets WHERE id = $1', [pet.vet_id])
      : Promise.resolve({ rows: [] }),
  ]);
  return {
    pet: {
      id: pet.id,
      name: pet.name,
      species: pet.species,
      breed: pet.breed || '',
      date_of_birth: pet.date_of_birth ? dateToIsoDate(pet.date_of_birth) : null,
      weight: pet.weight,
      gender: pet.gender,
      bio: pet.bio || '',
      insurance: pet.insurance || '',
      chip_id: pet.chip_id || '',
      photo_path: pet.photo_path,
      passed_away: pet.passed_away || false,
    },
    health_entries: health.rows.map((r) => ({
      id: r.id,
      type: r.type,
      name: r.name,
      dosage: r.dosage || '',
      frequency: r.frequency,
      start_date: r.start_date ? dateToIsoDate(r.start_date) : null,
      next_due_date: r.next_due_date ? dateToIsoDate(r.next_due_date) : null,
      notes: r.notes || '',
      status: r.status,
    })),
    weight_entries: weight.rows.map((r) => ({
      id: r.id,
      weight: r.weight,
      unit: r.unit,
      date: r.date ? dateToIsoDate(r.date) : null,
      notes: r.notes || '',
    })),
    vet: vets.rows[0] || null,
    captured_at: new Date().toISOString(),
  };
}

async function createOrgPetShadow(db, {
  organizationId,
  pet,
  transferType,
  transferredToUserId = null,
  transferredToOrgId = null,
  actorUserId,
  notes = '',
}) {
  const snapshot = await buildPetShadowSnapshot(db, pet.id);
  const archiveId = uuidv4();
  const now = new Date();
  await db.query(
    `INSERT INTO archived_pets (
       id, organization_id, user_id, pet_id, pet_name, species,
       transfer_type, transferred_to_user_id, transferred_to_org_id,
       notes, archived_at, created_at, shadow_snapshot, frozen_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$11)`,
    [
      archiveId,
      organizationId,
      actorUserId,
      pet.id,
      pet.name,
      pet.species || '',
      transferType,
      transferredToUserId,
      transferredToOrgId,
      notes || '',
      now,
      JSON.stringify(snapshot || {}),
    ],
  );
  return archiveId;
}

async function deleteShadowForPetAndOrg(db, petId, organizationId) {
  await db.query(
    'DELETE FROM archived_pets WHERE pet_id = $1 AND organization_id = $2',
    [petId, organizationId],
  );
}
