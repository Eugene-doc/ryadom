'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const archive = require(path.join(__dirname, '..', 'public', 'archive.js'));

const password = 'correct horse battery staple';
const manifest = { format: 1, title: 'Свои устройства' };
const entries = [
  { type: 'message', bytes: new TextEncoder().encode('Привет') },
  { type: 'message', bytes: new TextEncoder().encode('Как дела?') }
];

test('archive v1 round-trips manifest and entries', async () => {
  const bytes = await archive.create({ password, manifest, entries, iterations: 600000 });
  assert.ok(bytes instanceof Uint8Array);
  const opened = await archive.open(bytes, password);
  assert.match(opened.archiveId, /^[0-9a-f-]{36}$/i);
  assert.deepEqual(opened.manifest, manifest);
  assert.equal(opened.entries.length, 2);
  assert.equal(new TextDecoder().decode(opened.entries[0].bytes), 'Привет');
  assert.equal(opened.entries[1].type, 'message');
  assert.equal(opened.commit.frames, 4);
});

test('archive v1 rejects a wrong password', async () => {
  const bytes = await archive.create({ password, manifest, entries, iterations: 600000 });
  await assert.rejects(() => archive.open(bytes, 'wrong password 123'), /пароль|поврежд/);
});

test('archive v1 rejects a changed byte', async () => {
  const bytes = await archive.create({ password, manifest, entries, iterations: 600000 });
  bytes[bytes.length - 1] ^= 1;
  await assert.rejects(() => archive.open(bytes, password), /пароль|поврежд/);
});

test('archive v1 rejects truncation and missing commit', async () => {
  const bytes = await archive.create({ password, manifest, entries, iterations: 600000 });
  await assert.rejects(() => archive.open(bytes.subarray(0, bytes.length - 5), password), /пароль|поврежд|COMMIT|фрейм/);
});

test('archive v1 rejects a header with unsupported iterations', async () => {
  const bytes = await archive.create({ password, manifest, entries, iterations: 600000 });
  const headerLength = new DataView(bytes.buffer, bytes.byteOffset + 8, 4).getUint32(0, false);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + headerLength)));
  header.iterations = 5000000;
  const changed = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(12 + changed.length + (bytes.length - 12 - headerLength));
  out.set(bytes.subarray(0, 8), 0);
  new DataView(out.buffer).setUint32(8, changed.length, false);
  out.set(changed, 12);
  out.set(bytes.subarray(12 + headerLength), 12 + changed.length);
  await assert.rejects(() => archive.open(out, password), /итерац/);
});

test('archive v1 rejects a weak KDF profile', async () => {
  await assert.rejects(() => archive.create({ password, manifest, entries, iterations: 1000 }), /итерац/);
});

test('archive v1 chunks large entries and reassembles them', async () => {
  const big = new Uint8Array(2 * 1024 * 1024 + 17);
  for (let i = 0; i < big.length; i++) big[i] = i % 251;
  const bytes = await archive.create({ password, manifest, entries: [{ type: 'file', bytes: big }], iterations: 600000, chunkBytes: 1024 * 1024 });
  const opened = await archive.open(bytes, password);
  assert.equal(opened.entries.length, 1);
  assert.equal(opened.entries[0].type, 'file');
  assert.equal(opened.entries[0].bytes.length, big.length);
  assert.deepEqual(opened.entries[0].bytes.subarray(0, 64), big.subarray(0, 64));
  assert.ok(opened.commit.frames > 4);
});