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

 async function exportCurrent() {
  if (!me || !me.host) return toast('Экспорт доступен на главном устройстве');
  const room = chatMeta();
  if (!room) return toast('Выберите чат');
  if (!window.RyadomArchive) return toast('Модуль архива не загрузился');
  const password = askPassword('Пароль архива');
  if (!password) return;
  exportButton.disabled = true;
  exportButton.textContent = 'Готовим…';
  try {
   const list = await allMessages(room);
   const manifest = {
    format: 1,
    protocol: 6,
    createdAt: new Date().toISOString(),
    chat: { id: room.id, type: room.type, title: room.title || (room.type === 'private' ? 'Личный чат' : 'Группа') },
    messages: list.length,
    files: []
   };
   const entries = [];
   let totalFiles = 0;
   for (const message of list) {
    let fileRecord = null;
    if (message.file) {
     if (room.type !== 'private') throw new Error('Архив вложений групп пока не поддерживается');
     const key = await ensureChatKey(room);
     const blob = await decryptPrivateFile(message, key, room);
     const bytes = new Uint8Array(await blob.arrayBuffer());
     totalFiles += bytes.length;
     if (totalFiles > 128 * 1024 * 1024) throw new Error('Вложения больше 128 МБ пока не помещаются в архив');
     const index = entries.length;
     entries.push({ type: 'file', bytes });
     fileRecord = { entry: index, name: message.fileMeta?.name || 'file', mime: message.fileMeta?.mime || 'application/octet-stream', size: bytes.length };
     manifest.files.push({ messageId: message.id, name: fileRecord.name, mime: fileRecord.mime, size: bytes.length, entry: index });
    }
    entries.push({ type: 'message', bytes: new TextEncoder().encode(JSON.stringify({
     id: message.id, deviceId: message.deviceId, deviceName: message.deviceName, created: message.created,
     seq: message.seq, text: message.file ? '' : (message.plain || ''), file: fileRecord
    })) });
   }
   const bytes = await window.RyadomArchive.create({ password, manifest, entries });
   const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
   download(bytes, `ryadom-${stamp}.ryadom`);
   toast('Архив готов: ' + manifest.messages + ' сообщений');
  } catch (error) {
   toast(error.message || 'Не удалось создать архив');
  } finally {
   exportButton.disabled = false;
   exportButton.textContent = 'Экспортировать чат…';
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

 exportButton.addEventListener('click', exportCurrent);
 importInput.addEventListener('change', () => { const file = importInput.files[0]; if (file) importFile(file); });
 closeView.addEventListener('click', () => viewDialog.close());
 viewDialog.addEventListener('click', (event) => { if (event.target === viewDialog) viewDialog.close(); });
 document.getElementById('settings-dialog')?.addEventListener('toggle', (event) => { if (event.target.open) renderList(); });
 renderList();
})();
