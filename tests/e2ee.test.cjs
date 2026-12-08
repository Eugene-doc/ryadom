'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const e2ee = require(path.join(__dirname, '..', 'public', 'e2ee.js'));

test('0.5 E2E derives the same chat key and encrypts text', async () => {
 const alice = await e2ee.ensureIdentity('session-1', 'alice');
 const bob = await e2ee.ensureIdentity('session-1', 'bob');
 const aliceKey = await e2ee.deriveChatKey(alice.privateJwk, bob.publicKey, 'private-alice-bob', 'session-1');
 const bobKey = await e2ee.deriveChatKey(bob.privateJwk, alice.publicKey, 'private-alice-bob', 'session-1');
 const envelope = await e2ee.encryptText(aliceKey, 'секретное сообщение');
 const plain = await e2ee.decryptText(bobKey, envelope);
 assert.equal(plain, 'секретное сообщение');
 const safetyA = await e2ee.safetyNumber(alice.publicKey, bob.publicKey);
 const safetyB = await e2ee.safetyNumber(bob.publicKey, alice.publicKey);
 assert.equal(safetyA, safetyB);
 assert.match(safetyA, /^[0-9A-F]{4}( [0-9A-F]{4}){7}$/);
 const bytes = new TextEncoder().encode('encrypted attachment bytes');
 const file = await e2ee.encryptBytes(aliceKey, bytes);
 const decrypted = await e2ee.decryptBytes(bobKey, file.iv, file.data);
 assert.equal(new TextDecoder().decode(decrypted), 'encrypted attachment bytes');
 const context = 'ryadom-group-pairwise-v1:session-1:group-1:alice:bob:3:text';
 const aad = 'ryadom-group-aad-v1:session-1:group-1:req-1:alice:bob:3:text';
 const aliceGroup = await e2ee.derivePairKey(alice.privateJwk, bob.publicKey, context);
 const bobGroup = await e2ee.derivePairKey(bob.privateJwk, alice.publicKey, context);
 const box = await e2ee.encryptWithAad(aliceGroup, 'групповое сообщение', aad);
 assert.equal(await e2ee.decryptWithAad(bobGroup, box, aad), 'групповое сообщение');
 await assert.rejects(() => e2ee.decryptWithAad(bobGroup, box, aad.replace(':bob:', ':charlie:')));
});

test('E2EE v2 binds private text to session, chat, request and sender', async () => {
 const alice = await e2ee.ensureIdentity('session-2', 'alice');
 const bob = await e2ee.ensureIdentity('session-2', 'bob');
 const aliceKey = await e2ee.derivePrivateV2Key(alice.privateJwk, bob.publicKey, 'session-2', 'private-a-b', 'text');
 const bobKey = await e2ee.derivePrivateV2Key(bob.privateJwk, alice.publicKey, 'session-2', 'private-a-b', 'text');
 const aad = e2ee.privateAad('session-2', 'private-a-b', 'req-1', 'alice', 'bob', 'text', '', -1, 0, 12);
 const box = await e2ee.encryptPrivateV2(aliceKey, 'секрет v2', aad);
 assert.equal(box.v, 2);
 assert.ok(box.iv && box.ct);
 assert.equal(new TextDecoder().decode(await e2ee.decryptPrivateV2(bobKey, box, aad)), 'секрет v2');
 await assert.rejects(() => e2ee.decryptPrivateV2(bobKey, box, e2ee.privateAad('session-2', 'private-a-b', 'req-2', 'alice', 'bob', 'text', '', -1, 0, 12)));
 await assert.rejects(() => e2ee.decryptPrivateV2(bobKey, { ...box, v: 1 }, aad));
});
test('E2EE v2 binds private file manifest and chunks', async () => {
 const alice = await e2ee.ensureIdentity('session-3', 'alice');
 const bob = await e2ee.ensureIdentity('session-3', 'bob');
 const aliceKey = await e2ee.derivePrivateV2Key(alice.privateJwk, bob.publicKey, 'session-3', 'private-file', 'file');
 const bobKey = await e2ee.derivePrivateV2Key(bob.privateJwk, alice.publicKey, 'session-3', 'private-file', 'file');
 const manifestAad = e2ee.privateAad('session-3', 'private-file', 'req-file-1', 'alice', 'bob', 'file', 'req-file-1', -1, 0, 0);
 const manifest = await e2ee.encryptPrivateV2(aliceKey, JSON.stringify({ name: 'test.bin', size: 64, chunkCount: 1 }), manifestAad);
 assert.equal(JSON.parse(new TextDecoder().decode(await e2ee.decryptPrivateV2(bobKey, manifest, manifestAad))).name, 'test.bin');
 const chunkAad = e2ee.privateAad('session-3', 'private-file', 'req-file-1', 'alice', 'bob', 'file-chunk', 'req-file-1', 0, 1, 0);
 const chunk = await e2ee.encryptPrivateV2(aliceKey, new Uint8Array([1, 2, 3]), chunkAad);
 assert.deepEqual([...await e2ee.decryptPrivateV2(bobKey, chunk, chunkAad)], [1, 2, 3]);
 await assert.rejects(() => e2ee.decryptPrivateV2(bobKey, chunk, e2ee.privateAad('session-3', 'private-file', 'req-file-1', 'alice', 'bob', 'file-chunk', 'req-file-1', 1, 1, 0)));
});