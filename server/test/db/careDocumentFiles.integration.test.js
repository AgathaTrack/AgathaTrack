/**
 * A document's bytes follow its own row: nothing a client sends can point a row
 * at another record's file (PEOPLE-CARE-TEAM-R-053).
 */
import { randomUUID } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';

import { careApi, createOwner, openStrictHarness, removeOwner } from './helpers/careHarness.js';

const DAY1 = '2027-01-06T09:00';
const BYTES = Buffer.from('%PDF-1.4 owner record');

let harness;
let pool;
let owner;
let logger;
let uploadDir;
let previousDir;

beforeAll(async () => {
  previousDir = process.env.PRIVATE_HEALTH_UPLOAD_DIR;
  uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'care-documents-'));
  process.env.PRIVATE_HEALTH_UPLOAD_DIR = uploadDir;
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool, { timeZone: 'UTC' });
  logger = await createOwner(pool);
  await pool.query(
    "INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, 'carer')",
    [randomUUID(), owner.petId, logger.userId],
  );
}, 60000);

afterAll(async () => {
  if (previousDir === undefined) delete process.env.PRIVATE_HEALTH_UPLOAD_DIR;
  else process.env.PRIVATE_HEALTH_UPLOAD_DIR = previousDir;
  fs.rmSync(uploadDir, { recursive: true, force: true });
  if (!pool) return;
  await removeOwner(pool, logger);
  await removeOwner(pool, owner);
  await pool.end();
});

const call = (person, method, url) => request(harness.app)[method](url)
  .set('Authorization', `Bearer ${person.token}`);

const attach = (req) => req.attach('photo', BYTES, { filename: 'a.pdf', contentType: 'application/pdf' });

/** A care item with one file of the owner's on it. */
async function itemWithFile() {
  const item = await careApi(harness.app, owner).at(DAY1).create({
    name: 'Weekly dose', care_family: 'medication', frequency: 'weekly',
    recurrence_anchor: 'from_due_date', start_date: '2027-01-06', next_due_date: '2027-01-06',
  });
  const base = `/api/health-entries/${item.body.id}/photos`;
  const file = await attach(call(owner, 'post', base));
  expect(file.statusCode).toBe(201);
  return { base, occurrenceId: item.body.open_occurrences[0].id, url: file.body.url };
}

async function expectOwnerFileIntact(url) {
  const res = await call(owner, 'get', url).buffer(true);
  expect(res.statusCode).toBe(200);
  expect(Buffer.from(res.body)).toEqual(BYTES);
}

/** The ways a client might name another record's file. */
const references = (url) => [url, `/uploads/health_photos/${url.split('/').pop()}.pdf`];

describe('a logger naming the item file in an upload', () => {
  it('gets a row of their own on a date, and deleting it leaves the file', async () => {
    const { base, occurrenceId, url } = await itemWithFile();
    for (const reference of references(url)) {
      for (const upload of [
        () => call(logger, 'post', base).send({ url: reference, health_occurrence_id: occurrenceId }),
        () => attach(call(logger, 'post', base)
          .field('url', reference).field('health_occurrence_id', occurrenceId)),
      ]) {
        const added = await upload();
        expect(added.statusCode).toBe(201);
        expect(added.body.url).toBe(`/api/health-files/${added.body.id}`);
        expect((await call(logger, 'delete', `${base}/${added.body.id}`)).statusCode).toBe(200);
        await expectOwnerFileIntact(url);
      }
    }
  });

  it('cannot reach it through a health issue either', async () => {
    const { url } = await itemWithFile();
    for (const reference of references(url)) {
      const issue = await call(logger, 'post', '/api/health-issues')
        .send({ pet_id: owner.petId, title: 'Itchy ear' });
      const base = `/api/health-issues/${issue.body.id}/documents`;
      const one = await call(logger, 'post', base).send({ url: reference });
      const two = await attach(call(logger, 'post', base).field('url', reference));
      for (const added of [one, two]) {
        expect(added.body.url).toBe(`/api/health-files/${added.body.id}`);
      }
      expect((await call(logger, 'delete', `${base}/${one.body.id}`)).statusCode).toBe(200);
      await expectOwnerFileIntact(url);
      // Deleting the whole issue removes its remaining documents, and only those.
      expect((await call(owner, 'delete', `/api/health-issues/${issue.body.id}`)).statusCode).toBe(200);
      expect((await call(owner, 'get', two.body.url)).statusCode).toBe(404);
      await expectOwnerFileIntact(url);
    }
  });

  it('still lets a health issue document be read and removed', async () => {
    const issue = await call(logger, 'post', '/api/health-issues')
      .send({ pet_id: owner.petId, title: 'Limp' });
    const base = `/api/health-issues/${issue.body.id}/documents`;
    const added = await attach(call(logger, 'post', base));
    await expectOwnerFileIntact(added.body.url);
    expect((await call(logger, 'delete', `${base}/${added.body.id}`)).statusCode).toBe(200);
    expect(fs.readdirSync(uploadDir)).not.toContain(`${added.body.id}.pdf`);
  });
});
