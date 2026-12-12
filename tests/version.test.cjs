'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('0.8.18 versions and protocol are consistent', () => {
 const pkg = JSON.parse(read('package.json'));
 const server = read('server.cjs');
 assert.equal(pkg.version, '0.8.18');
 assert.match(server, /const VERSION = '0\.8\.18'/);
 assert.match(server, /const PROTOCOL = 6/);
 assert.match(read('windows/AssemblyInfo.cs'), /0\.8\.18\.0/);
 assert.match(read('windows/RolePicker.cs'), /UpdateChecker\.CurrentVersion\.ToString\(3\)/);
 assert.match(read('public/index.html'), /ВЕРСИЯ 0\.8\.18/);
 assert.match(read('android/AndroidManifest.xml'), /versionCode="41"/);
 assert.match(read('android/AndroidManifest.xml'), /versionName="0\.8\.18"/);
 const host = read('android/src/local/ryadom/chat/ChatHost.java');
 assert.match(host, /VERSION="0\.8\.18"/);
 assert.match(host, /PROTOCOL=6/);
 assert.match(read('android/src/local/ryadom/chat/MainActivity.java'), /BesideBox "\+ChatHost\.VERSION/);
 assert.match(read('scripts/build-windows.cjs'), /BesideBox-Windows-\$\{version\}\.exe/);
 assert.match(read('scripts/build-android.ps1'), /BesideBox-Android-\$Version\.apk/);
 assert.match(read('scripts/sign-release.ps1'), /BesideBox-Windows-\*\.exe/);
});
