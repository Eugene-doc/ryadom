# UI Contract Baseline — Quiet Signal

Дата: 8 декабря 2026  
Репозиторий: `C:\Users\octor\OneDrive\Documents\ChatGPT\Программа чат`  
Базовая версия: **0.7.3**, коммит `347c359`  
Цель: зафиксировать DOM/JS-контракты до перестройки оболочки.

## 1. Исходное состояние

| Показатель | Значение |
|---|---:|
| `npm test` | **47/47 pass** |
| `public/index.html` | 94 строки |
| `public/style.css` | 3 строки, основная — одна длинная |
| HTML `id` всего | 148 |
| Из них ID приложения | 129 |
| SVG-символов | 19 |
| JS-ссылок через `$('…')` | 124 |
| Прямых обработчиков `onclick/onsubmit/oninput/onchange` | 54 |
| `addEventListener` на ID | 2 |

## 2. Что нельзя ломать

### 2.1. Критические ID по зонам

**Каркас и навигация**

`app`, `join-screen`, `join-form`, `join-button`, `join-error`, `join-pending`, `all-room`, `chat-list`, `device-list`, `device-count`, `profile-button`, `profile-initial`, `profile-name`, `sidebar-connect`, `mobile-settings`, `new-private-chat`, `new-group-chat`.

**Чат и композер**

`messages`, `scroll-area`, `empty`, `no-results`, `message-form`, `message-input`, `send-button`, `attach-button`, `file-input`, `attachment-list`, `drop-overlay`, `load-older`, `search-toggle`, `search-bar`, `search`, `search-close`, `tab-all`, `tab-media`, `e2ee-label`, `connection-dot`, `connection-text`, `connection-banner`, `header-clear-chat-button`, `group-members-button`, `open-invitations`, `invitations-banner`, `invitation-count`.

**Настройки, pairing, доверие**

`settings-dialog`, `close-settings`, `dialog-title`, `pairing-section`, `server-addresses`, `no-address`, `pairing-code`, `copy-code`, `pairing-expiry`, `new-code`, `disable-pairing`, `client-info`, `tls-state`, `pending-section`, `pending-list`, `rename-form`, `rename-input`, `settings-count`, `settings-devices`, `forget-offline`, `host-security`, `tls-fingerprint`, `storage-info`, `logout-all`, `chat-stats`, `clear-chat-button`, `host-events`, `clear-events-button`, `app-version`, `update-status`, `check-updates-button`, `change-role-button`, `logout-button`, `stop-button`.

**Диалоги**

`delete-dialog`, `delete-summary`, `delete-confirm`, `delete-cancel`, `delete-cancel-x`, `clear-dialog`, `clear-dialog-title`, `clear-dialog-warning`, `clear-summary`, `clear-confirm`, `clear-cancel`, `clear-cancel-x`, `private-dialog`, `private-devices`, `private-cancel`, `private-cancel-x`, `safety-dialog`, `safety-number`, `safety-copy`, `safety-confirm`, `safety-later`, `safety-close`, `group-dialog`, `group-title`, `group-devices`, `group-create`, `group-cancel`, `group-cancel-x`, `invitations-dialog`, `invitations-list`, `invitations-close`, `members-dialog`, `members-title`, `members-list`, `members-invite`, `members-leave`, `members-close`, `invite-dialog`, `invite-devices`, `invite-send`, `invite-cancel`, `invite-cancel-x`, `image-dialog`, `full-image`, `full-image-download`, `close-image`, `toast`.

**Иконки**

`i-arrow`, `i-chat`, `i-check`, `i-close`, `i-copy`, `i-download`, `i-file`, `i-image`, `i-link`, `i-lock`, `i-monitor`, `i-phone`, `i-play`, `i-plus`, `i-search`, `i-settings`, `i-trash`, `i-users`, `i-wifi`.

### 2.2. Классы, которые создаёт `app.js`

Их нельзя переименовывать без синхронной правки JS/CSS:

