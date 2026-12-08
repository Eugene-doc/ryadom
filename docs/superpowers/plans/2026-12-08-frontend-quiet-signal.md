# Quiet Signal Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended for independent tasks) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Пересобрать фронтенд «Рядом» в спокойную, современную оболочку Quiet Signal: новый рейл и контекстная панель, редакционная лента, настройки боковым листом, командная палитра, светлая/тёмная темы, мобильная навигация и аккуратный native-слой Windows — без переезда на фреймворк и без поломки существующего поведения.

**Architecture:** Сохраняем классический `HTML + CSS + JS` и все рабочие ID/классы, которые использует `app.js`. Сначала делаем точные макеты в дизайн-воркбенче, затем переносим их в `public/` слоями: токены → оболочка → чат → настройки → командная палитра → native chrome. Новые стили разделены по ответственности, старый `style.css` остаётся как источник правды до момента, когда новый слой полностью перекроет его.

**Tech Stack:** HTML5, CSS custom properties, vanilla JS, Node SEA, WebView2 (Chromium), Android WebView, WinForms/.NET Framework 4.0 для нативного слоя, Inno Setup для установщика.

**Spec:** `design/quiet-signal/index.html` — утверждённый визуальный борд. Этот план фиксирует решения, которые нельзя менять по ходу без согласования.

---

## Design Contract

### Характер

«Тихий инструмент, не ещё один чат». Спокойный, точный, локальный. Один кобальтовый акцент, много воздуха, тонкие линии, почти без теней. Главный статус продукта — **домашняя сеть, свои устройства, эфемерная история** — виден в верхней строке, а не спрятан в настройках.

### Роли цвета

| Роль | Использование |
|---|---|
| Тёплый фон | общий фон страницы |
| Поверхность | чат, панели, боковые листы |
| Чернила | основной текст |
| Вторичный | подписи, метаданные |
| Кобальт | только главное действие и активный выбор |
| Локальный | статус сети, присутствие, успешная связь |
| Линия | границы и разделители |

Точные значения живут только в `tokens.css`. В разметке и компонентах — только семантические переменные.

### Типографика

- Системный стек: `Segoe UI Variable`, `Segoe UI`, `Inter`, `system-ui`.
- Шкала: 12 / 14 / 15 / 17 / 22 / 30 / 56–64.
- Основной текст — 15–16 px, строки 1.55–1.7.
- Заголовки — 600, с лёгким отрицательным трекингом.
- Никаких внешних шрифтов: приложение работает офлайн.

### Композиция

- **Windows:** левый рейл 64–72 px; контекстная панель 300–320 px; основная лента; правый инспектор 300–320 px по действию.
- **Верхняя строка:** название чата, статус локальной сети, число устройств, «история до завершения».
- **Мобильный:** компактная шапка, лента, нижняя навигация на 4 действия; панели — как выдвижные листы.
- **Настройки:** правый боковой лист на desktop, полный лист на mobile. Не центральная модалка.
- **Command Palette:** `Ctrl+K`, поиск по чатам, устройствам, действиям; не заменяет основную навигацию.
- **Пустые состояния:** объясняют, что делать, а не только украшают.

### Native scope

- **D1 (обязательно):** тёмный/светлый caption native-окна, скруглённые углы Windows 11, аккуратный заголовок, корректный DPI. Без изменения поведения окна.
- **D2 (условно):** собственный тонкий titlebar с кнопками свернуть/развернуть/закрыть. Делается только после отдельного spike; если ломает snap, resize, multi-monitor или доступность — откатывается, остаётся D1.

### Non-goals

- Переезд на React/Vue в этом цикле.
- Новые сетевые функции, E2EE, протокол, Android-логика.
- Новые изображения/фото; только SVG-иконки и CSS.
- Полная смена текстов продукта; меняем только структуру и подачу.
- Кастомный titlebar любой ценой.

---

## Global Constraints

