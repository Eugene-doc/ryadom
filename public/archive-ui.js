/* Archive UI for the Quiet Signal settings. Ciphertext only goes to the host. */
(function () {
 'use strict';

 const archiveSection = document.getElementById('archive-section');
 const exportButton = document.getElementById('export-archive');
 const importInput = document.getElementById('import-archive');
 const archiveList = document.getElementById('archive-list');
 const viewDialog = document.getElementById('archive-view-dialog');
 const viewContent = document.getElementById('archive-view-content');
 const closeView = document.getElementById('close-archive-view');
 const exportDialog = document.getElementById('archive-export-dialog');
 const chatChoices = document.getElementById('archive-chat-choices');
 const includeFiles = document.getElementById('archive-include-files');
 const passwordInput = document.getElementById('archive-password');
 const passwordConfirm = document.getElementById('archive-password-confirm');
 const exportStatus = document.getElementById('archive-export-status');
 const exportRun = document.getElementById('archive-export-run');
 const exportCancel = document.getElementById('archive-export-cancel');
 const closeExport = document.getElementById('close-archive-export');
 if (!archiveSection || !exportButton || !importInput || !archiveList || !viewDialog) return;

 const byteText = (n) => n < 1024 ? n + ' Б' : n < 1024 * 1024 ? (n / 1024).toFixed(0) + ' КБ' : (n / 1024 / 1024).toFixed(1) + ' МБ';
 const dateText = (value) => { try { return new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }); } catch { return value || ''; } };
 const askPassword = (title) => {
  const first = prompt(title + '\nПароль не сохраняется. Минимум 10 символов.');
  if (first === null) return null;
  if (first.length < 10) { toast('Пароль должен быть не короче 10 символов'); return null; }
  const second = prompt('Повторите пароль');
  if (second !== first) { toast('Пароли не совпадают'); return null; }
  return first;
 };
 const download = (bytes, name) => {
  const blob = new Blob([bytes], { type: 'application/vnd.ryadom.archive' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
 };

 async function allMessages(room) {
  const list = [];
  let cursor = 0;
  for (;;) {
   const page = await api(`/api/messages?after=${cursor}&chatId=${encodeURIComponent(room.id)}`);
   list.push(...page);
   if (page.length < 100) break;
   cursor = page[page.length - 1].seq;
   if (list.length > 5000) throw new Error('Слишком много сообщений для одного архива');
  }
  for (const message of list) {
   if (!message.encrypted) continue;
   if (room.type === 'group') await decryptGroupMessage(message, room);
   else {
    const key = await ensureChatKey(room);
    await decryptPrivateMessage(message, key, room);
   }
   if (message.plain === 'Не удалось расшифровать сообщение') throw new Error('Не удалось расшифровать часть истории');
  }
  return list;
 }

 function archiveRoomTitle(room) { return room.type === 'group' ? (room.title || 'Группа') : room.type === 'private' ? chatTitle(room) : 'Свои устройства'; }
 function openExportDialog() {
  if (!me || !me.host) return toast('Экспорт доступен на главном устройстве');
  if (!window.RyadomArchive) return toast('Модуль архива не загрузился');
  const rooms = chats.filter((room) => room && (room.type !== 'legacy' || room.id === 'legacy'));
  if (!rooms.some((room) => room.id === 'legacy')) rooms.unshift({ id: 'legacy', type: 'legacy', title: 'Свои устройства' });
  chatChoices.replaceChildren();
  if (!rooms.length) return toast('Нет доступных чатов');
  for (const room of rooms) {
   const label = document.createElement('label');
   const input = document.createElement('input'); input.type = 'checkbox'; input.value = room.id; input.checked = room.id === activeChatId;
   label.append(input, document.createTextNode(archiveRoomTitle(room)));
   chatChoices.append(label);
  }
  includeFiles.checked = true; passwordInput.value = ''; passwordConfirm.value = ''; exportStatus.textContent = '';
  exportDialog.showModal();
  setTimeout(() => passwordInput.focus(), 30);
 }
 async function buildArchive(password, rooms, withFiles) {
  const manifest = { format: 1, protocol: 6, createdAt: new Date().toISOString(), chats: [], messages: 0, files: [] };
  const entries = [];
  let totalFiles = 0;
  for (const room of rooms) {
   exportStatus.textContent = 'Читаем ' + archiveRoomTitle(room) + '…';
   const list = await allMessages(room);
   manifest.chats.push({ id: room.id, type: room.type, title: archiveRoomTitle(room), messages: list.length });
   manifest.messages += list.length;
   for (const message of list) {
    let fileRecord = null;
    if (message.file && withFiles) {
     if (room.type !== 'private') throw new Error('Архив вложений групп пока не поддерживается');
     const key = await ensureChatKey(room);
     const blob = await decryptPrivateFile(message, key, room);
     const bytes = new Uint8Array(await blob.arrayBuffer());
     totalFiles += bytes.length;
     if (totalFiles > 128 * 1024 * 1024) throw new Error('Вложения больше 128 МБ пока не помещаются в архив');
     const index = entries.length;
     entries.push({ type: 'file', bytes });
     fileRecord = { entry: index, name: message.fileMeta?.name || 'file', mime: message.fileMeta?.mime || 'application/octet-stream', size: bytes.length };
     manifest.files.push({ chatId: room.id, messageId: message.id, name: fileRecord.name, mime: fileRecord.mime, size: bytes.length, entry: index });
    }
    entries.push({ type: 'message', bytes: new TextEncoder().encode(JSON.stringify({
     chatId: room.id, id: message.id, deviceId: message.deviceId, deviceName: message.deviceName, created: message.created,
     seq: message.seq, text: message.file ? '' : (message.plain || ''), file: fileRecord
    })) });
   }
  }
  exportStatus.textContent = 'Шифруем архив…';
  return window.RyadomArchive.create({ password, manifest, entries });
 }
 async function runExport() {
  if (!me || !me.host) return toast('Экспорт доступен на главном устройстве');
  const rooms = Array.from(chatChoices.querySelectorAll('input:checked')).map((input) => chats.find((room) => room.id === input.value) || (input.value === 'legacy' ? { id: 'legacy', type: 'legacy', title: 'Свои устройства' } : null)).filter(Boolean);
  if (!rooms.length) return toast('Выберите хотя бы один чат');
  const password = passwordInput.value;
  if (password.length < 10) return toast('Пароль должен быть не короче 10 символов');
  if (password !== passwordConfirm.value) return toast('Пароли не совпадают');
  exportRun.disabled = true; exportRun.textContent = 'Готовим…';
  try {
   const bytes = await buildArchive(password, rooms, includeFiles.checked);
   const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
   download(bytes, `ryadom-${stamp}.ryadom`);
   exportDialog.close();
   toast('Архив готов');
  } catch (error) {
   exportStatus.textContent = error.message || 'Не удалось создать архив';
   toast(error.message || 'Не удалось создать архив');
  } finally {
   exportRun.disabled = false; exportRun.textContent = 'Экспортировать';
  }
 }
 async function importFile(file) {
  if (!me || !me.host) return toast('Импорт доступен на главном устройстве');
  if (!window.RyadomArchive) return toast('Модуль архива не загрузился');
  const password = prompt('Пароль импортируемого архива');
  if (password === null) return;
  try {
   const bytes = new Uint8Array(await file.arrayBuffer());
   const opened = await window.RyadomArchive.open(bytes, password);
   const count = Number(opened.manifest?.messages || 0);
   if (!confirm(`Импортировать архив от ${opened.manifest?.createdAt ? dateText(opened.manifest.createdAt) : 'неизвестной даты'}?\nСообщений: ${count}. Архив будет доступен только для чтения.`)) return;
   const response = await fetch(`/api/host/imports?archiveId=${encodeURIComponent(opened.archiveId)}&rootDigest=${encodeURIComponent(opened.commit.root)}`, {
    method: 'POST', headers: { 'X-Ryadom': '1', 'Content-Type': 'application/vnd.ryadom.archive' }, body: bytes
   });
   let data = {}; try { data = await response.json(); } catch {}
   if (!response.ok) throw new Error(data.error || 'Импорт не удался');
   toast('Архив импортирован');
   await renderList();
  } catch (error) {
   toast(error.message || 'Не удалось импортировать архив');
  } finally {
   importInput.value = '';
  }
 }

 async function viewImport(id) {
  const password = prompt('Пароль архива');
  if (password === null) return;
  try {
   const response = await fetch(`/api/host/imports/${encodeURIComponent(id)}/content`, { headers: { 'X-Ryadom': '1' } });
   if (!response.ok) throw new Error('Архив недоступен');
   const opened = await window.RyadomArchive.open(new Uint8Array(await response.arrayBuffer()), password);
   viewContent.replaceChildren();
   const meta = document.createElement('p');
   meta.className = 'archive-view-meta';
   meta.textContent = `${opened.manifest?.chat?.title || 'Чат'} · ${opened.manifest?.messages || 0} сообщений · ${dateText(opened.manifest?.createdAt)}`;
   viewContent.append(meta);
   const files = new Map((opened.manifest?.files || []).map((item) => [item.messageId, item]));
   for (const entry of opened.entries) {
    if (entry.type !== 'message') continue;
    let message; try { message = JSON.parse(new TextDecoder().decode(entry.bytes)); } catch { continue; }
    const row = document.createElement('div');
    row.className = 'archive-view-message';
    const author = document.createElement('strong');
    author.textContent = `${message.deviceName || 'Устройство'} · ${dateText(message.created)}`;
    row.append(author);
    if (message.text) { const text = document.createElement('p'); text.textContent = message.text; row.append(text); }
    const file = message.file || files.get(message.id);
    if (file) {
     const button = document.createElement('button');
     button.className = 'button secondary';
     button.type = 'button';
     button.textContent = `Скачать ${file.name || 'файл'}`;
     button.onclick = () => {
      const fileEntry = opened.entries[file.entry];
      if (!fileEntry || fileEntry.type !== 'file') return toast('Файл отсутствует в архиве');
      const blob = new Blob([fileEntry.bytes], { type: file.mime || 'application/octet-stream' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob); link.download = file.name || 'file'; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
     };
     row.append(button);
    }
    viewContent.append(row);
   }
   viewDialog.showModal();
  } catch (error) {
   toast(error.message || 'Не удалось открыть архив');
  }
 }

 async function renderList() {
  if (!me || !me.host) { archiveSection.hidden = true; return; }
  archiveSection.hidden = false;
  try {
   const data = await api('/api/host/imports');
   archiveList.replaceChildren();
   if (!data.imports.length) { archiveList.append(el('p', 'archive-empty', 'Импортированных архивов нет.')); return; }
   for (const item of data.imports) {
    const row = el('div', 'archive-row');
    row.append(el('span', '', dateText(item.created)), el('small', '', byteText(item.size)));
    const view = el('button', 'text-button', 'Открыть'); view.type = 'button'; view.onclick = () => viewImport(item.id);
    const remove = el('button', 'text-button danger', 'Удалить'); remove.type = 'button'; remove.onclick = async () => {
     if (!confirm('Удалить импортированный архив?')) return;
     try { await api('/api/host/imports/' + encodeURIComponent(item.id), 'DELETE'); await renderList(); } catch (error) { toast(error.message); }
    };
    row.append(view, remove); archiveList.append(row);
   }
  } catch (error) { archiveList.replaceChildren(el('p', 'archive-empty', error.message || 'Список недоступен')); }
 }

 exportButton.addEventListener('click', openExportDialog);
 exportRun.addEventListener('click', runExport);
 exportCancel.addEventListener('click', () => exportDialog.close());
 closeExport.addEventListener('click', () => exportDialog.close());
 exportDialog.addEventListener('click', (event) => { if (event.target === exportDialog) exportDialog.close(); });
 importInput.addEventListener('change', () => { const file = importInput.files[0]; if (file) importFile(file); });
 closeView.addEventListener('click', () => viewDialog.close());
 viewDialog.addEventListener('click', (event) => { if (event.target === viewDialog) viewDialog.close(); });
 document.getElementById('settings-dialog')?.addEventListener('toggle', (event) => { if (event.target.open) renderList(); });
 renderList();
})();
