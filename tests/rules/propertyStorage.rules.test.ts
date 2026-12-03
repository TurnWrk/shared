/**
 * Storage rules for property uploads (TURNWRK-749).
 * Canonical rules live in firebase/storage.rules — never the vendored copy.
 *
 * The compliance tab stores licenses and certificates under
 * properties/{pid}/compliance/{itemId}/, and those usually arrive as PDFs.
 * Only that subtree takes application/pdf; every other properties/** path
 * stays image-only, and the 10 MB cap holds for both.
 *
 * Run via: npm run test:rules
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { ref, uploadBytes } from 'firebase/storage';

const PROJECT_ID = 'demo-turnwrk-rules-property-storage';
const UID = 'pm-org-a';
const PID = 'prop-1';
const MB = 1024 * 1024;

const PDF = { contentType: 'application/pdf' };
const PNG = { contentType: 'image/png' };

describe('storage.rules properties/** uploads (emulator)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      storage: {
        rules: readFileSync(join(process.cwd(), 'firebase/storage.rules'), 'utf8'),
        host: '127.0.0.1',
        port: 9199,
      },
    });
  }, 60_000);

  afterAll(async () => {
    await testEnv?.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearStorage();
  });

  function upload(path: string, bytes: number, metadata: { contentType: string }) {
    const storage = testEnv.authenticatedContext(UID).storage();
    return uploadBytes(ref(storage, path), new Uint8Array(bytes), metadata);
  }

  it('accepts a PDF under compliance/', async () => {
    await assertSucceeds(upload(`properties/${PID}/compliance/item-1/license.pdf`, 1024, PDF));
  });

  it('still accepts an image under compliance/', async () => {
    await assertSucceeds(upload(`properties/${PID}/compliance/item-1/license.png`, 1024, PNG));
  });

  it('still accepts an image elsewhere under properties/', async () => {
    await assertSucceeds(upload(`properties/${PID}/photos/cover.png`, 1024, PNG));
  });

  it('denies a PDF anywhere else under properties/', async () => {
    await assertFails(upload(`properties/${PID}/photos/cover.pdf`, 1024, PDF));
    await assertFails(upload(`properties/${PID}/cover.pdf`, 1024, PDF));
  });

  it('denies a compliance PDF at or over the 10 MB cap', async () => {
    await assertFails(upload(`properties/${PID}/compliance/item-1/big.pdf`, 10 * MB, PDF));
  });

  it('denies other document types under compliance/', async () => {
    await assertFails(upload(`properties/${PID}/compliance/item-1/notes.txt`, 1024, { contentType: 'text/plain' }));
  });

  it('denies a signed-out compliance upload', async () => {
    const storage = testEnv.unauthenticatedContext().storage();
    await assertFails(
      uploadBytes(ref(storage, `properties/${PID}/compliance/item-1/license.pdf`), new Uint8Array(1024), PDF),
    );
  });
});