- Не менять `server.cjs`, `public/app.js` API-контракты, E2EE, SSE, загрузки и Android-поведение без отдельной задачи.
- Сохранить все ID и классы, используемые `app.js`; перед изменением разметки — карта контрактов.
- Не добавлять фреймворки, CDN, внешние шрифты и картинки.
- Не ломать `tests/ui-contract.test.cjs`, `tests/windows-shell.test.cjs`, `tests/version.test.cjs`.
- Целевые размеры: `1280×800`, `1024×768`, `820×1180`, `390×844`, `360×800`.
- Светлая и тёмная темы обязательны; контраст текста ≥ 4.5:1.
- Мобильные кликабельные зоны ≥ 44×44; desktop — ≥ 24×24.
- `prefers-reduced-motion` уважается.
- Windows 10 — fallback без Mica/скруглений; Windows 11 — улучшения.
- Каждый этап заканчивается рабочим состоянием и отдельным коммитом.
- Релизный номер и дата согласуются отдельно; план не меняет roadmap 0.8.0 автоматически.

---

## File Structure

### Новые файлы

- `design/quiet-signal/app-desktop.html` — точный макет основного окна.
- `design/quiet-signal/app-settings.html` — точный макет настроек.
- `design/quiet-signal/app-mobile.html` — точный макет Android.
- `design/quiet-signal/tokens.css` — переменные макетов.
- `public/tokens.css` — семантические токены и темы.
- `public/base.css` — reset, типографика, кнопки, поля, иконки, фокус.
- `public/shell.css` — рейл, контекстная панель, верхняя строка, мобильная навигация.
- `public/chat.css` — лента, сообщения, композер, вложения, поиск.
- `public/settings.css` — боковой лист, устройства, pairing, безопасность.
- `public/ui-shell.js` — тема, мобильный drawer, командная палитра, window controls.
- `windows/WindowChrome.cs` — DWM caption, dark mode, rounded corners, fallback.
- `windows/WindowFrame.cs` — только для D2: hit-testing, resize, snap, window buttons.
- `docs/superpowers/notes/2026-12-08-ui-contract.md` — карта ID/классов и текущих скриншотов.

### Изменяемые файлы

- `public/index.html` — новая оболочка, сохранение ID, новые контейнеры и мобильная навигация.
- `public/style.css` — постепенно заменяется; на время миграции остаётся fallback.
- `public/app.js` — только минимальные hooks: `data-theme`, события палитры, вызовы нативных window controls.
- `windows/ChatWindow.cs` — подключение `WindowChrome`, D2 bridge, аккуратное закрытие.
- `tests/ui-contract.test.cjs` — новые ID, мобильная навигация, командная палитра, тема.
- `tests/windows-shell.test.cjs` — DWM/bridge/close behavior, если применимо.
- `scripts/build-windows.cjs` — включить новые `.cs`, если появятся.
- `docs/releases/*` — только на этапе релиза.

---

## Review Focus

Пять мест, где редизайн чаще всего ломает живой продукт:

1. **ID/классы JS.** `app.js` обращается к десяткам ID и классов; после перестановки разметки сообщения, настройки и SSE могут перестать работать. Каждая задача с разметкой обязана прогонять `npm test` и проверять карту контрактов.
2. **Мобильная навигация и клавиатура.** Нижняя панель не должна перекрывать композер, а открытая клавиатура не должна ломать safe-area. Проверять на 360×800 и 390×844.
3. **Тёмная тема.** Контраст в ленте, настройках, disabled-кнопках и диалогах проверять отдельно, не выводить из светлой.
4. **Настройки как боковой лист.** Фокус, `Escape`, backdrop, scroll lock и возврат фокуса должны работать как у модального окна.
5. **Native titlebar.** Custom chrome может сломать snap, resize, multi-monitor и доступность; D1 обязателен, D2 — только при подтверждённом spike.

---

