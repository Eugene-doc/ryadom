'use strict';
// Functional contract 0.3.0: message deletion, attachments and clear-chat semantics.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ryadom-functional-'));
const port = 16280 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${port}`;
const native = 'functional-native-key-0123456789';
let proc, logs = '';

const env = {
 ...process.env,
 RYADOM_PORT: String(port),
 RYADOM_DATA: dir,
 RYADOM_NO_OPEN: '1',
 RYADOM_NATIVE_KEY: native,
 RYADOM_MSG_PER_MIN: '1000',
 RYADOM_UPLOAD_PER_MIN: '1000',
 RYADOM_PAIR_ATTEMPTS_PER_MIN: '100',
 RYADOM_MAX_TOTAL_MB: '64',
 RYADOM_MAX_DEVICE_MB: '64'
};

async function start() {
 const command = process.env.RYADOM_TEST_JAVA || process.env.RYADOM_TEST_EXE || process.execPath;
 const args = process.env.RYADOM_TEST_JAVA
  ? ['-cp', process.env.RYADOM_TEST_CLASSPATH, 'local.ryadom.chat.ServerHarness', path.resolve(__dirname, '../public')]
  : process.env.RYADOM_TEST_EXE ? [] : [path.resolve(__dirname, '../server.cjs')];
 proc = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
 proc.stdout.on('data', x => logs += x);
 proc.stderr.on('data', x => logs += x);
 for (let i = 0; i < 120; i++) {
  try { if ((await fetch(`${base}/api/health`)).ok) return; } catch {}
  await new Promise(r => setTimeout(r, 60));
 }
 throw new Error(logs);
}
async function stop() { if (proc && proc.exitCode === null) { const done = new Promise(r => proc.once('exit', r)); proc.kill(); await done; } }
before(start);
after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

test('browser E2E asset is served by every host', async () => {
 const r = await fetch(`${base}/e2ee.js`);
 assert.equal(r.status, 200, logs);
 assert.match(r.headers.get('content-type') || '', /javascript/i);
 assert.match(await r.text(), /RyadomE2EE/);
});

test('archive asset is served by every host', async () => {
 const r = await fetch(`${base}/archive.js`);
 assert.equal(r.status, 200, logs);
 assert.match(await r.text(), /RyadomArchive/);
});

test('group invitations, membership boundary and leave', async () => {
 const host = await login();
 const alice = await pair(host, 'Группа Алиса');
 const bob = await pair(host, 'Группа Боб');
 const charlie = await pair(host, 'Группа Чарли');
 const dana = await pair(host, 'Группа Дана');
 const ids = {};
 for (const [name, cookie] of [['alice', alice], ['bob', bob], ['charlie', charlie], ['dana', dana]]) {
  ids[name] = (await req('/api/state', { cookie })).data.me.id;
  await req('/api/keys', { method: 'POST', body: { publicKey: `${name}-public-key-0123456789`, algorithm: 'ECDH-P256' }, cookie });
 }
 const changedKey = await req('/api/keys', { method: 'POST', body: { publicKey: 'different-public-key-0123456789', algorithm: 'ECDH-P256' }, cookie: alice });
 assert.equal(changedKey.r.status, 409);
 const created = await req('/api/chats', { method: 'POST', body: { type: 'group', title: 'Тестовая группа', inviteeDeviceIds: [ids.bob, ids.charlie], requestId: 'group-create-1' }, cookie: alice });
 assert.equal(created.r.status, 201, JSON.stringify(created.data) + logs);
 const groupId = created.data.chat.id;
 assert.equal(created.data.invitations.length, 2);
 const bobInvites = await req('/api/invitations', { cookie: bob });
 assert.equal(bobInvites.data.invitations.length, 1);
 const bobAccepted = await req(`/api/invitations/${bobInvites.data.invitations[0].id}/respond`, { method: 'POST', body: { decision: 'accept' }, cookie: bob });
 assert.equal(bobAccepted.r.status, 200, JSON.stringify(bobAccepted.data) + logs);
 const box = id => ({ recipientDeviceId: id, iv: 'aXY=', data: 'Y2lwaGVy' });
 const first = await req('/api/messages', { method: 'POST', body: { chatId: groupId, encrypted: true, requestId: 'group-msg-1', text: JSON.stringify({ v: 2, membershipVersion: 2, boxes: [box(ids.alice), box(ids.bob)] }) }, cookie: alice });
 assert.equal(first.r.status, 201, JSON.stringify(first.data) + logs);
 const charlieInvite = (await req('/api/invitations', { cookie: charlie })).data.invitations[0];
 const charlieAccepted = await req(`/api/invitations/${charlieInvite.id}/respond`, { method: 'POST', body: { decision: 'accept' }, cookie: charlie });
 assert.equal(charlieAccepted.r.status, 200, JSON.stringify(charlieAccepted.data) + logs);
 assert.equal((await req(`/api/messages?chatId=${encodeURIComponent(groupId)}`, { cookie: charlie })).data.length, 0);
 const missing = await req('/api/messages', { method: 'POST', body: { chatId: groupId, encrypted: true, requestId: 'group-msg-missing', text: JSON.stringify({ v: 2, membershipVersion: 3, boxes: [box(ids.alice), box(ids.bob)] }) }, cookie: alice });
 assert.equal(missing.r.status, 400);
 const second = await req('/api/messages', { method: 'POST', body: { chatId: groupId, encrypted: true, requestId: 'group-msg-2', text: JSON.stringify({ v: 2, membershipVersion: 3, boxes: [box(ids.alice), box(ids.bob), box(ids.charlie)] }) }, cookie: alice });
 assert.equal(second.r.status, 201, JSON.stringify(second.data) + logs);
 const charlieMessages = await req(`/api/messages?chatId=${encodeURIComponent(groupId)}`, { cookie: charlie });
 assert.equal(charlieMessages.data.length, 1);
 assert.equal(charlieMessages.data[0].envelope, 'group');
 const stranger = await pair(host, 'Группа Чужой');
 assert.equal((await req(`/api/messages?chatId=${encodeURIComponent(groupId)}`, { cookie: stranger })).r.status, 403);
 const leave = await req(`/api/chats/${encodeURIComponent(groupId)}/leave`, { method: 'POST', body: {}, cookie: bob });
 assert.equal(leave.r.status, 200);
 assert.equal((await req(`/api/messages?chatId=${encodeURIComponent(groupId)}`, { cookie: bob })).r.status, 403);
 const charlieMembers = await req(`/api/chats/${encodeURIComponent(groupId)}/members`, { cookie: charlie });
 assert.ok(!charlieMembers.data.members.some(member => member.id === ids.bob));
 const invited = await req(`/api/chats/${encodeURIComponent(groupId)}/invitations`, { method: 'POST', body: { inviteeDeviceIds: [ids.dana], requestId: 'group-invite-dana' }, cookie: charlie });
 assert.equal(invited.r.status, 200, JSON.stringify(invited.data) + logs);
 const danaInvite = (await req('/api/invitations', { cookie: dana })).data.invitations[0];
 const danaAccepted = await req(`/api/invitations/${danaInvite.id}/respond`, { method: 'POST', body: { decision: 'accept' }, cookie: dana });
 assert.equal(danaAccepted.r.status, 200, JSON.stringify(danaAccepted.data) + logs);
});

async function req(route, { method = 'GET', body, cookie, headers = {} } = {}) {
 const r = await fetch(base + route, {
  method,
  headers: {
   ...(cookie ? { Cookie: cookie } : {}),
   ...(method !== 'GET' ? { 'X-Ryadom': '1', 'Content-Type': 'application/json' } : {}),
   ...headers
  },
  body: body === undefined ? undefined : (Buffer.isBuffer(body) ? body : JSON.stringify(body))
 });
 let data = null;
 try { data = await r.json(); } catch {}
 return { r, data };
}
async function hostToken() {
 const { r, data } = await req('/api/local/host-token', { method: 'POST', headers: { 'X-Ryadom-Native': native } });
 assert.equal(r.status, 200, logs);
 return data.token;
}
async function login() {
 const token = await hostToken();
 const { r } = await req('/api/host-login', { method: 'POST', body: { token } });
 assert.equal(r.status, 200, logs);
 return r.headers.get('set-cookie').split(';')[0];
}
async function pair(host, name) {
 const state = await req('/api/state', { cookie: host });
 const code = state.data.pairing.code;
 const pending = await req('/api/pair', { method: 'POST', body: { name, code, protocol: 6 } });
 assert.equal(pending.r.status, 202, JSON.stringify(pending.data) + logs);
 const approve = await req('/api/host/pair/approve', { method: 'POST', body: { requestId: pending.data.requestId }, cookie: host });
 assert.equal(approve.r.status, 200, logs);
 const status = await fetch(`${base}/api/pair/status?requestId=${encodeURIComponent(pending.data.requestId)}`);
 assert.equal(status.status, 200, logs);
 return status.headers.get('set-cookie').split(';')[0];
}
async function text(cookie, value, requestId) {
 const { r, data } = await req('/api/messages', { method: 'POST', body: { text: value, requestId }, cookie });
 assert.equal(r.status, 201, JSON.stringify(data) + logs);
 return data;
}
async function upload(cookie, name, requestId) {
 const r = await fetch(`${base}/api/files?name=${encodeURIComponent(name)}&requestId=${encodeURIComponent(requestId)}`, {
  method: 'POST',
  headers: { Cookie: cookie, 'X-Ryadom': '1', 'Content-Type': 'application/octet-stream' },
  body: Buffer.from('attachment-bytes')
 });
 const data = await r.json();
 assert.equal(r.status, 201, JSON.stringify(data) + logs);
 return data;
}

test('private chat is scoped to its two members and exposes session keys', async () => {
 const host = await login();
 const alice = await pair(host, 'Алиса');
 const bob = await pair(host, 'Боб');
 const stranger = await pair(host, 'Чужой');
 const aliceState = await req('/api/state', { cookie: alice });
 const bobState = await req('/api/state', { cookie: bob });
 const aliceId = aliceState.data.me.id;
 const bobId = bobState.data.me.id;
 const created = await req('/api/chats', { method: 'POST', body: { type: 'private', peerDeviceId: bobId }, cookie: alice });
 assert.equal(created.r.status, 201, JSON.stringify(created.data) + logs);
 const chatId = created.data.chat.id;
 assert.equal(created.data.chat.type, 'private');
 const list = await req('/api/chats', { cookie: bob });
 assert.ok(list.data.chats.some(chat => chat.id === chatId));
 await req('/api/keys', { method: 'POST', body: { publicKey: 'alice-public-key-0123456789', algorithm: 'ECDH-P256' }, cookie: alice });
 await req('/api/keys', { method: 'POST', body: { publicKey: 'bob-public-key-0123456789', algorithm: 'ECDH-P256' }, cookie: bob });
 const keys = await req(`/api/keys?deviceIds=${aliceId},${bobId}`, { cookie: alice });
 assert.equal(keys.data.keys.length, 2);
 const sent = await req('/api/messages', { method: 'POST', body: { chatId, text: JSON.stringify({ v: 2, alg: 'A256GCM', iv: '0123456789abcdef', ct: 'Y2lwaGVyY2lwaGVydGV4dA' }), encrypted: true, e2eeVersion: 2, contentType: 'text', requestId: 'private-msg-1' }, cookie: alice });
 assert.equal(sent.r.status, 201, JSON.stringify(sent.data) + logs);
 assert.equal(sent.data.chatId, chatId);
 assert.equal(sent.data.encrypted, true);
 assert.equal(sent.data.e2eeVersion, 2);
 assert.equal(sent.data.contentType, 'text');
 assert.equal(sent.data.recipientDeviceId, (await req('/api/state', { cookie: bob })).data.me.id);
 const bobMessages = await req(`/api/messages?chatId=${encodeURIComponent(chatId)}`, { cookie: bob });
 assert.equal(bobMessages.data.length, 1);
 assert.equal((await req(`/api/messages?chatId=${encodeURIComponent(chatId)}`, { cookie: stranger })).r.status, 403);
 const read = await req(`/api/chats/${encodeURIComponent(chatId)}/read`, { method: 'POST', body: { seq: sent.data.seq }, cookie: bob });
 assert.equal(read.r.status, 200);
 const unread = (await req('/api/chats', { cookie: bob })).data.chats.find(chat => chat.id === chatId);
 assert.equal(unread.unread, 0);
 const ciphertext = Buffer.from('ciphertext-file-bytes');
 const v1Upload = await fetch(`${base}/api/files?name=encrypted&requestId=private-file-1&chatId=${encodeURIComponent(chatId)}&encrypted=1&meta=${encodeURIComponent('meta-envelope')}`, {
  method: 'POST', headers: { Cookie: alice, 'X-Ryadom': '1', 'Content-Type': 'application/octet-stream' }, body: ciphertext
 });
 assert.equal(v1Upload.status, 400, 'private v1 files must be rejected');
 const manifest = JSON.stringify({ v: 2, alg: 'A256GCM', iv: '0123456789abcdef', ct: 'Y2lwaGVy' });
 const init = await req('/api/files/v2/init', { method: 'POST', body: { chatId, requestId: 'private-file-v2-1', manifest, chunkSize: 4 * 1024 * 1024, chunkCount: 1, plainSize: 64 }, cookie: alice });
 assert.equal(init.r.status, 201, JSON.stringify(init.data) + logs);
 const chunk = Buffer.alloc(64, 7);
 const put = await fetch(`${base}/api/files/v2/${init.data.uploadId}/chunks/0`, { method: 'PUT', headers: { Cookie: alice, 'X-Ryadom': '1', 'Content-Type': 'application/octet-stream' }, body: chunk });
 assert.equal(put.status, 200, await put.text());
 const fileMessage = await req(`/api/files/v2/${init.data.uploadId}/complete`, { method: 'POST', body: {}, cookie: alice });
 assert.equal(fileMessage.r.status, 201, JSON.stringify(fileMessage.data) + logs);
 assert.equal(fileMessage.data.e2eeVersion, 2);
 assert.equal(fileMessage.data.contentType, 'file');
 assert.equal(fileMessage.data.file.v, 2);
 const downloaded = await fetch(`${base}/api/files/v2/${init.data.uploadId}/chunks/0`, { headers: { Cookie: bob } });
 assert.equal(downloaded.status, 200);
 assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), chunk);
});

test('host clears connection log without touching chat', async () => {
 const host = await login();
 const guest = await pair(host, 'Журнал гость');
 const sent = await text(guest, 'сообщение до очистки журнала', 'log-clear-msg');
 const before = await req('/api/host/events', { cookie: host });
 assert.equal(before.r.status, 200);
 assert.ok(before.data.events.length > 0);
 assert.equal((await req('/api/host/events', { method: 'DELETE', cookie: guest })).r.status, 403);
 const cleared = await req('/api/host/events', { method: 'DELETE', cookie: host });
 assert.equal(cleared.r.status, 200);
 assert.ok(cleared.data.cleared > 0);
 assert.deepEqual((await req('/api/host/events', { cookie: host })).data.events, []);
 const state = await req('/api/state', { cookie: host });
 assert.equal(state.data.messages.length, 1);
 await req(`/api/messages/${sent.id}`, { method: 'DELETE', cookie: guest });
});

test('protocol 3 clients are rejected with update required', async () => {
 const host = await login();
 const state = await req('/api/state', { cookie: host });
 const pair = await req('/api/pair', { method: 'POST', body: { name: 'Старый клиент', code: state.data.pairing.code } });
 assert.equal(pair.r.status, 426);
 const auth = await req('/api/auth', { method: 'POST', body: { deviceId: 'd1-' + 'a'.repeat(32), deviceToken: 'b'.repeat(64) } });
 assert.equal(auth.r.status, 426);
});

test('known device identity reconnects without a new pairing code', async () => {
 const host = await login();
 const state = await req('/api/state', { cookie: host });
 const deviceId = 'd1-' + 'a'.repeat(32);
 const deviceToken = 'b'.repeat(64);
 const pending = await req('/api/pair', { method: 'POST', body: { name: 'Знакомое устройство', code: state.data.pairing.code, deviceId, deviceToken, protocol: 6 } });
 assert.equal(pending.r.status, 202, JSON.stringify(pending.data) + logs);
 const approve = await req('/api/host/pair/approve', { method: 'POST', body: { requestId: pending.data.requestId }, cookie: host });
 assert.equal(approve.r.status, 200, logs);
 const status = await fetch(`${base}/api/pair/status?requestId=${encodeURIComponent(pending.data.requestId)}`);
 assert.equal(status.status, 200, logs);
 const auth = await req('/api/auth', { method: 'POST', body: { deviceId, deviceToken, protocol: 6 } });
 assert.equal(auth.r.status, 200, JSON.stringify(auth.data) + logs);
 const cookie = auth.r.headers.get('set-cookie').split(';')[0];
 const restored = await req('/api/state', { cookie });
 assert.equal(restored.r.status, 200);
 assert.equal(restored.data.me.id, deviceId);
 assert.equal((await req('/api/auth', { method: 'POST', body: { deviceId, deviceToken: 'c'.repeat(64), protocol: 6 } })).r.status, 401);
});

test('clear revision rejects messages added after preview', async () => {
 const host = await login();
 const device = await pair(host, 'Новое после preview');
 const preview = await req('/api/chat/clear/preview', { cookie: host });
 assert.equal(preview.r.status, 200);
 await text(device, 'пришло после preview', 'clear-race-1');
 const clear = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-race-op' }, cookie: host });
 assert.equal(clear.r.status, 409);
 assert.equal((await req('/api/state', { cookie: device })).data.messages.length, 1);
});

test('author deletes own text and attachment', async () => {
 const host = await login();
 const device = await pair(host, 'Автор');
 const message = await text(device, 'удалить меня', 'delete-text-1');
 const attachment = await upload(device, 'delete.txt', 'delete-file-1');
 const before = await req('/api/state', { cookie: host });
 const revision = before.data.chat.revision;
 const deletedText = await req(`/api/messages/${message.id}`, { method: 'DELETE', cookie: device });
 assert.equal(deletedText.r.status, 200);
 assert.equal(deletedText.data.id, message.id);
 assert.equal(deletedText.data.cleanupPending, false);
 assert.ok(deletedText.data.revision > revision);
 const deletedFile = await req(`/api/messages/${attachment.id}`, { method: 'DELETE', cookie: device });
 assert.equal(deletedFile.r.status, 200);
 assert.ok(deletedFile.data.freedBytes >= 1);
 assert.equal((await req(`/files/${attachment.file.id}`, { cookie: device })).r.status, 404);
 const again = await req(`/api/messages/${message.id}`, { method: 'DELETE', cookie: device });
 assert.equal(again.r.status, 200);
 assert.equal(again.data.freedBytes, 0);
 const state = await req('/api/state', { cookie: device });
 assert.ok(!state.data.messages.some(m => m.id === message.id || m.id === attachment.id));
});

test('non-author cannot delete another message', async () => {
 const host = await login();
 const author = await pair(host, 'Автор 2');
 const stranger = await pair(host, 'Чужой');
 const message = await text(author, 'не трогать', 'delete-foreign-1');
 const result = await req(`/api/messages/${message.id}`, { method: 'DELETE', cookie: stranger });
 assert.equal(result.r.status, 403);
 assert.equal((await req(`/api/messages/${message.id}`, { method: 'DELETE', cookie: author })).r.status, 200);
});

test('host deletes any message', async () => {
 const host = await login();
 const device = await pair(host, 'Клиент');
 const message = await text(device, 'удалить главным', 'delete-host-1');
 const result = await req(`/api/messages/${message.id}`, { method: 'DELETE', cookie: host });
 assert.equal(result.r.status, 200);
 assert.equal((await req('/api/messages', { cookie: device })).data.some(m => m.id === message.id), false);
});

test('deleted requestId cannot resurrect a message', async () => {
 const host = await login();
 const device = await pair(host, 'Ретрай');
 const message = await text(device, 'исчезнет', 'delete-retry-1');
 assert.equal((await req(`/api/messages/${message.id}`, { method: 'DELETE', cookie: device })).r.status, 200);
 const retry = await req('/api/messages', { method: 'POST', body: { text: 'вернуть', requestId: 'delete-retry-1' }, cookie: device });
 assert.equal(retry.r.status, 410);
 assert.equal((await req('/api/messages', { cookie: device })).data.some(m => m.id === message.id), false);
});

test('clear preview and clear remove history and files', async () => {
 const host = await login();
 const device = await pair(host, 'Очистка');
 const message = await text(device, 'очистить', 'clear-text-1');
 const attachment = await upload(device, 'clear.txt', 'clear-file-1');
 const preview = await req('/api/chat/clear/preview', { cookie: host });
 assert.equal(preview.r.status, 200);
 assert.ok(preview.data.activeMessages >= 2);
 assert.ok(preview.data.bytes >= 1);
 assert.equal(preview.data.tempFiles, 0);
 const clear = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-op-1' }, cookie: host });
 assert.equal(clear.r.status, 202, JSON.stringify(clear.data) + logs);
 assert.equal(clear.data.operationId, 'clear-op-1');
 assert.equal(clear.data.epoch, 1);
 const state = await req('/api/state', { cookie: device });
 assert.equal(state.data.messages.length, 0);
 assert.equal(state.data.total, 0);
 assert.equal(state.data.chat.epoch, 1);
 assert.equal((await req(`/files/${attachment.file.id}`, { cookie: device })).r.status, 404);
 const empty = await req('/api/chat/clear/preview', { cookie: host });
 assert.equal(empty.data.activeMessages, 0);
 assert.equal(empty.data.activeFiles, 0);
 const op = await req('/api/operations/clear-op-1', { cookie: host });
 assert.equal(op.r.status, 200);
 assert.equal(op.data.status, 'done');
 assert.ok(op.data.freedBytes >= 1);
 const replay = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-op-1' }, cookie: host });
 assert.equal(replay.r.status, 200);
 assert.equal(replay.data.status, 'done');
 assert.equal(replay.data.revision, clear.data.revision);
 assert.equal(replay.data.epoch, clear.data.epoch);
 assert.equal((await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-op-2' }, cookie: host })).r.status, 409);
 assert.equal((await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: state.data.chat.revision, operationId: 'clear-op-3' }, cookie: host })).r.status, 202);
 assert.equal(message.id.length > 0, true);
});

test('clear rejects non-host', async () => {
 const host = await login();
 const device = await pair(host, 'Не главный');
 const preview = await req('/api/chat/clear/preview', { cookie: device });
 assert.equal(preview.r.status, 403);
 const clear = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: 0, operationId: 'clear-denied' }, cookie: device });
 assert.equal(clear.r.status, 403);
});

test('clear removes orphan part files and reports deletion revision', async () => {
 const host = await login();
 const device = await pair(host, 'Временный файл');
 await upload(device, 'kept.txt', 'clear-part-1');
 const filesDir = [path.join(dir, 'files'), path.join(dir, 'host', 'files')].find(candidate => fs.existsSync(candidate));
 assert.ok(filesDir, 'files directory not found');
 fs.writeFileSync(path.join(filesDir, 'orphan.part'), 'partial');
 const preview = await req('/api/chat/clear/preview', { cookie: host });
 assert.ok(preview.data.tempFiles >= 1);
 const clear = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-part-op' }, cookie: host });
 assert.equal(clear.r.status, 202, JSON.stringify(clear.data) + logs);
 assert.equal(clear.data.status, 'done');
 assert.equal(clear.data.tempFiles, 0);
 assert.equal(typeof clear.data.deletionRevision, 'number');
 assert.equal(fs.readdirSync(filesDir).filter(name => name.endsWith('.part')).length, 0);
});

test('restart clears a partial clear and starts an empty session', async () => {
 const host = await login();
 const device = await pair(host, 'Занятый файл');
 const attachment = await upload(device, 'locked.txt', 'clear-locked-1');
 const disk = [path.join(dir, 'files', attachment.file.id), path.join(dir, 'host', 'files', attachment.file.id)].find(candidate => fs.existsSync(candidate));
 assert.ok(disk, 'uploaded file path not found');
 fs.rmSync(disk, { force: true });
 fs.mkdirSync(disk);
 fs.writeFileSync(path.join(disk, 'blocked'), 'x');
 const preview = await req('/api/chat/clear/preview', { cookie: host });
 const oldSession = preview.data.sessionId;
 const clear = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-locked-op' }, cookie: host });
 assert.equal(clear.r.status, 202);
 assert.equal(clear.data.cleanupPending, true);
 assert.equal(clear.data.status, 'partial');
 const operation = await req('/api/operations/clear-locked-op', { cookie: host });
 assert.equal(operation.data.status, 'partial');
 assert.equal((await req(`/files/${attachment.file.id}`, { cookie: device })).r.status, 404);
 const repeated = await req(`/api/messages/${attachment.id}`, { method: 'DELETE', cookie: host });
 assert.equal(repeated.r.status, 200);
 assert.equal(repeated.data.cleanupPending, true);
 assert.equal(repeated.data.freedBytes, 0);
 fs.rmSync(disk, { recursive: true, force: true });
 fs.writeFileSync(disk, 'payload');
 await stop();
 await start();
 const state = await req('/api/state', { cookie: host });
 assert.equal(state.data.total, 0);
 assert.notEqual(state.data.chat.sessionId, oldSession);
 assert.equal((await req('/api/operations/clear-locked-op', { cookie: host })).r.status, 404);
 assert.equal(fs.existsSync(disk), false);
});

test('clear cancels an in-flight upload', async () => {
 const host = await login();
 const device = await pair(host, 'Передача');
 const preview = await req('/api/chat/clear/preview', { cookie: host });
 const socket = net.connect(port, '127.0.0.1');
 socket.on('error', () => {});
 await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
 socket.write(`POST /api/files?name=slow.bin&requestId=clear-slow-1 HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nCookie: ${device}\r\nX-Ryadom: 1\r\nContent-Type: application/octet-stream\r\nContent-Length: 1048576\r\nConnection: close\r\n\r\n`);
 socket.write(Buffer.alloc(1024, 1));
 await new Promise(r => setTimeout(r, 200));
 const clear = await req('/api/chat/clear', { method: 'POST', body: { confirm: true, revision: preview.data.revision, operationId: 'clear-slow-op' }, cookie: host });
 assert.equal(clear.r.status, 202, JSON.stringify(clear.data) + logs);
 await new Promise(r => setTimeout(r, 400));
 const state = await req('/api/state', { cookie: device });
 assert.equal(state.data.messages.length, 0);
 assert.equal((await req('/api/chat/clear/preview', { cookie: host })).data.tempFiles, 0);
 socket.destroy();
});
test('host stores encrypted archive imports without decrypting them', async () => {
 const host = await login();
 const archiveId = '11111111-1111-4111-8111-111111111111';
 const rootDigest = 'cm9vdC1kaWdlc3Q=';
 const payload = Buffer.from('RYDMAR01 encrypted archive bytes');
 const upload = await fetch(`${base}/api/host/imports?archiveId=${archiveId}&rootDigest=${encodeURIComponent(rootDigest)}`, {
  method: 'POST', headers: { Cookie: host, 'X-Ryadom': '1', 'Content-Type': 'application/vnd.ryadom.archive' }, body: payload
 });
 const uploadText = await upload.text();
 assert.equal(upload.status, 201, uploadText);
 const item = JSON.parse(uploadText);
 const list = await req('/api/host/imports', { cookie: host });
 assert.equal(list.r.status, 200);
 assert.ok(list.data.imports.some(x => x.id === item.id));
 const content = await fetch(`${base}/api/host/imports/${item.id}/content`, { headers: { Cookie: host } });
 assert.equal(content.status, 200);
 assert.deepEqual(Buffer.from(await content.arrayBuffer()), payload);
 const duplicate = await fetch(`${base}/api/host/imports?archiveId=${archiveId}&rootDigest=${encodeURIComponent(rootDigest)}`, {
  method: 'POST', headers: { Cookie: host, 'X-Ryadom': '1', 'Content-Type': 'application/vnd.ryadom.archive' }, body: payload
 });
 assert.equal(duplicate.status, 409);
 assert.equal((await req(`/api/host/imports/${item.id}`, { method: 'DELETE', cookie: host })).r.status, 200);
});
