'use strict';

/* Quiet Signal shell behaviour. Kept separate from app.js so the existing
   chat contract stays untouched while the new navigation is introduced. */
(function () {
  const app = () => document.getElementById('app');
  const railAvatar = () => document.getElementById('rail-avatar');
  const profileInitial = () => document.getElementById('profile-initial');

  function closeContext() {
    const root = app();
    if (!root) return;
    root.classList.remove('mobile-context-open');
    const menu = document.getElementById('mobile-menu');
    if (menu) menu.setAttribute('aria-expanded', 'false');
  }

  function openContext() {
    const root = app();
    if (!root) return;
    root.classList.add('mobile-context-open');
    const menu = document.getElementById('mobile-menu');
    if (menu) menu.setAttribute('aria-expanded', 'true');
  }

  function toggleContext() {
    const root = app();
    if (!root) return;
    if (root.classList.contains('mobile-context-open')) closeContext();
    else openContext();
  }

  function openSettingsSafe() {
    closeContext();
    if (typeof window.openSettings === 'function') {
      window.openSettings();
    }
  }

  function openDownloadsSafe() {
    closeContext();
    const button = document.getElementById('downloads-button');
    if (button) button.click();
  }

  function markChats() {
    document.querySelectorAll('.mobile-nav button').forEach((button) => {
      const active = button.dataset.mobile === 'chats';
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  document.querySelectorAll('[data-rail]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.rail;
      if (action === 'chats') {
        closeContext();
        markChats();
      } else if (action === 'files') {
        openDownloadsSafe();
      } else {
        openSettingsSafe();
      }
    });
  });

  const menu = document.getElementById('mobile-menu');
  if (menu) menu.addEventListener('click', toggleContext);

  const nav = document.querySelector('.mobile-nav');
  if (nav) {
    nav.addEventListener('click', (event) => {
      const button = event.target.closest('[data-mobile]');
      if (!button) return;
      if (button.dataset.mobile === 'chats') {
        closeContext();
        markChats();
        const area = document.getElementById('scroll-area');
        if (area) area.scrollTop = area.scrollHeight;
      } else if (button.dataset.mobile === 'files') {
        openDownloadsSafe();
      } else {
        openSettingsSafe();
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeContext();
  });
  document.addEventListener('pointerdown', (event) => {
    const root = app();
    if (!root || !root.classList.contains('mobile-context-open')) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('.context-panel') || target.closest('#mobile-menu')) return;
    closeContext();
  }, true);

  function syncAvatar() {
    const source = profileInitial();
    const target = railAvatar();
    if (source && target) target.textContent = (source.textContent || 'Я').trim().slice(0, 1) || 'Я';
  }

  const source = profileInitial();
  if (source && window.MutationObserver) {
    new MutationObserver(syncAvatar).observe(source, { childList: true, characterData: true, subtree: true });
  }
  syncAvatar();

  /* Theme */
  const themeButtons = Array.from(document.querySelectorAll('[data-theme-choice]'));
  const themeMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let themeMode = 'system';
  try { themeMode = localStorage.getItem('ryadom-theme') || 'system'; } catch (e) {}
  function resolvedTheme(mode) {
    return mode === 'system' ? (themeMedia && themeMedia.matches ? 'dark' : 'light') : mode;
  }
  function applyTheme(mode, remember) {
    themeMode = mode;
    const actual = resolvedTheme(mode);
    document.documentElement.dataset.theme = actual;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', actual === 'dark' ? '#111216' : '#f4f4f6');
    themeButtons.forEach((button) => {
      const active = button.dataset.themeChoice === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    try { if (window.ryadom && typeof window.ryadom.setTheme === 'function') window.ryadom.setTheme(actual); } catch (e) {}
    if (remember) { try { localStorage.setItem('ryadom-theme', mode); } catch (e) {} }
  }
  themeButtons.forEach((button) => {
    button.addEventListener('click', () => applyTheme(button.dataset.themeChoice, true));
  });
  if (themeMedia) {
    const onScheme = () => { if (themeMode === 'system') applyTheme('system', false); };
    if (themeMedia.addEventListener) themeMedia.addEventListener('change', onScheme);
    else if (themeMedia.addListener) themeMedia.addListener(onScheme);
  }
  applyTheme(themeMode, false);

  /* Command palette */
  const palette = document.getElementById('command-palette');
  const commandInput = document.getElementById('command-input');
  const commandResults = document.getElementById('command-results');
  let commandItems = [];
  let commandIndex = 0;
  let paletteReturnFocus = null;

  function callGlobal(name, fallback) {
    try {
      if (typeof window[name] === 'function') return window[name]();
    } catch (e) {}
    if (fallback) fallback();
  }

  function commands() {
    return [
      { label: 'Свои устройства', hint: 'Общая лента', icon: 'chat', run: () => { if (typeof window.switchChat === 'function') window.switchChat('legacy'); } },
      { label: 'Новый личный диалог', hint: 'Только два устройства', icon: 'lock', run: () => callGlobal('openPrivateDialog') },
      { label: 'Новая группа', hint: 'Пригласить несколько', icon: 'users', run: () => callGlobal('openGroupDialog') },
      { label: 'Подключить устройство', hint: 'Код и адрес', icon: 'link', run: () => openSettingsSafe() },
      { label: 'Настройки', hint: 'Устройства и безопасность', icon: 'settings', run: () => openSettingsSafe() },
      { label: 'Файлы', hint: 'Папка загрузок', icon: 'download', run: () => openDownloadsSafe() },
      { label: 'Проверить обновления', hint: 'Версия и установка', icon: 'download', run: () => callGlobal('checkUpdatesFromApp') }
    ];
  }

  function renderCommands() {
    if (!commandResults) return;
    const query = (commandInput ? commandInput.value : '').trim().toLocaleLowerCase('ru');
    commandItems = commands().filter((item) => !query || (item.label + ' ' + item.hint).toLocaleLowerCase('ru').includes(query));
    commandIndex = Math.min(commandIndex, Math.max(0, commandItems.length - 1));
    commandResults.replaceChildren();
    if (!commandItems.length) {
      const empty = document.createElement('div');
      empty.className = 'command-empty';
      empty.textContent = 'Ничего не найдено';
      commandResults.append(empty);
      return;
    }
    commandItems.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'command-result' + (index === commandIndex ? ' selected' : '');
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', index === commandIndex ? 'true' : 'false');
      button.innerHTML = '<svg><use href="#i-' + item.icon + '"/></svg><span></span><small></small>';
      button.querySelector('span').textContent = item.label;
      button.querySelector('small').textContent = item.hint;
      button.addEventListener('click', () => runCommand(index));
      button.addEventListener('mousemove', () => { if (commandIndex !== index) { commandIndex = index; renderCommands(); } });
      commandResults.append(button);
    });
  }

  function openPalette() {
    if (!palette || !commandInput) return;
    paletteReturnFocus = document.activeElement;
    palette.hidden = false;
    const trigger = document.getElementById('command-trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    commandInput.value = '';
    commandIndex = 0;
    renderCommands();
    requestAnimationFrame(() => commandInput.focus());
  }

  function closePalette() {
    if (!palette || palette.hidden) return;
    palette.hidden = true;
    const trigger = document.getElementById('command-trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    if (paletteReturnFocus && typeof paletteReturnFocus.focus === 'function') paletteReturnFocus.focus();
  }

  function runCommand(index) {
    const item = commandItems[index];
    if (!item) return;
    closePalette();
    item.run();
  }

  const commandTrigger = document.getElementById('command-trigger');
  if (commandTrigger) commandTrigger.addEventListener('click', openPalette);
  if (palette) {
    palette.addEventListener('click', (event) => { if (event.target === palette) closePalette(); });
  }
  if (commandInput) {
    commandInput.addEventListener('input', () => { commandIndex = 0; renderCommands(); });
    commandInput.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); commandIndex = Math.min(commandIndex + 1, commandItems.length - 1); renderCommands(); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); commandIndex = Math.max(commandIndex - 1, 0); renderCommands(); }
      else if (event.key === 'Enter') { event.preventDefault(); runCommand(commandIndex); }
      else if (event.key === 'Escape') { event.preventDefault(); closePalette(); }
    });
  }
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (palette && !palette.hidden) closePalette();
      else openPalette();
    }
  });
})();