## Milestones

| Этап | Результат | Оценка |
|---|---|---:|
| M0 | Базовая линия, карта контрактов, скриншоты | 0.5 дня |
| M1 | Три точных макета и токены, проверенные в workbench | 2–3 дня |
| M2 | Новая оболочка: рейл, панель, верхняя строка, mobile nav | 3–4 дня |
| M3 | Чат, композер, вложения, поиск, состояния | 3–4 дня |
| M4 | Настройки, доверие, устройства, обновления | 2–3 дня |
| M5 | Command Palette, темы, мелкая моторика | 2 дня |
| M6 | D1 native chrome и, при успехе, D2 titlebar | 2–3 дня |
| M7 | Доступность, визуальная приёмка, тесты, сборка, релиз | 3 дня |

**Итого:** 17–22 рабочих дня. Если D2 не проходит spike — 15–19 дней.

---

## Tasks

### Task 1: Базовая линия и карта UI-контрактов

**Files:**
- Create: `docs/superpowers/notes/2026-12-08-ui-contract.md`
- Read: `public/index.html`, `public/app.js`, `public/style.css`, `tests/ui-contract.test.cjs`, `tests/windows-shell.test.cjs`
- Test: существующий `npm test`

**Interfaces:**
- Produces: список всех ID, классов и обработчиков, которые нельзя ломать; список текущих экранов и размеров.

- [ ] **Step 1: Зафиксировать текущее состояние**

Запустить `npm test` и сохранить результат в заметку. Ожидается 47/47.

- [ ] **Step 2: Составить карту контрактов**

Найти в `public/app.js` все `$('…')`, `querySelector`, `querySelectorAll`, `classList` и глобальные функции, которые вызывает разметка. Записать в заметку три таблицы: `ID`, `класс`, `DOM-событие`; отметить владельца (чат, настройки, устройства, обновления).

- [ ] **Step 3: Снять базовые скриншоты**

Через `preview_page`/`look_design` или ручной запуск зафиксировать текущие 1280×800 и 390×844. Сохранить рядом с заметкой как `baseline-desktop.png`, `baseline-mobile.png`.

- [ ] **Step 4: Проверить карту**

