import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratedDb, addUser } from '../test-support/fixtures.js';
import { png, jpeg } from '../test-support/images.js';
import * as market from '../src/market-audits.js';
import * as canal from '../src/canal-audits.js';
import * as repo from '../src/reposicion-audits.js';
import * as marketFiles from '../src/market-attachments.js';
import * as canalFiles from '../src/canal-attachments.js';
import * as repoFiles from '../src/reposicion-attachments.js';

const key = () => randomUUID().replaceAll('-', '');
const code = promise => promise.then(() => 'OK', e => e.code);

for (const [module, api, files] of [['mercado', market, marketFiles], ['canal_moderno', canal, canalFiles], ['reposicion', repo, repoFiles]]) {
  test(`${module}: reintentar o repetir una subida con la misma clave no duplica`, async t => {
    const db = await migratedDb(); t.after(() => db.close());
    const owner = await addUser(db, 'OPERADOR'), boss = await addUser(db, 'SUPERVISOR');
    const draft = await api.createAudit(db, owner, {}), first = key();
    const a = await files.addAttachment(db, owner, draft.id, 1, png(), 'image/png', first);
    // La respuesta se perdió: se repite con la versión antigua.
    const again = await files.addAttachment(db, owner, draft.id, 1, png(), 'image/png', first);
    assert.equal(again.attachment.id, a.attachment.id); assert.equal(again.version, 2);
    const twice = await Promise.all([1, 2].map(() => files.addAttachment(db, owner, draft.id, 2, jpeg(), 'image/jpeg', 'misma-clave-de-prueba-000')));
    assert.equal(twice[0].attachment.id, twice[1].attachment.id);
    assert.equal((await files.listAttachments(db, owner, draft.id)).length, 2);
    assert.equal(await code(files.addAttachment(db, owner, draft.id, 3, jpeg(), 'image/jpeg', first)), 'IDEMPOTENCY_CONFLICT');
    assert.equal(await code(files.addAttachment(db, boss, draft.id, 3, png(), 'image/png', first)), 'NOT_FOUND');
    assert.equal(await code(files.addAttachment(db, owner, draft.id, 3, png(), 'image/png', 'corta')), 'INVALID_IDEMPOTENCY_KEY');
    // Elegir otra vez la misma imagen es una fotografía nueva, como antes; sin clave también.
    assert.equal((await files.addAttachment(db, owner, draft.id, 3, png(), 'image/png', key())).version, 4);
    assert.equal((await files.addAttachment(db, owner, draft.id, 4, png(), 'image/png')).version, 5);
    assert.equal((await files.listAttachments(db, owner, draft.id)).length, 4);
  });
}
