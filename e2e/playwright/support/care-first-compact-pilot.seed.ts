/**
 * Deterministic integrated fixture for Care-first compact pilot (#2982 / #2973).
 */
import { Buffer } from 'node:buffer';

import {
  acceptPetShareInviteByCode,
  createPet,
  createPetShareInvite,
  setMutedPetIds,
  signupUser,
  type TestPet,
  type TestUser,
  uploadPetPhoto,
} from './api';
import {
  closeCareItem,
  createCareItem,
  postpone,
  type CareItem,
  withCareClock,
} from './care-api';
import { TINY_PNG_BASE64, updatePetFields } from '../pages/pet-profile.seed';

export interface CareFirstCompactPilotFixture {
  dino: TestPet;
  dinoOverdue: CareItem;
  poppy: TestPet;
  poppyToday: CareItem;
  mutedPet: TestPet;
  mutedOverdue: CareItem;
  sharedPet: TestPet;
  sharedFrom: TestUser;
  passedAway: TestPet;
  pausedCare?: CareItem;
  closedCare?: CareItem;
}

const TINY_PNG = Buffer.from(TINY_PNG_BASE64, 'base64');

export type PilotSeedVariant = 'normal' | 'all_clear' | 'no_care_planned' | 'paused_only';

export async function seedCareFirstCompactPilotFixture(
  baseURL: string,
  guardian: TestUser,
  options: {
    variant?: PilotSeedVariant;
    /** Pin care "today" for overdue rows (YYYY-MM-DD). */
    careToday?: string;
    /** Add a paused rhythm row for lifecycle coverage (normal variant). */
    includePausedLifecycle?: boolean;
    /** Add a closed item surfaced under Closed care (normal variant). */
    includeClosedLifecycle?: boolean;
  } = {},
): Promise<CareFirstCompactPilotFixture> {
  const variant = options.variant ?? 'normal';
  const careToday = options.careToday ?? '2026-06-10';
  const overdueDay = '2026-06-08';

  await withCareClock(`${careToday}T10:00`);

  const dino = await createPet(baseURL, guardian.accessToken, 'Dino', 'Dog');
  await uploadPetPhoto(baseURL, guardian.accessToken, dino.id, TINY_PNG);

  const poppy = await createPet(baseURL, guardian.accessToken, 'Poppy', 'Cat');
  const mutedPet = await createPet(baseURL, guardian.accessToken, 'Oscar', 'Dog');
  const passedAway = await createPet(baseURL, guardian.accessToken, 'Rainbow', 'Cat');
  await updatePetFields(baseURL, guardian.accessToken, passedAway.id, {
    name: 'Rainbow',
    species: 'Cat',
    passedAway: true,
  });

  const sharedFrom = await signupUser(baseURL);
  const sharedPet = await createPet(baseURL, sharedFrom.accessToken, 'Cooper', 'Dog');
  const invite = await createPetShareInvite(
    baseURL,
    sharedFrom.accessToken,
    [sharedPet.id],
    guardian.email,
    'carer',
  );
  await acceptPetShareInviteByCode(baseURL, guardian.accessToken, invite.code);

  let dinoOverdue: CareItem;
  let mutedOverdue: CareItem;
  let poppyToday: CareItem;

  if (variant === 'no_care_planned') {
    dinoOverdue = await createCareItem(baseURL, guardian.accessToken, dino.id, {
      name: 'Historical once',
      careFamily: 'grooming',
      frequency: 'once',
      completedOn: '2020-01-01',
    });
    mutedOverdue = await createCareItem(baseURL, guardian.accessToken, mutedPet.id, {
      name: 'Muted historical',
      careFamily: 'grooming',
      frequency: 'once',
      completedOn: '2020-01-01',
    });
    poppyToday = await createCareItem(baseURL, guardian.accessToken, poppy.id, {
      name: 'Poppy historical',
      careFamily: 'grooming',
      frequency: 'once',
      completedOn: '2020-01-01',
    });
  } else if (variant === 'paused_only') {
    dinoOverdue = await createCareItem(baseURL, guardian.accessToken, dino.id, {
      name: 'Paused groom',
      careFamily: 'grooming',
      frequency: 'weekly',
      dueDate: overdueDay,
    });
    await postpone(baseURL, guardian.accessToken, dinoOverdue.id, null, {
      reason: 'pause',
    });
    mutedOverdue = await createCareItem(baseURL, guardian.accessToken, mutedPet.id, {
      name: 'Muted paused',
      careFamily: 'grooming',
      frequency: 'once',
      completedOn: '2020-01-01',
    });
    poppyToday = await createCareItem(baseURL, guardian.accessToken, poppy.id, {
      name: 'Poppy paused note',
      careFamily: 'grooming',
      frequency: 'once',
      completedOn: '2020-01-01',
    });
  } else if (variant === 'all_clear') {
    dinoOverdue = await createCareItem(baseURL, guardian.accessToken, dino.id, {
      name: 'Antiparasitaire',
      careFamily: 'medication',
      frequency: 'once',
      completedOn: careToday,
    });
    mutedOverdue = await createCareItem(baseURL, guardian.accessToken, mutedPet.id, {
      name: 'Muted dose',
      careFamily: 'medication',
      frequency: 'once',
      completedOn: careToday,
    });
    poppyToday = await createCareItem(baseURL, guardian.accessToken, poppy.id, {
      name: 'Poppy clear',
      careFamily: 'grooming',
      frequency: 'once',
      completedOn: careToday,
    });
  } else {
    dinoOverdue = await createCareItem(baseURL, guardian.accessToken, dino.id, {
      name: 'Antiparasitaire',
      careFamily: 'medication',
      frequency: 'weekly',
      dueDate: overdueDay,
    });
    mutedOverdue = await createCareItem(baseURL, guardian.accessToken, mutedPet.id, {
      name: 'Muted overdue',
      careFamily: 'medication',
      frequency: 'once',
      dueDate: overdueDay,
    });
    poppyToday = await createCareItem(baseURL, guardian.accessToken, poppy.id, {
      name: 'Brossage',
      careFamily: 'grooming',
      frequency: 'once',
      dueDate: careToday,
    });
  }

  await setMutedPetIds(baseURL, guardian.accessToken, [mutedPet.id]);

  let pausedCare: CareItem | undefined;
  let closedCare: CareItem | undefined;

  if (variant === 'normal' && options.includePausedLifecycle) {
    pausedCare = await createCareItem(baseURL, guardian.accessToken, dino.id, {
      name: 'Paused nail trim',
      careFamily: 'grooming',
      frequency: 'monthly',
      dueDate: '2026-12-01',
    });
    await postpone(baseURL, guardian.accessToken, pausedCare.id, null, {
      reason: 'pause',
    });
  }

  if (variant === 'normal' && options.includeClosedLifecycle) {
    closedCare = await createCareItem(baseURL, guardian.accessToken, dino.id, {
      name: 'Closed flea program',
      careFamily: 'parasite_prevention',
      frequency: 'monthly',
      dueDate: '2026-12-01',
    });
    await closeCareItem(baseURL, guardian.accessToken, closedCare.id);
  }

  await withCareClock(null);

  return {
    dino,
    dinoOverdue,
    poppy,
    poppyToday,
    mutedPet,
    mutedOverdue,
    sharedPet,
    sharedFrom,
    passedAway,
    pausedCare,
    closedCare,
  };
}