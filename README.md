# JetEdit

Быстрый редактор кода в одном окне. Тёмно-серая тема, без фреймворков
интерфейса. Версия 0.2.0.

## Запуск

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # сборка интерфейса в dist/
npm run start    # окно Electron
npm run exe      # release/JetEdit 0.2.0.exe
npm run setup    # установщик Tauri (NSIS)
```

Сборки без подписи: Windows SmartScreen может показать предупреждение.

## Что есть

- Движок CodeMirror 6: виртуальный скролл, большие файлы, сворачивание кода,
  автодополнение, парные скобки, мультикурсор, режим Vim.
- Подсветка и отступы: TypeScript, JavaScript, TSX/JSX, Python, HTML, CSS,
  Sass, Vue, Go, JSON, Markdown, C/C++, Java, Rust, SQL, PHP, XML, YAML.
  Языки грузятся по требованию.
- Вкладки: у каждой своя история правок и позиция курсора.
- Открытие и запись прямо на диск (File System Access API). Есть несохранённые
  правки — в статусе и заголовке окна стоит точка.
- Панель «Проводник»: дерево файлов открытой папки.
- Встроенный терминал: нижняя панель, PowerShell через ConPTY. Работает
  только в версии Tauri, в Electron кнопка скрыта.
- Вход: почта и пароль, Google, GitHub. Без интернета — локальные профили,
  пароль хранится как хеш PBKDF2.
- Панель «Люди и команды»: люди с фильтрами по способу входа, заявки
  в друзья, команды и приглашения. Гость видит просьбу войти.
- Проекты: недавние папки, до 12 записей на профиль.
- Экран загрузки «Last Christmas» и гирлянда вверху окна.

## Горячие клавиши

| Клавиши | Действие |
| --- | --- |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+Shift+O` | новый файл, открыть файл, открыть папку |
| `Ctrl+S` / `Ctrl+Shift+S` | сохранить, сохранить как |
| `Ctrl+Tab` / `Alt+W` | следующая вкладка, закрыть вкладку |
| `Ctrl+P` / `Ctrl+Shift+P` | быстрый переход к файлу, палитра команд |
| `Ctrl+F` / `Ctrl+Shift+F` | поиск в файле, поиск по папке |
| `Ctrl+G` / `Ctrl+D` | переход к строке, следующее совпадение |
| `Shift+Alt+F` | форматирование (Prettier) |
| ``Ctrl+` `` | терминал |

## Облако: Supabase

Пока `.env` пустой, облака нет: работают только локальные профили.

Как включить:

1. Создайте проект на [supabase.com](https://supabase.com).
2. В SQL Editor выполните `supabase/schema.sql`. Он создаёт таблицы
   `profiles`, `teams`, `team_members`, `friendships`, правила доступа
   (RLS, только для вошедших) и лимит 10 открытых приглашений.
3. Authentication → Providers: включите Email, Google и GitHub.
4. Authentication → URL Configuration → Redirect URLs: добавьте
   `jetedit://auth-callback`.
5. Впишите в `.env` адрес проекта и ключ `anon` (см. `.env.example`).
6. Пересоберите: `npm run build` и `npm run setup`.

Схему `jetedit://` установщик регистрирует сам, поэтому Google и GitHub
лучше проверять в версии Tauri. В Electron ответ приходит на адрес страницы.

## Ограничения

- Запись на диск без скачивания работает в Chrome и Edge. В других браузерах
  файл сохраняется через скачивание.
- Файл не восстанавливается после перезагрузки страницы.
- Терминал стартует в домашней папке: браузерный выбор папки не даёт
  настоящий путь. В проект переходят командой `cd`.
- Настройки (перенос строк, шрифт, Vim) живут в памяти. Высота терминала
  запоминается.

## Структура

- `src/main.ts` — интерфейс, вкладки, палитра, поиск, люди и команды.
- `src/langs.ts` — языки и ленивая загрузка грамматик.
- `src/files.ts` — File System Access API, чтение папки, запись файлов.
- `src/palette.ts` — палитра команд и быстрый переход.
- `src/format.ts` — Prettier, грузится только при форматировании.
- `src/theme.ts`, `src/style.css` — тёмно-серая тема.
- `src/auth.ts` — сессия, локальные профили, вход через облако.
- `src/server.ts` — Supabase: вход, OAuth, профили, команды, друзья.
- `src/terminal.ts` — xterm.js и нижняя панель.
- `src/platform.ts` — определение Tauri, открытие ссылок, deep link.
- `src-tauri/` — сборка Tauri: PTY (ConPTY) и окно.
- `electron/` — сборка Electron, отдаёт `dist/` по схеме `app://jetedit`.
- `supabase/schema.sql` — таблицы и правила Supabase.

Карта блоков и связей между ними — `docs/blockmap.md`.

## Решения

- CodeMirror, а не свой редактор: виртуальный скролл и быстрый старт.
- Каждая вкладка — свой `EditorView`, так сохраняются история и курсор.
- Язык новой вкладки берётся из селектора в шапке, а не из жёсткого `ts`.
- Терминал — `portable-pty` своими командами (`pty_spawn`, `pty_write`,
  `pty_resize`, `pty_kill`). Плагин `tauri-plugin-pty` не берём. Вывод идёт
  событиями `pty:data` в base64, чтобы не ломалась кириллица.
- OAuth: `signInWithOAuth` без переадресации, ссылка открывается в системном
  браузере, ответ приходит на `jetedit://auth-callback`, затем
  `exchangeCodeForSession`.
- Одно окно: `requestSingleInstanceLock` в Electron и
  `tauri-plugin-single-instance` в Tauri.

## Источники

Языки Go, Vue, Sass и форматтер на Prettier взяты из проекта
[CodeMotion](https://github.com/cdmtn/CodeMotion) — спасибо авторам (MIT).
Клон лежит в папке `CodeMotion/` только для чтения и в git не попадает.