Убедиться, что у каждого ID из `tests/ui-contract.test.cjs` есть назначение. Если найден ID, который не используется, пометить его, но не удалять.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/notes/2026-12-08-ui-contract.md
git commit -m "docs: baseline UI contract for Quiet Signal"
```

---

### Task 2: Точные макеты и дизайн-токены

**Files:**
- Create: `design/quiet-signal/app-desktop.html`
- Create: `design/quiet-signal/app-settings.html`
- Create: `design/quiet-signal/app-mobile.html`
- Create: `design/quiet-signal/tokens.css`
- Modify: `design/quiet-signal/index.html` (ссылки на точные макеты, если нужно)
- Test: `check_design`, `look_design`

**Interfaces:**
- Produces: утверждённые композиция, типографика, палитра и состояния для переноса в production.

- [ ] **Step 1: Собрать точный desktop-макет**

На основе `design/quiet-signal/assets/main.jpg` и `palette.jpg` сделать `app-desktop.html`: реальные русские тексты, рейл, контекстная панель, верхняя строка, лента, композер, правый инспектор по кнопке. Никаких вымышленных имён из сгенерированных картинок.

- [ ] **Step 2: Собрать settings-макет**

`app-settings.html`: боковой лист, устройства, pairing-код, отпечаток, история, обновления. Проверить, что чат остаётся видимым и не теряет контекст.

- [ ] **Step 3: Собрать mobile-макет**

`app-mobile.html`: 390×844, компактная шапка, чипы устройств, лента, композер, нижняя навигация, safe-area.

- [ ] **Step 4: Проверить макеты**

Запустить `preview_page` на `design/quiet-signal/` и `check_design` со всеми размерами. Исправить контраст, обрезание, переполнение и размеры кликов. Затем `look_design` на desktop/mobile.

- [ ] **Step 5: Согласование**

Показать три макета пользователю. **Работа над production не начинается, пока пользователь не подтвердит композицию и тексты.** Если пользователь просит гибрид — внести правки в макеты и повторить проверку.

- [ ] **Step 6: Commit**

```bash
git add design/quiet-signal
git commit -m "design: Quiet Signal production mockups"
```

---

### Task 3: Токены и базовая типографика в production

**Files:**
- Create: `public/tokens.css`
- Create: `public/base.css`
- Modify: `public/index.html` — подключить новые стили после текущего `style.css`
- Modify: `public/app.js` — только установка `data-theme` и `color-scheme`, если нужно
- Test: `tests/ui-contract.test.cjs`, `npm test`

**Interfaces:**
- Produces: `--color-*`, `--surface-*`, `--text-*`, `--line`, `--space-*`, `--radius-*`, `--dur-*`, `--ease-*`; классы `.button`, `.icon-button`, `.field`, `.status-dot`.

- [ ] **Step 1: Написать токены**

Перенести семантические роли из макетов в `public/tokens.css`. Светлая тема — `:root`, тёмная — `[data-theme="dark"]`; системная — `@media (prefers-color-scheme: dark)`.

- [ ] **Step 2: Написать базу**

`base.css`: reset, `body`, ссылки, фокус, кнопки, поля, иконки, `dialog`, `prefers-reduced-motion`.

- [ ] **Step 3: Подключить и проверить**

Добавить `<link rel="stylesheet" href="/tokens.css">` и `/base.css` в `index.html`. Проверить, что старый интерфейс не развалился до начала перестройки; `npm test`.

- [ ] **Step 4: Commit**

```bash
git add public/tokens.css public/base.css public/index.html public/app.js
git commit -m "feat(ui): add Quiet Signal tokens and base styles"
```

---

### Task 4: Новая оболочка — рейл, контекстная панель, верхняя строка

**Files:**
- Modify: `public/index.html`
- Create: `public/shell.css`
- Modify: `public/app.js` — только точки монтирования/селекторы, если изменились
- Test: `tests/ui-contract.test.cjs`, `check_design`, `look_design`

**Interfaces:**
- Consumes: токены из Task 3.
- Produces: контейнеры `.app-shell`, `.rail`, `.context-panel`, `.conversation`, `.conversation-header`, `.mobile-nav`; все прежние ID сохранены.

- [ ] **Step 1: Перестроить разметку**

Обернуть существующие блоки в новые контейнеры: рейл слева, контекстная панель, основная колонка, верхняя строка. Не переименовывать ID и классы, которые использует `app.js`.

- [ ] **Step 2: Добавить верхнюю строку статуса**

Показать название текущего чата, статус сети, число устройств и «история до завершения». На мобильном — компактный вариант.

- [ ] **Step 3: Написать `shell.css`**

Сетка desktop, рейл, панель, границы, sticky-зоны, отступы, состояния active/hover/focus. На мобильном — drawer/нижняя навигация (разметка появится в Task 5).

- [ ] **Step 4: Проверить контракты**

`npm test`; отдельно убедиться, что сообщения, чаты, устройства и настройки всё ещё рендерятся. `check_design` на 1280×800 и 390×844.

- [ ] **Step 5: Commit**

```bash
git add public/index.html public/shell.css public/app.js tests/ui-contract.test.cjs
git commit -m "feat(ui): new Quiet Signal app shell"
```

---

### Task 5: Мобильная навигация и адаптивность

**Files:**
- Modify: `public/index.html`
- Modify: `public/shell.css`
- Modify: `public/ui-shell.js` (новый файл, если ещё нет)
- Test: `check_design` на 360×800, 390×844, 820×1180; ручной WebView2/Android

**Interfaces:**
- Produces: `body.nav-open`, `.mobile-nav`, `.drawer-backdrop`; кнопки «Чаты», «Устройства», «Файлы», «Настройки»; safe-area padding.

- [ ] **Step 1: Добавить нижнюю навигацию**

4 действия, 44×44, активное состояние, `aria-current`. Не прятать существующие кнопки; новые элементы имеют отдельные ID и не конфликтуют с `mobile-settings`.

- [ ] **Step 2: Добавить drawer**

Кнопка меню открывает контекстную панель на mobile; `Escape`, backdrop и кнопка закрытия закрывают. Фокус возвращается на кнопку.

- [ ] **Step 3: Проверить клавиатуру и safe-area**

На 360×800 композер не перекрыт нижней панелью; при фокусе в поле ввода страница не прыгает; `env(safe-area-inset-bottom)` учтён.

- [ ] **Step 4: Commit**

```bash
git add public/index.html public/shell.css public/ui-shell.js
git commit -m "feat(ui): responsive navigation and mobile drawer"
```

---

### Task 6: Чат, сообщения и композер

**Files:**
- Create: `public/chat.css`
- Modify: `public/index.html` — только обёртки/классы, ID сохранить
- Modify: `public/app.js` — только если нужен новый класс состояния
- Test: `npm test`; ручная отправка текста, фото, файла, поиск, «показатьolder»

**Interfaces:**
- Consumes: `.message-row`, `.message-avatar`, `.message-content`, `.bubble`, `.own`, `.attachment-item`, `.composer`; JS уже создаёт эти классы.
- Produces: стили ленты, метаданных, вложений, пустых и ошибочных состояний.

- [ ] **Step 1: Стилизовать ленту**

Редакционная лента: группировка, время, автор, свои/чужие, системные сообщения, день. Не менять структуру, которую создаёт `renderMessage`.

- [ ] **Step 2: Композер и вложения**

Стилизовать `textarea`, attach, send, прогресс, ошибки, drag-overlay, поиск. Проверить disabled/loading/error.

- [ ] **Step 3: Проверить поведение**

Отправить текст, фото и файл; проверить SSE, очистку, удаление, поиск и загрузку старой истории. `npm test`.

- [ ] **Step 4: Commit**

```bash
git add public/chat.css public/index.html public/app.js
git commit -m "feat(ui): editorial conversation surface"
```

---

### Task 7: Настройки, доверие и устройства

**Files:**
- Create: `public/settings.css`
- Modify: `public/index.html` — обёртки `settings-dialog`
- Modify: `public/app.js` — только если меняется способ открытия (остаётся `showModal`)
- Test: `npm test`; ручной сценарий pairing/отпечаток/обновления

**Interfaces:**
- Consumes: `#settings-dialog`, все существующие секции и ID.
- Produces: боковой лист, scroll, focus return, mobile full-sheet.

