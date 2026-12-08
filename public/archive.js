/* Ryadom archive v1. Browser + Node UMD, no dependencies.
   The container is AES-256-GCM authenticated and intentionally not a ZIP. */
(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory(root);
 else root.RyadomArchive = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
 'use strict';

 const encoder = new TextEncoder();
 const decoder = new TextDecoder();
 const MAGIC = new Uint8Array([82, 89, 68, 77, 65, 82, 48, 49]); // RYDMAR01
 const ZERO_HASH = new Uint8Array(32);
 const DEFAULT_ITERATIONS = 600000;
 const DEFAULT_CHUNK_BYTES = 1024 * 1024;
 const MAX_HEADER_BYTES = 64 * 1024;
 const MAX_FRAME_EXTRA = 64 * 1024;
 const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;
 const MAX_ENTRIES = 1000000;
 const MIN_ITERATIONS = 1;
 const MAX_ITERATIONS = 2000000;
 const webcrypto = root.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : null);

 function hasCrypto() { return !!(webcrypto && webcrypto.subtle && webcrypto.getRandomValues); }
 function randomBytes(length) { const out = new Uint8Array(length); webcrypto.getRandomValues(out); return out; }
 function randomId() {
  if (webcrypto.randomUUID) return webcrypto.randomUUID();
  return Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
 }
 function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === 'string') return encoder.encode(value);
  throw new Error('Ожидались байты');
 }
 function concat(parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
 }
 function u32(value) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, false);
  return out;
 }
 function u64(value) {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  const high = Math.floor(value / 0x100000000);
  view.setUint32(0, high, false);
  view.setUint32(4, value - high * 0x100000000, false);
  return out;
 }
 function readU32(bytes, offset) {
  if (offset + 4 > bytes.length) throw new Error('Архив обрезан');
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
 }
 function base64(bytes) {
  if (typeof btoa === 'function') {
   let text = '';
   for (const byte of bytes) text += String.fromCharCode(byte);
   return btoa(text);
  }
  return Buffer.from(bytes).toString('base64');
 }
 function fromBase64(value) {
  if (typeof atob === 'function') {
   const binary = atob(String(value));
   const out = new Uint8Array(binary.length);
   for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
   return out;
  }
  return new Uint8Array(Buffer.from(String(value), 'base64'));
 }
 async function sha256(bytes) { return new Uint8Array(await webcrypto.subtle.digest('SHA-256', bytes)); }
 function sameBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
 }
 function fail(message) { throw new Error(message); }
 function passwordBytes(password) {
  if (typeof password !== 'string' || password.length < 10) fail('Пароль должен быть не короче 10 символов');
  const bytes = encoder.encode(password);
  if (bytes.length > 1024) fail('Пароль слишком длинный');
  return bytes;
 }
 async function deriveKey(password, salt, iterations) {
  const material = await webcrypto.subtle.importKey('raw', passwordBytes(password), 'PBKDF2', false, ['deriveKey']);
  return webcrypto.subtle.deriveKey(
   { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
   material,
   { name: 'AES-GCM', length: 256 },
   false,
   ['encrypt', 'decrypt']
  );
 }
 function aad(headerHash, index, previousHash) {
  return concat([headerHash, u64(index), previousHash]);
 }
 async function frameHash(nonce, ciphertext) { return sha256(concat([nonce, ciphertext])); }

 function headerObject(iterations, salt, chunkBytes, archiveId) {
  return {
   format: 1,
   protocol: 5,
   cipher: 'AES-256-GCM',
   kdf: 'PBKDF2-HMAC-SHA256',
   iterations,
   salt: base64(salt),
   chunkBytes,
   archiveId
  };
 }
 function writeHeader(header, salt) {
  const bytes = encoder.encode(JSON.stringify(header));
  if (bytes.length > MAX_HEADER_BYTES) fail('Заголовок архива слишком большой');
  return { headerBytes: bytes, salt };
 }

 async function create(options) {
  if (!hasCrypto()) fail('WebCrypto недоступен');
  const opts = options || {};
  if (!opts.manifest || typeof opts.manifest !== 'object') fail('Нет manifest');
  const manifestBytes = encoder.encode(JSON.stringify(opts.manifest));
  if (manifestBytes.length > MAX_MANIFEST_BYTES) fail('Manifest слишком большой');
  const entries = Array.isArray(opts.entries) ? opts.entries : [];
  if (entries.length > MAX_ENTRIES) fail('Слишком много записей');
  const iterations = opts.iterations === undefined ? DEFAULT_ITERATIONS : Number(opts.iterations);
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) fail('Некорректное число итераций');
  const chunkBytes = opts.chunkBytes === undefined ? DEFAULT_CHUNK_BYTES : Number(opts.chunkBytes);
  if (!Number.isInteger(chunkBytes) || chunkBytes < 1024 || chunkBytes > 16 * 1024 * 1024) fail('Некорректный размер chunk');
  const maxFrame = chunkBytes + MAX_FRAME_EXTRA;
  const salt = randomBytes(16);
  const archiveId = opts.archiveId || randomId();
  const header = headerObject(iterations, salt, chunkBytes, archiveId);
  const { headerBytes } = writeHeader(header, salt);
  const headerHash = await sha256(headerBytes);
  const key = await deriveKey(opts.password, salt, iterations);
  const frames = [];
  let previousHash = ZERO_HASH;
  let index = 0;
  let entryBytes = 0;

  async function addFrame(plaintext) {
   const nonce = randomBytes(12);
   const ciphertext = new Uint8Array(await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad(headerHash, index, previousHash), tagLength: 128 },
    key,
    plaintext
   ));
   if (ciphertext.length > maxFrame) fail('Фрейм больше допустимого размера');
   const hash = await frameHash(nonce, ciphertext);
   frames.push(concat([u32(ciphertext.length), nonce, ciphertext]));
   previousHash = hash;
   index++;
  }

  await addFrame(concat([new Uint8Array([0]), manifestBytes]));
  for (const entry of entries) {
   const type = encoder.encode(String(entry && entry.type || ''));
   if (!type.length || type.length > 255) fail('Некорректный тип записи');
   const bytes = toBytes(entry && entry.bytes);
   entryBytes += bytes.length;
   await addFrame(concat([new Uint8Array([1]), new Uint8Array([type.length]), type, bytes]));
  }
  const root = previousHash;
  const commit = encoder.encode(JSON.stringify({ frames: frames.length + 1, bytes: entryBytes, root: base64(root) }));
  await addFrame(concat([new Uint8Array([2]), commit]));

  return concat([MAGIC, u32(headerBytes.length), headerBytes, ...frames]);
 }

 async function open(bytes, password, options) {
  if (!hasCrypto()) fail('WebCrypto недоступен');
  const input = toBytes(bytes);
  const opts = options || {};
  const maxBytes = opts.maxBytes === undefined ? 1024 * 1024 * 1024 : Number(opts.maxBytes);
  if (!Number.isFinite(maxBytes) || input.length > maxBytes) fail('Архив больше допустимого размера');
  if (input.length < MAGIC.length + 4) fail('Архив обрезан');
  if (!sameBytes(input.subarray(0, 8), MAGIC)) fail('Неизвестный формат архива');
  const headerLength = readU32(input, 8);
  if (headerLength <= 0 || headerLength > MAX_HEADER_BYTES) fail('Некорректный заголовок');
  if (12 + headerLength > input.length) fail('Заголовок обрезан');
  const headerBytes = input.subarray(12, 12 + headerLength);
  let header;
  try { header = JSON.parse(decoder.decode(headerBytes)); } catch { fail('Заголовок архива повреждён'); }
  if (!header || header.format !== 1 || header.protocol !== 5 || header.cipher !== 'AES-256-GCM' || header.kdf !== 'PBKDF2-HMAC-SHA256') fail('Неподдерживаемый формат архива');
  const iterations = Number(header.iterations);
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) fail('Некорректное число итераций');
  const salt = fromBase64(header.salt);
  if (salt.length !== 16) fail('Некорректная соль');
  const chunkBytes = Number(header.chunkBytes);
  if (!Number.isInteger(chunkBytes) || chunkBytes < 1024 || chunkBytes > 16 * 1024 * 1024) fail('Некорректный размер chunk');
  const maxFrame = chunkBytes + MAX_FRAME_EXTRA;
  const headerHash = await sha256(headerBytes);
  const key = await deriveKey(password, salt, iterations);
  let offset = 12 + headerLength;
  let previousHash = ZERO_HASH;
  let index = 0;
  let manifest = null;
  let commit = null;
  const entries = [];
  let plainBytes = 0;

  while (offset < input.length) {
   if (offset + 4 > input.length) fail('Архив обрезан');
   const length = readU32(input, offset);
   offset += 4;
   if (length < 16 || length > maxFrame || offset + 12 + length > input.length) fail('Некорректный фрейм');
   const nonce = input.subarray(offset, offset + 12);
   offset += 12;
   const ciphertext = input.subarray(offset, offset + length);
   offset += length;
   let plaintext;
   try {
    plaintext = new Uint8Array(await webcrypto.subtle.decrypt(
     { name: 'AES-GCM', iv: nonce, additionalData: aad(headerHash, index, previousHash), tagLength: 128 },
     key,
     ciphertext
    ));
   } catch { fail('Неверный пароль или архив повреждён'); }
   const hash = await frameHash(nonce, ciphertext);
   if (commit) fail('После COMMIT есть лишние данные');
   if (plaintext.length < 1) fail('Пустой фрейм');
   const kind = plaintext[0];
   if (kind === 0) {
    if (index !== 0 || manifest !== null) fail('Manifest должен быть первым');
    try { manifest = JSON.parse(decoder.decode(plaintext.subarray(1))); } catch { fail('Manifest повреждён'); }
   } else if (kind === 1) {
    if (!manifest) fail('Запись до manifest');
    if (plaintext.length < 3) fail('Запись обрезана');
    const typeLength = plaintext[1];
    if (typeLength < 1 || 2 + typeLength > plaintext.length) fail('Некорректный тип записи');
    const type = decoder.decode(plaintext.subarray(2, 2 + typeLength));
    const entryBytes = plaintext.subarray(2 + typeLength);
    entries.push({ type, bytes: entryBytes });
    plainBytes += entryBytes.length;
    if (entries.length > (opts.maxEntries || MAX_ENTRIES)) fail('Слишком много записей');
   } else if (kind === 2) {
    if (commit) fail('Повторный COMMIT');
    try { commit = JSON.parse(decoder.decode(plaintext.subarray(1))); } catch { fail('COMMIT повреждён'); }
    if (!commit || commit.frames !== index + 1 || commit.bytes !== plainBytes) fail('COMMIT не совпадает');
    if (!sameBytes(fromBase64(commit.root), previousHash)) fail('Корень архива не совпадает');
   } else fail('Неизвестный тип фрейма');
   previousHash = hash;
   index++;
   if (index > (opts.maxFrames || MAX_ENTRIES + 2)) fail('Слишком много фреймов');
  }
  if (!manifest) fail('В архиве нет manifest');
  if (!commit) fail('В архиве нет COMMIT');
  return { header, manifest, entries, commit, archiveId: header.archiveId };
 }

 return { create, open, constants: { DEFAULT_ITERATIONS, DEFAULT_CHUNK_BYTES, MAX_HEADER_BYTES, MAX_ENTRIES } };
});