`message-row`, `own`, `message-avatar`, `message-content`, `message-author`, `bubble`, `message-text`, `message-footer`, `message-copy`, `message-delete`, `day-label`, `chat-list-room`, `chat-list-text`, `selected`, `unread`, `device-row`, `device-detail`, `small-dot`, `online`, `offline`, `settings-device`, `group-choice`, `member-row`, `field-hint`, `icon-button`, `button`, `secondary`, `text-button`, `danger`, `avatar`, `server-address`, `attachment-item`, `attachment-info`, `attachment-name`, `attachment-status`, `failed`, `file-details`, `file-icon`, `file-info`, `file-name`, `file-size`, `file-download`, `media-button`, `media-preview`, `revoke`.

### 2.3. Прямые обработчики

`all-room.onclick`, `attach-button.onclick`, `change-role-button.onclick`, `check-updates-button.onclick`, `clear-cancel.onclick`, `clear-cancel-x.onclick`, `clear-chat-button.onclick`, `clear-confirm.onclick`, `clear-events-button.onclick`, `close-image.onclick`, `close-settings.onclick`, `copy-code.onclick`, `delete-cancel.onclick`, `delete-cancel-x.onclick`, `delete-confirm.onclick`, `disable-pairing.onclick`, `downloads-button.onclick`, `e2ee-label.onclick`, `file-input.onchange`, `forget-offline.onclick`, `group-cancel.onclick`, `group-cancel-x.onclick`, `group-create.onclick`, `group-members-button.onclick`, `header-clear-chat-button.onclick`, `invitations-close.onclick`, `invite-cancel.onclick`, `invite-cancel-x.onclick`, `invite-send.onclick`, `join-form.onsubmit`, `load-older.onclick`, `logout-all.onclick`, `logout-button.onclick`, `members-close.onclick`, `members-invite.onclick`, `members-leave.onclick`, `message-form.onsubmit`, `message-input.oninput`, `new-code.onclick`, `new-group-chat.onclick`, `new-private-chat.onclick`, `open-invitations.onclick`, `pair-code.oninput`, `private-cancel.onclick`, `private-cancel-x.onclick`, `rename-form.onsubmit`, `safety-close.onclick`, `safety-confirm.onclick`, `safety-copy.onclick`, `safety-later.onclick`, `search.oninput`, `search-close.onclick`, `search-toggle.onclick`, `stop-button.onclick`, `tab-all.onclick`, `tab-media.onclick`.

Дополнительно:

- `settings-dialog` → `close`;
- `image-dialog` → `close`.

### 2.4. Функции, которые будет вызывать новая оболочка

Существующие глобальные функции: `switchChat`, `openSettings`, `openPrivateDialog`, `openGroupDialog`, `openInvitations`, `openInviteDialog`, `checkUpdatesFromApp`, `toast`, `setFilter`, `renderChats`, `renderMessages`, `renderDevices`, `sync`, `connectEvents`, `window.ryadom.openDownloads` (native bridge), `copy`.

Если новая оболочка вызывает их из `ui-shell.js`, они должны оставаться доступными в глобальной области или быть явно экспортированы.

### 2.5. Запреты на переименование

- Любой `id` из списка выше.
- Любой класс из `2.2`, который создаёт `app.js`.
- `window.ryadom` и его методы `appVersion`, `deviceId`, `deviceToken`, `saveRoster`, `openDownloads`, `checkUpdates`.
- CSS-селекторы, которые используются в `app.js` через `classList`/`querySelector` (проверять по карте).

## 3. Текущие ограничения среды

- Приложение в установленной 0.7.3 сейчас в режиме **client**, target `192.168.1.113:4280`; активного главного в этой сессии нет.
- Для baseline поднят **изолированный временный host** на `127.0.0.1:4299` с пустой data-папкой; снят текущий desktop-shell в пустом состоянии.
- `baseline-desktop.png` — 1264×805 (фактический viewport браузера; target 1280×800). Это текущая оболочка, не новый дизайн.
- Мобильный baseline 390×844 не снят: CDP-метрики не применились к активному окну, а подменять его скриншотом desktop нельзя. Это остаётся отдельным подпунктом перед M2, а не считается выполненным.

## 4. Следующие шаги

1. Снять mobile baseline 390×844 на host-сеансе или через дизайн-воркбенч.
2. Перед M2 сравнить текущий desktop shell с новым макетом.
3. После утверждения M1 переходить к Task 3.