- [ ] **Step 1: Стилизовать боковой лист**

Desktop — 420 px справа, `height: 100dvh`, `margin-left:auto`, фон-затемнение; mobile — full-screen. Заголовок и close остаются.

- [ ] **Step 2: Привести секции в порядок**

«Это устройство», «Подключённые устройства», pairing, «Безопасность», «История», «Обновления». Убрать визуальный шум, не удаляя функции.

- [ ] **Step 3: Проверить доступность**

`Escape`, focus trap, возврат фокуса, scroll lock, aria-labelledby. Проверить, что открытие из трея и из профиля работает.

- [ ] **Step 4: Commit**

```bash
git add public/settings.css public/index.html public/app.js
git commit -m "feat(ui): settings side sheet and trust surfaces"
```

---

### Task 8: Command Palette, темы и мелкая моторика

**Files:**
- Create/Modify: `public/ui-shell.js`
- Modify: `public/index.html`
- Modify: `public/app.js` — только экспорт функций, если они не глобальны
- Test: `tests/ui-contract.test.cjs`; ручной keyboard-only

**Interfaces:**
- Produces: `Ctrl+K`, `data-theme` (`system`/`light`/`dark`), плавные переходы, reduced-motion.

- [ ] **Step 1: Command Palette**

`Ctrl+K` открывает палитру; поиск по чатам, устройствам и действиям; стрелки/Enter/Escape; фокус возвращается. Действия вызывают существующие `switchChat`, `openSettings`, `openDownloads`, `checkUpdates` и т. п.

