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
})();