- [ ] **Step 2: Тема**

Переключатель «Системная / Светлая / Тёмная» в настройках. Сохранение в `localStorage`; inline-скрипт до отрисовки, чтобы не было вспышки. Передать тему в native слой.

- [ ] **Step 3: Моторика**

Только `transform`/`opacity`; 150–300 ms; активное нажатие; `prefers-reduced-motion` отключает.

- [ ] **Step 4: Commit**

```bash
git add public/ui-shell.js public/index.html public/app.js tests/ui-contract.test.cjs
git commit -m "feat(ui): command palette and theme system"
```

---

### Task 9: D1 — native chrome

**Files:**
- Create: `windows/WindowChrome.cs`
- Modify: `windows/ChatWindow.cs`
- Modify: `scripts/build-windows.cjs`
- Test: `scripts/build-windows.cjs`; ручной Windows 10/11

**Interfaces:**
- Produces: `WindowChrome.Apply(Form, Theme)`; корректный caption, dark mode, rounded corners; безопасный fallback.

- [ ] **Step 1: Реализовать DWM-атрибуты**

`DwmSetWindowAttribute` для `DWMWA_USE_IMMERSIVE_DARK_MODE`, `DWMWA_WINDOW_CORNER_PREFERENCE`, `DWMWA_CAPTION_COLOR`; все вызовы в `try/catch`, Windows 10 — no-op.

- [ ] **Step 2: Подключить к окну**

Применить в `ChatWindow` после создания, обновлять при смене темы; не менять `FormBorderStyle` и поведение окна.

- [ ] **Step 3: Проверить**

Сборка, запуск, resize/maximize/snap, 100/125/150% DPI, Windows 10 fallback. Убедиться, что закрытие/трей не сломаны.

- [ ] **Step 4: Commit**

```bash
git add windows/WindowChrome.cs windows/ChatWindow.cs scripts/build-windows.cjs
git commit -m "feat(windows): native caption polish"
```

---

### Task 10: D2 — custom titlebar spike (условно)

**Files:**
- Create: `windows/WindowFrame.cs`
- Modify: `windows/ChatWindow.cs`
- Modify: `public/index.html`, `public/ui-shell.js`
- Test: отдельный spike + ручная матрица

**Interfaces:**
- Produces: `WindowFrame` с `WM_NCHITTEST`, `WM_GETMINMAXINFO`, `DwmExtendFrameIntoClientArea`; bridge `window:minimize|maximize|restore|close`.

- [ ] **Step 1: Spike**

Сделать только titlebar, без остального UI. Проверить drag, double-click, snap, resize, maximize, multi-monitor, DPI, accessibility, taskbar. **Если хотя бы один пункт нестабилен — остановиться, оставить D1, не тащить в релиз.**

- [ ] **Step 2: Если spike успешен — интегрировать**

Кнопки в HTML, drag region, fallback native titlebar при ошибке. Не менять `allowClose` поведение.

- [ ] **Step 3: Решение и commit**

Если успех — коммит `feat(windows): custom titlebar`. Если нет — коммит `docs: defer custom titlebar`, D2 остаётся за пределами релиза.

---

### Task 11: Доступность и визуальная приёмка

**Files:**
- Modify: `public/*.css`, `public/index.html`, `public/ui-shell.js`
- Test: `check_design`, `look_design`, keyboard-only, screen reader labels

- [ ] **Step 1: Измерить**

`check_design` на 1280×800, 1024×768, 820×1180, 390×844, 360×800; светлая и тёмная темы. Исправить всё, что помечено severe/high.

- [ ] **Step 2: Посмотреть**

`look_design` на desktop/mobile/settings; проверить пять правил: один фокус, воздух, чистые края, цифры, характер.

- [ ] **Step 3: Клавиатура и скринридер**

Tab-порядок, focus-visible, Escape, focus return, aria-label, `aria-current`, `aria-expanded`, reduced motion.

- [ ] **Step 4: Commit**

```bash
git add public tests
git commit -m "fix(ui): accessibility and visual polish"
```

---

### Task 12: Регрессия, сборка и релиз

**Files:**
- Modify: `docs/releases/*`, `README.md` (только после приёмки)
- Test: полный набор

- [ ] **Step 1: Node/Android**

```bash
npm test
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-android.ps1
```

Ожидается 47/47 и 45/45.

- [ ] **Step 2: Сборки**

```bash
node scripts/build-windows.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-installer.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1
```

- [ ] **Step 3: Ручная матрица**

Windows 10/11, 100/125/150%, resize/snap, трей, автозапуск, обновление; Android 360/390/820, клавиатура, safe-area; отправка текста/фото/видео/файла; E2E, группы, поиск, настройки, pairing.

- [ ] **Step 4: Подпись и релиз**

`scripts/sign-release.ps1`; SHA256SUMS; `update.json`; только после зелёной матрицы.

- [ ] **Step 5: Commit**

```bash
git add docs README.md
git commit -m "release: Quiet Signal frontend"
```

---

## Acceptance Criteria

- [ ] Все ID из `tests/ui-contract.test.cjs` сохранены; добавлены новые ID палитры, темы, mobile nav.
- [ ] `npm test` — 47/47; Android — 45/45.
- [ ] `check_design` — без severe/high на 1280×800, 1024×768, 820×1180, 390×844, 360×800; светлая и тёмная.
- [ ] `look_design` — все ключевые экраны просмотрены; нет обрезания/перекрытий.
- [ ] Desktop: рейл, панель, лента, правый инспектор, command palette.
- [ ] Mobile: нижняя навигация, drawer, safe-area, клавиатура.
- [ ] Настройки — боковой лист; фокус/escape/scroll работают.
- [ ] D1 native chrome работает на Windows 10/11; D2 либо принят, либо официально отложен.
- [ ] Нет новых зависимостей, CDN, внешних шрифтов/картинок.
- [ ] Все изменения — отдельными коммитами; старый UI можно откатить тегом/веткой.

---

## Risks and Mitigations

| Риск | Мера |
|---|---|
| Сломали JS из-за разметки | карта контрактов, `npm test`, постепенные задачи |
| Мобильная навигация перекрывает композер | safe-area, `check_design` 360/390, ручной Android |
| Тёмная тема нечитаема | отдельная проверка контраста, не выводить из светлой |
| Настройки потеряли фокус | нативный `<dialog>` + focus trap, keyboard-only тест |
| D2 ломает окно | spike, fallback D1, не блокирует релиз |
| Mica не работает на Windows 10 | no-op/fallback, без ошибок |
| Слишком длинный CSS | разделение по файлам, токены, ревью на дубли |
| Потеряли E2EE/SSE | не трогать `app.js` API-код; регрессия вручную |

---

## Execution Recommendation

Рекомендую **native execution**: я делаю задачи сам в этой сессии, потому что здесь важна частая визуальная обратная связь и пиксельная полировка. Subagent-driven имеет смысл для независимых кусков (например, только CSS настроек), но не для всей оболочки.

После утверждения плана:
1. зафиксирую дизайн-контракт;
2. начну с Task 1–2 (базовая линия и точные макеты);
3. покажу макеты на утверждение;
4. только после этого перейду к production-коду.

**План не запускает изменения в приложении.**
