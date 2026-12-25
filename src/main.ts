import { EditorState, Compartment, type Extension } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  highlightSpecialChars,
} from "@codemirror/view";
import {
  defaultKeymap,
  indentWithTab,
  addCursorAbove,
  addCursorBelow,
  selectAll,
  undo,
  redo,
} from "@codemirror/commands";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from "@codemirror/language";
import {
  highlightSelectionMatches,
  openSearchPanel,
  searchKeymap,
  selectNextOccurrence,
} from "@codemirror/search";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { vim } from "@replit/codemirror-vim";
import { darkTheme } from "./theme";
import { formatText, parserForMode } from "./format";
import { LANGS, langById, langForPath } from "./langs";
import {
  indexFolder,
  listChildren,
  pickFile,
  pickFolder,
  pickSaveTarget,
  readHandle,
  supportsFilePickers,
  supportsFolders,
  writeHandle,
} from "./files";
import type { Folder } from "./files";
import { quickPick, promptText, type PickItem } from "./palette";
import {
  groupProjects,
  loadFolderHandle,
  projectTimeLabel,
  recentProjects,
  rememberProject,
  saveFolderHandle,
} from "./recent";
import {
  completeOAuth,
  continueAsGuest,
  currentUser,
  initials,
  isCloudUser,
  isSignedIn,
  loginWith,
  networkNote,
  profiles,
  renameAccount,
  signIn,
  signOut,
  signOutAllDevices,
  signUp,
} from "./auth";
import {
  addFriend,
  answerFriend,
  answerInvite,
  cloudReady,
  createTeam,
  inviteToTeam,
  listPeople,
  myFriends,
  myInvites,
  myTeams,
  serverReady,
  type FriendLink,
  type Person,
  type Team,
  type TeamInvite,
} from "./server";
import {
  broadcastCode,
  broadcastCursor,
  broadcastTyping,
  colorFor,
  createRoom,
  currentRoom,
  findRoom,
  hasGithubAccount,
  joinLink,
  joinRoom,
  keepRoomText,
  leaveRoom,
  linkGithub,
  onOnline,
  onRoomCode,
  onRoomCursor,
  onRoomMembers,
  onRoomTyping,
  parseJoinText,
  setPresenceStatus,
  startPresence,
  stopPresence,
  type OnlineUser,
} from "./collab";
import { onDeepLink } from "./platform";
import { initTerminal, toggleTerminal } from "./terminal";
import "./style.css";

type Doc = {
  id: number;
  name: string;
  /** Path inside the opened folder. Empty for files outside a folder. */
  path: string;
  handle: FileSystemFileHandle | null;
  langId: string;
  dirty: boolean;
  container: HTMLDivElement;
  tabEl: HTMLDivElement;
  tabName: HTMLSpanElement;
  view: EditorView;
  /** Token that guards against late language module loads. */
  langReq: number;
};

// --- DOM ------------------------------------------------------------------

const tabsEl = document.querySelector<HTMLElement>("#tabs")!;
const viewsEl = document.querySelector<HTMLElement>("#views")!;
const treeEl = document.querySelector<HTMLElement>("#tree")!;
const treeHint = document.querySelector<HTMLElement>("#tree-hint")!;
const langSelect = document.querySelector<HTMLSelectElement>("#lang")!;
const welcomeEl = document.querySelector<HTMLElement>("#welcome")!;
const menuEls = [...document.querySelectorAll<HTMLElement>("#menubar .menu")];
const fileInput = document.querySelector<HTMLInputElement>("#file")!;
const pathEl = document.querySelector<HTMLElement>("#path")!;
const msgEl = document.querySelector<HTMLElement>("#msg")!;
const langStatusEl = document.querySelector<HTMLElement>("#lang-status")!;
const indentStatusEl = document.querySelector<HTMLElement>("#indent-status")!;
const posEl = document.querySelector<HTMLElement>("#pos")!;
const countEl = document.querySelector<HTMLElement>("#count")!;
const bootEl = document.querySelector<HTMLElement>("#boot")!;
const garlandBar = document.querySelector<HTMLElement>("#garland-bar")!;
const railButtons = [...document.querySelectorAll<HTMLButtonElement>("#rail .rail-btn")];
const panelEls = [...document.querySelectorAll<HTMLElement>("#sidebar .panel")];
const serverBtn = railButtons.find((b) => b.dataset.panel === "server")!;
const serverStart = document.querySelector<HTMLButtonElement>("#server-start")!;
const serverReload = document.querySelector<HTMLButtonElement>("#server-reload")!;
const serverStop = document.querySelector<HTMLButtonElement>("#server-stop")!;
const serverNote = document.querySelector<HTMLElement>("#server-note")!;
const serverUrlEl = document.querySelector<HTMLElement>("#server-url")!;
const previewEl = document.querySelector<HTMLElement>("#preview")!;
const previewFrame = document.querySelector<HTMLIFrameElement>("#preview-frame")!;
const previewNoteEl = document.querySelector<HTMLElement>("#preview-note")!;
const extensionsList = document.querySelector<HTMLElement>("#extensions-list")!;
const setWrapEl = document.querySelector<HTMLInputElement>("#set-wrap")!;
const setIndentEl = document.querySelector<HTMLSelectElement>("#set-indent")!;
const setFontEl = document.querySelector<HTMLInputElement>("#set-font")!;
const setVimEl = document.querySelector<HTMLInputElement>("#set-vim")!;
const recentListEl = document.querySelector<HTMLElement>("#recent-list")!;
const accountNameEl = document.querySelector<HTMLElement>("#account-name")!;
const accountAvatarEl = document.querySelector<HTMLElement>("#account-avatar")!;
const accountNoteEl = document.querySelector<HTMLElement>("#account-note")!;
const accountEditBtn = document.querySelector<HTMLButtonElement>("#account-edit")!;
const accountCard = document.querySelector<HTMLElement>("#account-card")!;
const accountWindowEl = document.querySelector<HTMLElement>("#account-window")!;
const accAvatarEl = document.querySelector<HTMLElement>("#acc-avatar")!;
const accNameEl = document.querySelector<HTMLElement>("#acc-name")!;
const accMailEl = document.querySelector<HTMLElement>("#acc-mail")!;
const accModeEl = document.querySelector<HTMLElement>("#acc-mode")!;
const accProviderEl = document.querySelector<HTMLElement>("#acc-provider")!;
const accGithubEl = document.querySelector<HTMLElement>("#acc-github")!;
const accSignBtn = document.querySelector<HTMLButtonElement>("#acc-sign")!;
const accSignAllBtn = document.querySelector<HTMLButtonElement>("#acc-sign-all")!;
const accGithubBtn = document.querySelector<HTMLButtonElement>("#acc-github-link")!;
const accRenameInput = document.querySelector<HTMLInputElement>("#acc-rename-input")!;
const accRenameSave = document.querySelector<HTMLButtonElement>("#acc-rename-save")!;
const accRenameNote = document.querySelector<HTMLElement>("#acc-rename-note")!;
const settingsWindowEl = document.querySelector<HTMLElement>("#settings-window")!;
const authEl = document.querySelector<HTMLElement>("#auth")!;
const authForm = document.querySelector<HTMLFormElement>("#auth-form")!;
const authNetEl = document.querySelector<HTMLElement>("#auth-net")!;
const authErrorEl = document.querySelector<HTMLElement>("#auth-error")!;
const authSubmitBtn = document.querySelector<HTMLButtonElement>("#auth-submit")!;
const authNameField = document.querySelector<HTMLElement>("#auth-name-field")!;
const authNameInput = document.querySelector<HTMLInputElement>("#auth-name")!;
const authEmailInput = document.querySelector<HTMLInputElement>("#auth-email")!;
const authPasswordInput = document.querySelector<HTMLInputElement>("#auth-password")!;
const authGuestBtn = document.querySelector<HTMLButtonElement>("#auth-guest")!;
const authProfilesEl = document.querySelector<HTMLElement>("#auth-profiles")!;
const authProfilesListEl = document.querySelector<HTMLElement>("#auth-profiles-list")!;
const authTabEls = [
  ...document.querySelectorAll<HTMLButtonElement>("#auth .auth-tab"),
];
const onlineCountEl = document.querySelector<HTMLElement>("#online-count")!;
const onlineMeEl = document.querySelector<HTMLElement>("#online-me")!;
const onlineListEl = document.querySelector<HTMLElement>("#online-list")!;
const onlineNoteEl = document.querySelector<HTMLElement>("#online-note")!;
const roomCreateBtn = document.querySelector<HTMLButtonElement>("#room-create")!;
const roomJoinBtn = document.querySelector<HTMLButtonElement>("#room-join")!;
const collabBar = document.querySelector<HTMLElement>("#collab-bar")!;
const collabRoomEl = document.querySelector<HTMLElement>("#collab-room")!;
const collabPeopleEl = document.querySelector<HTMLElement>("#collab-people")!;
const collabTypingEl = document.querySelector<HTMLElement>("#collab-typing")!;
const needGithubEl = document.querySelector<HTMLElement>("#need-github")!;
const needGithubError = document.querySelector<HTMLElement>("#need-github-error")!;
const needGithubLink = document.querySelector<HTMLButtonElement>("#need-github-link")!;
const needGithubCancel = document.querySelector<HTMLButtonElement>("#need-github-cancel")!;

for (const lang of LANGS) {
  const opt = document.createElement("option");
  opt.value = lang.id;
  opt.textContent = lang.label;
  langSelect.append(opt);
}

// --- state ----------------------------------------------------------------

const settings = { indent: 2, wrap: false, fontSize: 14, vim: false };

const docs: Doc[] = [];
const pathToDoc = new Map<string, Doc>();
let activeId = -1;
let docSeq = 0;
let msgTimer = 0;

let folder: Folder | null = null;
let fileIndex = new Map<string, FileSystemFileHandle>();
let indexing = false;

const langComp = new Compartment();
const wrapComp = new Compartment();
const indentComp = new Compartment();
const vimComp = new Compartment();

function activeDoc(): Doc | undefined {
  return docs.find((d) => d.id === activeId);
}

function showMessage(text: string) {
  msgEl.textContent = text;
  clearTimeout(msgTimer);
  msgTimer = window.setTimeout(() => {
    msgEl.textContent = "";
  }, 2800);
}

function pad(width: number) {
  return " ".repeat(width);
}

// --- editor factory -------------------------------------------------------

function baseExtensions(doc: Doc): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    highlightActiveLine(),
    drawSelection(),
    dropCursor(),
    rectangularSelection(),
    crosshairCursor(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    foldGutter(),
    highlightSelectionMatches(),
    keymap.of([
      { key: "Mod-d", run: selectNextOccurrence },
      { key: "Shift-Alt-ArrowUp", run: addCursorAbove },
      { key: "Shift-Alt-ArrowDown", run: addCursorBelow },
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...foldKeymap,
      ...completionKeymap,
      indentWithTab,
    ]),
    wrapComp.of(settings.wrap ? EditorView.lineWrapping : []),
    indentComp.of([
      indentUnit.of(pad(settings.indent)),
      EditorState.tabSize.of(settings.indent),
    ]),
    darkTheme,
    EditorView.contentAttributes.of({
      spellcheck: "false",
      autocorrect: "off",
      autocapitalize: "off",
    }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) {
        if (!doc.dirty) {
          doc.dirty = true;
          paintTab(doc);
        }
        if (doc.id === activeId) updateStatus();
        if (!remoteText) noteRoomEdit(doc);
      } else if (u.selectionSet && doc.id === activeId) {
        updateStatus();
        noteRoomCursor(doc);
      }
    }),
    langComp.of([]),
    vimComp.of(settings.vim ? vim({ status: true }) : []),
  ];
}

function paintTab(doc: Doc) {
  doc.tabName.textContent = `${doc.dirty ? "● " : ""}${doc.name}`;
  doc.tabEl.title = doc.path || doc.name;
}

function applyLanguage(doc: Doc, langId: string) {
  doc.langId = langId;
  const req = ++doc.langReq;
  const lang = langById(langId);
  void lang.support().then((support) => {
    if (doc.langReq !== req) return;
    doc.view.dispatch({ effects: langComp.reconfigure(support ?? []) });
  });
  if (doc.id === activeId) {
    langSelect.value = langId;
    langStatusEl.textContent = lang.label;
  }
}

function attachDocView(doc: Doc, text: string) {
  doc.view = new EditorView({
    parent: doc.container,
    state: EditorState.create({ doc: text, extensions: baseExtensions(doc) }),
  });
}

function createDoc(opts: {
  name: string;
  path?: string;
  handle?: FileSystemFileHandle | null;
  text: string;
  langId?: string;
}): Doc {
  const id = ++docSeq;
  const container = document.createElement("div");
  container.className = "doc";

  const tabEl = document.createElement("div");
  tabEl.className = "tab";
  const tabName = document.createElement("span");
  tabName.className = "tab-name";
  const close = document.createElement("button");
  close.className = "tab-close";
  close.textContent = "×";
  close.title = "Закрыть вкладку";
  tabEl.append(tabName, close);

  const doc: Doc = {
    id,
    name: opts.name,
    path: opts.path ?? "",
    handle: opts.handle ?? null,
    langId: opts.langId ?? langForPath(opts.name).id,
    dirty: false,
    container,
    tabEl,
    tabName,
    view: null as unknown as EditorView,
    langReq: 0,
  };

  attachDocView(doc, opts.text);
  paintTab(doc);
  applyLanguage(doc, doc.langId);

  tabEl.addEventListener("mousedown", (e) => {
    if (e.target === close) return;
    activate(doc);
  });
  close.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    closeDoc(doc);
  });

  viewsEl.append(container);
  tabsEl.append(tabEl);
  docs.push(doc);
  if (doc.path) pathToDoc.set(doc.path, doc);

  syncWelcome();
  activate(doc);
  return doc;
}

function syncWelcome() {
  const empty = docs.length === 0;
  welcomeEl.hidden = !empty;
  viewsEl.hidden = empty;
  tabsEl.hidden = empty;
}

function activate(doc: Doc) {
  activeId = doc.id;
  for (const d of docs) {
    const on = d.id === doc.id;
    d.container.classList.toggle("active", on);
    d.tabEl.classList.toggle("active", on);
  }
  langSelect.value = doc.langId;
  updateStatus();
  doc.view.focus();
  doc.tabEl.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function closeDoc(doc: Doc) {
  if (doc.dirty) {
    const ok = window.confirm(`Закрыть «${doc.name}» без сохранения?`);
    if (!ok) return;
  }
  const index = docs.indexOf(doc);
  docs.splice(index, 1);
  if (doc.path) pathToDoc.delete(doc.path);
  doc.view.destroy();
  doc.container.remove();
  doc.tabEl.remove();

  if (activeId === doc.id) {
    const next = docs[Math.min(index, docs.length - 1)];
    activeId = -1;
    if (next) activate(next);
  }
  syncWelcome();
  if (!docs.length) {
    pathEl.textContent = "новый файл";
    posEl.textContent = "1:1";
    countEl.textContent = "0 символов";
    langStatusEl.textContent = "";
  }
}

function nextTab() {
  if (docs.length < 2) return;
  const index = docs.findIndex((d) => d.id === activeId);
  const next = docs[(index + 1) % docs.length];
  activate(next);
}

function updateStatus() {
  const doc = activeDoc();
  if (!doc) {
    pathEl.textContent = "новый файл";
    posEl.textContent = "1:1";
    countEl.textContent = "0 символов";
    langStatusEl.textContent = "";
    syncServerUI();
    return;
  }
  const state = doc.view.state;
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  posEl.textContent = `${line.number}:${head - line.from + 1}`;
  countEl.textContent = `${state.doc.length} символов`;
  const prefix = folder ? `${folder.name}/` : "";
  pathEl.textContent = doc.dirty ? `● ${prefix}${doc.path || doc.name}` : `${prefix}${doc.path || doc.name}`;
  langStatusEl.textContent = langById(doc.langId).label;
  indentStatusEl.textContent = `отступ ${settings.indent}`;
  syncServerUI();
}

// --- open / save ----------------------------------------------------------

async function saveDoc(doc: Doc, saveAs = false) {
  const text = doc.view.state.doc.toString();
  try {
    if (doc.handle && !saveAs) {
      await writeHandle(doc.handle, text);
      doc.dirty = false;
      paintTab(doc);
      updateStatus();
      showMessage("Сохранено");
      return;
    }

    if (supportsFilePickers) {
      const handle = await pickSaveTarget(doc.name);
      if (!handle) return;
      await writeHandle(handle, text);
      if (doc.path) pathToDoc.delete(doc.path);
      doc.handle = handle;
      doc.name = handle.name;
      doc.path = "";
      doc.dirty = false;
      paintTab(doc);
      applyLanguage(doc, langForPath(handle.name).id);
      updateStatus();
      showMessage("Сохранено");
      return;
    }
  } catch (error) {
    showMessage("Не удалось сохранить файл");
    console.error(error);
    return;
  }

  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = doc.name;
  a.click();
  URL.revokeObjectURL(url);
  doc.dirty = false;
  paintTab(doc);
  updateStatus();
}

async function openFileDialog() {
  if (supportsFilePickers) {
    const picked = await pickFile();
    if (!picked) return;
    createDoc({
      name: picked.name,
      handle: picked.handle,
      text: picked.text,
      langId: langForPath(picked.name).id,
    });
    return;
  }
  fileInput.value = "";
  fileInput.click();
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  createDoc({
    name: file.name,
    handle: null,
    text: await file.text(),
    langId: langForPath(file.name).id,
  });
});

async function openByPath(path: string) {
  const existing = pathToDoc.get(path);
  if (existing) {
    activate(existing);
    return;
  }
  const handle = fileIndex.get(path);
  if (!handle) {
    showMessage("Файл не найден в папке");
    return;
  }
  try {
    const text = await readHandle(handle);
    if (text.includes("\u0000")) {
      showMessage("Это двоичный файл, открыть нельзя");
      return;
    }
    const name = path.split("/").pop() ?? path;
    createDoc({ name, path, handle, text, langId: langForPath(name).id });
  } catch (error) {
    showMessage(error instanceof Error ? error.message : "Не удалось прочитать файл");
  }
}

function freshName(ext: string): string {
  let n = docSeq + 1;
  while (docs.some((d) => d.name === `untitled-${n}.${ext}`)) n += 1;
  return `untitled-${n}.${ext}`;
}

function newFile() {
  hideBoot();
  // The new tab keeps the language picked in the header selector.
  const langId = langSelect.value || "ts";
  const lang = langById(langId);
  createDoc({
    name: freshName(lang.ext),
    text: "",
    langId,
  });
}

// --- folder tree ----------------------------------------------------------

function renderFolder() {
  if (!folder) return;
  treeEl.replaceChildren();
  treeHint.hidden = true;
  treeEl.hidden = false;
  void loadTreeChildren(folder.handle, "", treeEl, 0);
}

const selectedFiles = new Set<string>();

async function loadTreeChildren(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  parent: HTMLElement,
  depth: number,
) {
  const children = await listChildren(dir);
  for (const child of children) {
    const path = `${prefix}${child.name}`;
    const row = document.createElement("div");
    row.className = "tree-row";
    row.style.paddingLeft = `${8 + depth * 12}px`;

    const caret = document.createElement("span");
    caret.className = "tree-caret";
    row.append(caret);

    const name = document.createElement("span");
    name.className = "tree-name";
    name.textContent = child.name;
    row.append(name);

    if (child.handle.kind === "directory") {
      const wrap = document.createElement("div");
      wrap.className = "tree-dir";
      wrap.append(row);
      const childrenEl = document.createElement("div");
      childrenEl.className = "tree-children";
      wrap.append(childrenEl);
      parent.append(wrap);
      caret.textContent = "▸";

      let loaded = false;
      row.addEventListener("click", () => {
        const open = wrap.classList.toggle("open");
        caret.textContent = open ? "▾" : "▸";
        if (open && !loaded) {
          loaded = true;
          void loadTreeChildren(
            child.handle as FileSystemDirectoryHandle,
            `${path}/`,
            childrenEl,
            depth + 1,
          );
        }
      });
    } else {
      const fileHandle = child.handle as FileSystemFileHandle;
      fileIndex.set(path, fileHandle);
      parent.append(row);
      if (selectedFiles.has(path)) row.classList.add("selected");
      row.addEventListener("click", () => {
        selectedFiles.clear();
        selectedFiles.add(path);
        document
          .querySelectorAll(".tree-row.selected")
          .forEach((el) => el.classList.remove("selected"));
        row.classList.add("selected");
        void openByPath(path);
      });
    }
  }
}

async function openFolderDialog() {
  if (!supportsFolders) {
    showMessage("Браузер не поддерживает открытие папок");
    return;
  }
  const picked = await pickFolder();
  if (!picked) return;
  await useFolder(picked);
}

async function useFolder(picked: Folder) {
  folder = picked;
  hideBoot();
  fileIndex = new Map();
  renderFolder();
  rememberProject(picked.name);
  void saveFolderHandle(picked.name, picked.handle);
  renderRecent();
  showMessage("Читаю папку…");
  indexing = true;
  const files = await indexFolder(picked.handle);
  indexing = false;
  for (const file of files) fileIndex.set(file.path, file.handle);
  showMessage(`Файлов в папке: ${files.length}`);
}

// --- welcome screen -------------------------------------------------------

type PermHandle = FileSystemDirectoryHandle & {
  queryPermission?(d: { mode: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(d: { mode: "read" | "readwrite" }): Promise<PermissionState>;
};

async function askPermission(
  handle: FileSystemDirectoryHandle,
): Promise<boolean> {
  const perm = handle as PermHandle;
  if (!perm.queryPermission) return true;
  const opts = { mode: "readwrite" as const };
  if ((await perm.queryPermission(opts)) === "granted") return true;
  if (!perm.requestPermission) return false;
  return (await perm.requestPermission(opts)) === "granted";
}

async function openRecentProject(name: string) {
  const stored = await loadFolderHandle(name);
  if (stored && (await askPermission(stored))) {
    await useFolder({ handle: stored, name: stored.name || name });
    return;
  }
  showMessage(`Нет доступа к «${name}». Откройте папку заново.`);
}

function renderRecent() {
  const groups = groupProjects(recentProjects());
  recentListEl.replaceChildren();

  if (!groups.length) {
    const empty = document.createElement("p");
    empty.className = "recent-empty";
    empty.textContent = "Пока пусто. Откройте папку — проект появится здесь.";
    recentListEl.append(empty);
    return;
  }

  for (const group of groups) {
    const head = document.createElement("div");
    head.className = "recent-group";
    head.textContent = group.title;
    recentListEl.append(head);

    for (const item of group.items) {
      const btn = document.createElement("button");
      btn.className = "recent-item";
      btn.type = "button";
      btn.title = item.name;
      const name = document.createElement("span");
      name.className = "recent-name";
      name.textContent = item.name;
      const time = document.createElement("span");
      time.className = "recent-time";
      time.textContent = projectTimeLabel(item.opened);
      btn.append(name, time);
      btn.addEventListener("click", () => {
        hideBoot();
        void openRecentProject(item.name);
      });
      recentListEl.append(btn);
    }
  }
}

function renderAccount() {
  const user = currentUser();
  accountNameEl.textContent = user.name;
  accountAvatarEl.textContent = initials(user.name);
  accountNoteEl.textContent =
    user.mode === "online"
      ? user.email
      : user.mode === "local"
        ? "локальный профиль"
        : "гость";
  renderAccountWindow();
}

function modeText(mode: string): string {
  if (mode === "online") return "облачный";
  if (mode === "local") return "локальный";
  return "гость";
}

function providerText(user: { provider?: string; mode: string }): string {
  if (user.provider === "google") return "Google";
  if (user.provider === "github") return "GitHub";
  return user.mode === "online" ? "почта и пароль" : "нет";
}

function renderAccountWindow() {
  const user = currentUser();
  accAvatarEl.textContent = initials(user.name);
  accNameEl.textContent = user.name;
  accMailEl.textContent = user.email || "почты нет";
  accModeEl.textContent = modeText(user.mode);
  accProviderEl.textContent = providerText(user);
  accSignBtn.textContent = user.mode === "guest" ? "Войти" : "Выйти";
  accGithubBtn.hidden = !isCloudUser();
  accSignAllBtn.hidden = !isSignedIn() || user.mode !== "online";
  accRenameInput.value = user.name;
  accRenameInput.disabled = !isSignedIn() || user.mode === "guest";
  accRenameSave.disabled = accRenameInput.disabled;
  accRenameNote.textContent =
    user.mode === "guest"
      ? "Войдите в аккаунт, чтобы сменить имя."
      : "Имя видно другим людям в комнатах и командах.";
  void refreshGithubLabel();
}

async function refreshGithubLabel() {
  if (!isCloudUser()) {
    accGithubEl.textContent = "нужен облачный вход";
    return;
  }
  accGithubEl.textContent = "проверяю…";
  accGithubEl.textContent = (await hasGithubAccount())
    ? "подключён"
    : "не подключён";
}

function openAccountWindow() {
  renderAccountWindow();
  accountWindowEl.hidden = false;
}

function closeAccountWindow() {
  accountWindowEl.hidden = true;
}

function openSettingsWindow() {
  syncSettingsUI();
  settingsWindowEl.hidden = false;
}

function closeSettingsWindow() {
  settingsWindowEl.hidden = true;
}

// --- auth window ----------------------------------------------------------

type AuthTab = "in" | "up";
let authTab: AuthTab = "in";

function fillAuthForm() {
  const list = profiles();
  authProfilesEl.hidden = authTab !== "in" || list.length === 0;
  authProfilesListEl.replaceChildren();

  for (const profile of list) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "auth-profile";
    btn.title = `Войти как ${profile.name}`;

    const avatar = document.createElement("span");
    avatar.className = "account-avatar";
    avatar.textContent = initials(profile.name);

    const name = document.createElement("span");
    name.className = "auth-profile-name";
    name.textContent = profile.name;

    const mail = document.createElement("span");
    mail.className = "auth-profile-mail";
    mail.textContent = profile.email;

    btn.append(avatar, name, mail);
    btn.addEventListener("click", () => {
      setAuthTab("in");
      authEmailInput.value = profile.email;
      authPasswordInput.focus();
    });
    authProfilesListEl.append(btn);
  }
}

function setAuthTab(tab: AuthTab) {
  authTab = tab;
  for (const btn of authTabEls) {
    btn.classList.toggle("active", btn.dataset.authTab === tab);
  }
  authNameField.hidden = tab !== "up";
  authSubmitBtn.textContent = tab === "up" ? "Создать аккаунт" : "Войти";
  authPasswordInput.autocomplete = tab === "up" ? "new-password" : "current-password";
  authErrorEl.textContent = "";
  fillAuthForm();
}

function openAuth() {
  authNetEl.textContent = networkNote();
  authErrorEl.textContent = "";
  authEl.hidden = false;
  setAuthTab(authTab);
  (authTab === "up" ? authNameInput : authEmailInput).focus();
}

function closeAuth() {
  authEl.hidden = true;
  authPasswordInput.value = "";
  authErrorEl.textContent = "";
}

function finishAuth(message: string) {
  closeAuth();
  hideBoot();
  renderAccount();
  renderRecent();
  showMessage(message);
  void startOnline();
}

async function submitAuth() {
  authErrorEl.textContent = "";
  authSubmitBtn.disabled = true;
  try {
    const user =
      authTab === "up"
        ? await signUp(
            authNameInput.value,
            authEmailInput.value,
            authPasswordInput.value,
          )
        : await signIn(authEmailInput.value, authPasswordInput.value);
    finishAuth(`Вы вошли как ${user.name}`);
  } catch (error) {
    authErrorEl.textContent =
      error instanceof Error ? error.message : "Не удалось войти.";
  } finally {
    authSubmitBtn.disabled = false;
  }
}

// --- quick open -----------------------------------------------------------

function quickOpen() {
  if (!folder) {
    showMessage("Сначала откройте папку");
    return;
  }
  if (indexing) showMessage("Папка ещё читается…");
  const items = [...fileIndex.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map<PickItem>((path) => {
      const parts = path.split("/");
      const name = parts.pop() ?? path;
      return {
        label: name,
        detail: parts.join("/"),
        run: () => void openByPath(path),
      };
    });
  void quickPick("Имя файла…", items, "Файл не найден").then((item) => item?.run());
}

// --- find in files --------------------------------------------------------

async function findInFiles() {
  if (!folder) {
    showMessage("Сначала откройте папку");
    return;
  }

  const host = document.createElement("div");
  host.className = "overlay";
  const box = document.createElement("div");
  box.className = "picker";
  const input = document.createElement("input");
  input.className = "picker-input";
  input.placeholder = "Искать в файлах папки…";
  input.spellcheck = false;
  const results = document.createElement("div");
  results.className = "results";
  const info = document.createElement("div");
  info.className = "result-info";
  info.textContent = "Введите текст запроса";
  box.append(input, info, results);
  host.append(box);
  document.body.append(host);
  input.focus();

  const close = () => {
    host.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  document.addEventListener("keydown", onKey);
  host.addEventListener("mousedown", (e) => {
    if (e.target === host) close();
  });

  let runId = 0;
  let timer = 0;

  async function search(query: string) {
    const id = ++runId;
    results.replaceChildren();
    const q = query.trim();
    if (!q) {
      info.textContent = "Введите текст запроса";
      return;
    }
    info.textContent = "Поиск…";

    const needle = q.toLowerCase();
    const found = new Map<string, { line: number; text: string; col: number }[]>();
    let total = 0;
    const paths = [...fileIndex.keys()];

    for (const path of paths) {
      if (id !== runId || total >= 300) break;
      const handle = fileIndex.get(path);
      if (!handle) continue;
      try {
        const file = await handle.getFile();
        if (file.size > 512 * 1024) continue;
        const text = await file.text();
        if (text.includes("\u0000")) continue;
        const lower = text.toLowerCase();
        let at = lower.indexOf(needle);
        if (at < 0) continue;
        const lines = text.split("\n");
        let lineIndex = 0;
        let offset = 0;
        let hits: { line: number; text: string; col: number }[] = [];
        while (at >= 0 && total < 300) {
          while (lineIndex + 1 < lines.length && offset + lines[lineIndex].length + 1 <= at) {
            offset += lines[lineIndex].length + 1;
            lineIndex += 1;
          }
          const col = at - offset;
          hits.push({ line: lineIndex + 1, text: lines[lineIndex], col });
          total += 1;
          at = lower.indexOf(needle, at + needle.length);
        }
        if (hits.length) found.set(path, hits.slice(0, 20));
      } catch {
        // Skip files that cannot be read.
      }
    }

    if (id !== runId) return;

    if (!total) {
      info.textContent = "Ничего не найдено";
      return;
    }
    info.textContent = `Найдено совпадений: ${total}`;

    for (const [path, hits] of found) {
      const header = document.createElement("div");
      header.className = "result-file";
      header.textContent = path;
      results.append(header);
      for (const hit of hits) {
        const row = document.createElement("div");
        row.className = "result-row";
        row.title = `${path}:${hit.line}`;
        const preview = hit.text.trim();
        const start = Math.max(0, hit.col - 40);
        const slice = (start > 0 ? "…" : "") + preview.slice(start, start + 160);
        const at = slice.toLowerCase().indexOf(needle);
        if (at >= 0) {
          row.append(document.createTextNode(`${hit.line}: ` + slice.slice(0, at)));
          const mark = document.createElement("mark");
          mark.textContent = slice.slice(at, at + q.length);
          row.append(mark, document.createTextNode(slice.slice(at + q.length)));
        } else {
          row.textContent = `${hit.line}: ${slice}`;
        }
        row.addEventListener("click", () => {
          close();
          void openAt(path, hit.line, hit.col + 1);
        });
        results.append(row);
      }
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void search(input.value), 250);
  });
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(timer);
      void search(input.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });
}

async function openAt(path: string, lineNumber: number, column: number) {
  await openByPath(path);
  const doc = pathToDoc.get(path);
  if (!doc) return;
  const state = doc.view.state;
  const line = state.doc.line(Math.min(lineNumber, state.doc.lines));
  const pos = Math.min(line.from + column - 1, line.to);
  doc.view.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: "center" }),
  });
  doc.view.focus();
}

// --- commands -------------------------------------------------------------

async function formatDocument() {
  const doc = activeDoc();
  if (!doc) return;
  if (!parserForMode(doc.langId)) {
    showMessage("Для этого языка форматтера нет");
    return;
  }
  const text = doc.view.state.doc.toString();
  const cursor = doc.view.state.selection.main.head;
  try {
    const result = await formatText(text, doc.langId, settings.indent, cursor);
    if (!result) return;
    doc.view.dispatch({
      changes: { from: 0, to: text.length, insert: result.formatted },
      selection:
        result.cursor !== null ? { anchor: result.cursor } : undefined,
    });
    showMessage("Документ отформатирован");
  } catch (error) {
    showMessage("Не удалось отформатировать: ошибка в коде");
    console.error(error);
  }
}

async function goToLine() {
  const doc = activeDoc();
  if (!doc) return;
  const head = doc.view.state.selection.main.head;
  const current = doc.view.state.doc.lineAt(head).number;
  const value = await promptText("Перейти к строке", "Номер строки", String(current));
  if (!value) return;
  const lineNo = Number.parseInt(value, 10);
  if (!Number.isFinite(lineNo)) return;
  const state = doc.view.state;
  const line = state.doc.line(Math.min(Math.max(1, lineNo), state.doc.lines));
  doc.view.dispatch({
    selection: { anchor: line.from },
    effects: EditorView.scrollIntoView(line.from, { y: "center" }),
  });
  doc.view.focus();
}

function setWrap(wrap: boolean) {
  settings.wrap = wrap;
  for (const doc of docs) {
    doc.view.dispatch({
      effects: wrapComp.reconfigure(wrap ? EditorView.lineWrapping : []),
    });
  }
  showMessage(wrap ? "Перенос строк включён" : "Перенос строк выключен");
}

function setIndent(width: number) {
  settings.indent = width;
  for (const doc of docs) {
    doc.view.dispatch({
      effects: indentComp.reconfigure([
        indentUnit.of(pad(width)),
        EditorState.tabSize.of(width),
      ]),
    });
  }
  updateStatus();
  showMessage(`Отступ: ${width}`);
}

function setVim(on: boolean) {
  settings.vim = on;
  for (const doc of docs) {
    doc.view.dispatch({
      effects: vimComp.reconfigure(on ? vim({ status: true }) : []),
    });
    doc.view.focus();
  }
  document.body.classList.toggle("vim-on", on);
  showMessage(on ? "Режим Vim включён" : "Режим Vim выключен");
}

function setFontSize(size: number) {
  settings.fontSize = Math.min(28, Math.max(10, size));
  document.documentElement.style.setProperty("--editor-size", `${settings.fontSize}px`);
  showMessage(`Шрифт: ${settings.fontSize}px`);
}

// --- panels ---------------------------------------------------------------

function hideBoot() {
  bootEl.classList.add("hidden");
}

const LED_COLORS = ["#d46a5f", "#d8b05a", "#6fbf8f", "#6f9fd8", "#cf8bc4"];

function buildGarland() {
  const count = 49;
  for (let i = 0; i < count; i++) {
    const x = (i * 100) / (count - 1);
    const local = x % 6.25;
    const y = 6 + 12 * (1 - ((local - 3.125) / 3.125) ** 2);
    const color = LED_COLORS[i % LED_COLORS.length];
    const led = document.createElement("span");
    led.className = "led";
    led.style.left = `${x}%`;
    led.style.top = `${y}px`;
    led.style.background = color;
    led.style.boxShadow = `0 0 4px ${color}88`;
    led.style.animationDelay = `${(i % 13) * 0.12}s`;
    garlandBar.append(led);
  }
}

function showPanel(name: string) {
  for (const btn of railButtons) {
    btn.classList.toggle("active", btn.dataset.panel === name);
  }
  for (const panel of panelEls) {
    panel.classList.toggle("active", panel.id === `panel-${name}`);
  }
  if (name === "extensions") renderExtensions();
  if (name === "settings") openSettingsWindow();
  if (name === "people" && requireCloud()) void loadPeople();
}

function renderExtensions() {
  extensionsList.replaceChildren();
  for (const lang of LANGS) {
    const item = document.createElement("div");
    item.className = "ext-item";
    item.textContent = lang.label;
    const sub = document.createElement("span");
    sub.textContent = lang.ext ? `.${lang.ext} — встроено` : "встроено";
    item.append(sub);
    extensionsList.append(item);
  }
}

// --- local server (HTML preview) ------------------------------------------

let previewOn = false;

function stopServer() {
  previewOn = false;
  previewEl.hidden = true;
  previewFrame.removeAttribute("srcdoc");
  previewNoteEl.textContent = "";
  serverUrlEl.textContent = "";
  syncServerUI();
}

function startServer() {
  const doc = activeDoc();
  if (!doc || doc.langId !== "html") return;
  const html = doc.view.state.doc.toString();
  // An iframe in this window, not a second window: a new window with a blob:
  // link failed in the desktop webview and threw a DOM error.
  previewFrame.removeAttribute("srcdoc");
  previewFrame.srcdoc = html;
  previewEl.hidden = false;
  previewOn = true;
  previewNoteEl.textContent = `из «${doc.name}»`;
  serverUrlEl.textContent = "Страница открыта в окне редактора";
  showMessage("Предпросмотр открыт");
  syncServerUI();
}

function isHtmlDoc() {
  return activeDoc()?.langId === "html";
}

function syncServerUI() {
  const html = isHtmlDoc();
  serverBtn.hidden = !html;
  if (!html && serverBtn.classList.contains("active")) showPanel("files");
  // The preview belongs to the HTML file: hide it when another tab is active.
  if (!html && previewOn) {
    previewOn = false;
    previewEl.hidden = true;
    previewFrame.removeAttribute("srcdoc");
    previewNoteEl.textContent = "";
    serverUrlEl.textContent = "";
  }
  serverStart.disabled = !html;
  serverReload.disabled = !previewOn;
  serverStop.disabled = !previewOn;
  serverNote.textContent = html
    ? "Страница берётся из текущего файла и открывается в окне редактора."
    : "Откройте HTML-файл, чтобы запустить предпросмотр.";
}

function setWrapUi(wrap: boolean) {
  setWrap(wrap);
  setWrapEl.checked = wrap;
}

function setIndentUi(width: number) {
  setIndent(width);
  setIndentEl.value = String(width);
}

function setFontUi(size: number) {
  setFontSize(size);
  setFontEl.value = String(settings.fontSize);
}

function setVimUi(on: boolean) {
  setVim(on);
  setVimEl.checked = on;
}

function syncSettingsUI() {
  setWrapEl.checked = settings.wrap;
  setIndentEl.value = String(settings.indent);
  setFontEl.value = String(settings.fontSize);
  setVimEl.checked = settings.vim;
}

function buildCommands(): PickItem[] {
  const withDoc = (fn: (doc: Doc) => void) => () => {
    const doc = activeDoc();
    if (doc) fn(doc);
  };

  return [
    { label: "Открыть папку", run: () => void openFolderDialog() },
    { label: "Открыть файл", detail: "Ctrl+O", run: () => void openFileDialog() },
    { label: "Новый файл", run: newFile },
    { label: "Сохранить", detail: "Ctrl+S", run: withDoc((doc) => void saveDoc(doc)) },
    { label: "Сохранить как", detail: "Ctrl+Shift+S", run: withDoc((doc) => void saveDoc(doc, true)) },
    { label: "Терминал", detail: "Ctrl+`", run: toggleTerminal },
    { label: "Люди и команды", run: () => showPanel("people") },
    { label: "Закрыть вкладку", detail: "Alt+W", run: withDoc(closeDoc) },
    { label: "Следующая вкладка", detail: "Ctrl+Tab", run: nextTab },
    { label: "Быстрый переход к файлу", detail: "Ctrl+P", run: quickOpen },
    { label: "Поиск по файлам папки", detail: "Ctrl+Shift+F", run: () => void findInFiles() },
    { label: "Перейти к строке", detail: "Ctrl+G", run: () => void goToLine() },
    { label: "Форматировать документ", detail: "Shift+Alt+F", run: () => void formatDocument() },
    { label: "Режим Vim", detail: settings.vim ? "включён" : "выключен", run: () => setVim(!settings.vim) },
    { label: "Перенос строк", detail: settings.wrap ? "включён" : "выключен", run: () => setWrap(!settings.wrap) },
    { label: "Отступ: 2 пробела", run: () => setIndent(2) },
    { label: "Отступ: 4 пробела", run: () => setIndent(4) },
    { label: "Шрифт больше", run: () => setFontSize(settings.fontSize + 1) },
    { label: "Шрифт меньше", run: () => setFontSize(settings.fontSize - 1) },
  ];
}

function commandPalette() {
  void quickPick("Команда…", buildCommands).then((item) => item?.run());
}

// --- menu bar -------------------------------------------------------------

type MenuEntry = { label: string; keys?: string; run: () => void } | "sep";

function editorCommand(run: (view: EditorView) => boolean): () => void {
  return () => {
    const doc = activeDoc();
    if (!doc) {
      showMessage("Сначала откройте файл");
      return;
    }
    run(doc.view);
    doc.view.focus();
  };
}

function withDoc(run: (doc: Doc) => void): () => void {
  return () => {
    const doc = activeDoc();
    if (doc) run(doc);
    else showMessage("Сначала откройте файл");
  };
}

const MENUS: Record<string, MenuEntry[]> = {
  file: [
    { label: "Новый файл", keys: "Ctrl+N", run: newFile },
    { label: "Открыть файл…", keys: "Ctrl+O", run: () => void openFileDialog() },
    { label: "Открыть папку…", keys: "Ctrl+Shift+O", run: () => void openFolderDialog() },
    "sep",
    { label: "Сохранить", keys: "Ctrl+S", run: withDoc((doc) => void saveDoc(doc)) },
    { label: "Сохранить как…", keys: "Ctrl+Shift+S", run: withDoc((doc) => void saveDoc(doc, true)) },
    "sep",
    { label: "Закрыть вкладку", keys: "Alt+W", run: withDoc(closeDoc) },
  ],
  edit: [
    { label: "Отменить", keys: "Ctrl+Z", run: editorCommand(undo) },
    { label: "Вернуть", keys: "Ctrl+Y", run: editorCommand(redo) },
    "sep",
    { label: "Найти", keys: "Ctrl+F", run: editorCommand(openSearchPanel) },
    { label: "Форматировать документ", keys: "Shift+Alt+F", run: () => void formatDocument() },
  ],
  select: [
    { label: "Следующее совпадение", keys: "Ctrl+D", run: editorCommand(selectNextOccurrence) },
    { label: "Курсор выше", keys: "Shift+Alt+↑", run: editorCommand(addCursorAbove) },
    { label: "Курсор ниже", keys: "Shift+Alt+↓", run: editorCommand(addCursorBelow) },
    "sep",
    { label: "Выделить всё", keys: "Ctrl+A", run: editorCommand(selectAll) },
  ],
  go: [
    { label: "Палитра команд…", keys: "Ctrl+Shift+P", run: commandPalette },
    { label: "Быстрый переход к файлу…", keys: "Ctrl+P", run: quickOpen },
    { label: "Перейти к строке…", keys: "Ctrl+G", run: () => void goToLine() },
    { label: "Поиск по файлам папки…", keys: "Ctrl+Shift+F", run: () => void findInFiles() },
    "sep",
    { label: "Следующая вкладка", keys: "Ctrl+Tab", run: nextTab },
  ],
  run: [
    { label: "Терминал", keys: "Ctrl+`", run: toggleTerminal },
    "sep",
    { label: "Запустить сервер", run: startServer },
    { label: "Обновить предпросмотр", run: startServer },
    { label: "Остановить сервер", run: stopServer },
  ],
  help: [
    {
      label: "Сочетания клавиш",
      run: () =>
        window.alert(
          [
            "Ctrl+O — открыть файл",
            "Ctrl+S — сохранить",
            "Ctrl+N — новый файл",
            "Ctrl+Shift+O — открыть папку",
            "Ctrl+Shift+P — палитра команд",
            "Ctrl+P — быстрый переход к файлу",
            "Ctrl+Shift+F — поиск по файлам",
            "Ctrl+G — перейти к строке",
            "Shift+Alt+F — форматировать",
            "Alt+W — закрыть вкладку",
            "Ctrl+Tab — следующая вкладка",
          ].join("\n"),
        ),
    },
    {
      label: "О программе",
      run: () =>
        window.alert("JetEdit 0.2.0\nРедактор кода. Терминал, облачный вход, команды."),
    },
  ],
};

let openMenu: HTMLElement | null = null;

function closeMenus() {
  for (const menu of menuEls) {
    menu.classList.remove("open");
    menu.querySelector<HTMLElement>(".menu-pop")!.hidden = true;
  }
  openMenu = null;
}

function showMenu(menu: HTMLElement) {
  closeMenus();
  menu.classList.add("open");
  menu.querySelector<HTMLElement>(".menu-pop")!.hidden = false;
  openMenu = menu;
}

function buildMenus() {
  for (const menu of menuEls) {
    const pop = menu.querySelector<HTMLElement>(".menu-pop")!;
    const entries = MENUS[menu.dataset.menu ?? ""] ?? [];

    for (const entry of entries) {
      if (entry === "sep") {
        const sep = document.createElement("div");
        sep.className = "menu-sep";
        pop.append(sep);
        continue;
      }
      const item = document.createElement("button");
      item.className = "menu-item";
      const label = document.createElement("span");
      label.textContent = entry.label;
      item.append(label);
      if (entry.keys) {
        const keys = document.createElement("kbd");
        keys.textContent = entry.keys;
        item.append(keys);
      }
      item.addEventListener("click", () => {
        closeMenus();
        entry.run();
      });
      pop.append(item);
    }

    const btn = menu.querySelector<HTMLElement>(".menu-btn")!;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (openMenu === menu) closeMenus();
      else showMenu(menu);
    });
    menu.addEventListener("mouseenter", () => {
      if (openMenu && openMenu !== menu) showMenu(menu);
    });
  }
}

// --- people and teams -----------------------------------------------------

const peopleBody = document.querySelector<HTMLElement>("#people-body")!;
const peopleTabEls = [
  ...document.querySelectorAll<HTMLButtonElement>("#panel-people .people-tab"),
];

let peoplePanelTab: "people" | "teams" = "people";
let peopleFilter: "all" | "google" | "github" | "email" = "all";

let peopleList: Person[] = [];
let friendLinks: FriendLink[] = [];
let teamList: Team[] = [];
let inviteList: TeamInvite[] = [];
let peopleLoading = false;

const PROVIDER_LABEL: Record<string, string> = {
  google: "Google",
  github: "GitHub",
  email: "по базе",
};

/** People and teams need a cloud account. A guest gets the auth window. */
function requireCloud(): boolean {
  if (isCloudUser()) return true;
  showMessage("Извините, но сначала надо войти в аккаунт");
  setAuthTab("in");
  openAuth();
  return false;
}

function note(text: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "people-note";
  p.textContent = text;
  return p;
}

function peopleAction(text: string, run: () => void): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "people-action";
  btn.textContent = text;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!requireCloud()) return;
    run();
  });
  return btn;
}

function personRow(person: Person, action: HTMLElement | null): HTMLElement {
  const row = document.createElement("div");
  row.className = "people-row";

  const avatar = document.createElement("div");
  avatar.className = "people-avatar";
  if (person.avatar_url) {
    const img = document.createElement("img");
    img.src = person.avatar_url;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    avatar.append(img);
  } else {
    avatar.textContent = initials(person.name);
  }

  const main = document.createElement("div");
  main.className = "people-main";
  const name = document.createElement("span");
  name.className = "people-name";
  name.textContent = person.name;
  const sub = document.createElement("span");
  sub.className = "people-sub";
  sub.textContent = `${person.email} · ${PROVIDER_LABEL[person.provider] ?? "по базе"}`;
  main.append(name, sub);

  row.append(avatar, main);
  if (action) row.append(action);
  return row;
}

function renderPeopleTab() {
  const me = currentUser().id;
  const filters: [typeof peopleFilter, string][] = [
    ["all", "Все"],
    ["google", "Google"],
    ["github", "GitHub"],
    ["email", "По базе"],
  ];

  const bar = document.createElement("div");
  bar.className = "people-filters";
  for (const [id, label] of filters) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "people-chip" + (peopleFilter === id ? " active" : "");
    chip.textContent = label;
    chip.addEventListener("click", () => {
      peopleFilter = id;
      renderPeopleBody();
    });
    bar.append(chip);
  }
  peopleBody.append(bar);

  const incoming = friendLinks.filter((l) => l.incoming);
  if (incoming.length) {
    peopleBody.append(note("Заявки в друзья"));
    for (const link of incoming) {
      const person = peopleList.find((p) => p.id === link.other);
      if (!person) continue;
      const row = personRow(
        person,
        peopleAction("Принять", () => {
          void answerFriend(link.id, true)
            .then(() => {
              showMessage(`Теперь вы друзья: ${person.name}`);
              void loadPeople();
            })
            .catch((e: unknown) =>
              showMessage(e instanceof Error ? e.message : "Не удалось принять заявку"),
            );
        }),
      );
      peopleBody.append(row);
    }
    peopleBody.append(note("Люди"));
  }

  const visible = peopleList.filter(
    (p) => p.id !== me && (peopleFilter === "all" || p.provider === peopleFilter),
  );

  if (!visible.length) {
    peopleBody.append(note("Здесь пока никого нет."));
    return;
  }

  for (const person of visible) {
    const link = friendLinks.find((l) => l.other === person.id);
    let action: HTMLElement;
    if (link?.status === "active") {
      action = peopleAction("в друзьях", () => undefined);
      (action as HTMLButtonElement).disabled = true;
    } else if (link?.status === "pending") {
      action = peopleAction("заявка отправлена", () => undefined);
      (action as HTMLButtonElement).disabled = true;
    } else {
      action = peopleAction("В друзья", () => {
        void addFriend(person.id)
          .then(() => {
            showMessage(`Заявка отправлена: ${person.name}`);
            void loadPeople();
          })
          .catch((e: unknown) =>
            showMessage(e instanceof Error ? e.message : "Не удалось отправить заявку"),
          );
      });
    }
    peopleBody.append(personRow(person, action));
  }
}

async function inviteFlow(team: Team) {
  const me = currentUser().id;
  const items = peopleList
    .filter((p) => p.id !== me)
    .map<PickItem>((p) => ({
      label: p.name,
      detail: `${p.email} · ${PROVIDER_LABEL[p.provider] ?? "по базе"}`,
      run: () => {
        void inviteToTeam(team.id, p.id)
          .then(() => {
            showMessage(`Приглашение отправлено: ${p.name}`);
            void loadPeople();
          })
          .catch((e: unknown) =>
            showMessage(e instanceof Error ? e.message : "Не удалось пригласить"),
          );
      },
    }));
  if (!items.length) {
    showMessage("Пока некого приглашать");
    return;
  }
  const picked = await quickPick(`Кого пригласить в «${team.name}»?`, items, "Никого не нашли");
  picked?.run();
}

function renderTeamsTab() {
  if (!teamList.length) {
    peopleBody.append(note("У вас пока нет команд. Создайте первую."));
  }

  const row = document.createElement("div");
  row.className = "people-input-row";
  const input = document.createElement("input");
  input.className = "people-input";
  input.placeholder = "Название команды";
  input.maxLength = 40;
  const create = document.createElement("button");
  create.type = "button";
  create.className = "people-action";
  create.textContent = "Создать";
  create.addEventListener("click", () => {
    if (!requireCloud()) return;
    const name = input.value;
    void createTeam(name)
      .then((team) => {
        showMessage(`Команда «${team.name}» создана`);
        void loadPeople();
      })
      .catch((e: unknown) =>
        showMessage(e instanceof Error ? e.message : "Не удалось создать команду"),
      );
  });
  row.append(input, create);
  peopleBody.append(row);

  if (inviteList.length) {
    peopleBody.append(note("Приглашения вам"));
    for (const invite of inviteList) {
      const box = document.createElement("div");
      box.className = "people-team";
      const head = document.createElement("div");
      head.className = "people-team-head";
      const title = document.createElement("span");
      title.textContent = invite.team;
      const buttons = document.createElement("span");
      const yes = peopleAction("Принять", () => {
        void answerInvite(invite.team_id, true)
          .then(() => {
            showMessage(`Вы в команде «${invite.team}»`);
            void loadPeople();
          })
          .catch((e: unknown) =>
            showMessage(e instanceof Error ? e.message : "Не удалось принять"),
          );
      });
      const no = peopleAction("Отклонить", () => {
        void answerInvite(invite.team_id, false)
          .then(() => void loadPeople())
          .catch((e: unknown) =>
            showMessage(e instanceof Error ? e.message : "Не удалось отклонить"),
          );
      });
      buttons.append(yes, document.createTextNode(" "), no);
      head.append(title, buttons);
      const sub = document.createElement("div");
      sub.className = "people-team-sub";
      sub.textContent = invite.from ? `От: ${invite.from}` : "Приглашение в команду";
      box.append(head, sub);
      peopleBody.append(box);
    }
  }

  if (!teamList.length) return;
  peopleBody.append(note("Мои команды"));
  for (const team of teamList) {
    const box = document.createElement("div");
    box.className = "people-team";
    const head = document.createElement("div");
    head.className = "people-team-head";
    const title = document.createElement("span");
    title.textContent = team.name;
    const invite = peopleAction("Пригласить", () => void inviteFlow(team));
    head.append(title, invite);
    const sub = document.createElement("div");
    sub.className = "people-team-sub";
    sub.textContent = team.owner_id === currentUser().id ? "вы владелец" : "участник";
    box.append(head, sub);
    peopleBody.append(box);
  }
}

function renderPeopleBody() {
  peopleBody.replaceChildren();

  if (!serverReady) {
    peopleBody.append(
      note(
        "Облако не подключено. Впишите адрес и ключ Supabase в файл .env и пересоберите редактор.",
      ),
    );
    return;
  }

  if (!isCloudUser()) {
    peopleBody.append(
      note(
        "Извините, но сначала надо войти в аккаунт. Люди и команды видны только в облачном аккаунте.",
      ),
    );
    const login = peopleAction("Войти", () => {
      setAuthTab("in");
      openAuth();
    });
    peopleBody.append(login);
    return;
  }

  if (peopleLoading) {
    peopleBody.append(note("Загружаю…"));
    return;
  }

  if (peoplePanelTab === "people") renderPeopleTab();
  else renderTeamsTab();
}

async function loadPeople() {
  if (!serverReady || !isCloudUser()) {
    renderPeopleBody();
    return;
  }
  peopleLoading = true;
  renderPeopleBody();
  try {
    const [people, friends, teams, invites] = await Promise.all([
      listPeople(),
      myFriends(),
      myTeams(),
      myInvites(),
    ]);
    peopleList = people;
    friendLinks = friends;
    teamList = teams;
    inviteList = invites;
  } catch (error) {
    showMessage(
      error instanceof Error ? error.message : "Не удалось загрузить людей",
    );
  } finally {
    peopleLoading = false;
    renderPeopleBody();
  }
}

for (const tab of peopleTabEls) {
  tab.addEventListener("click", () => {
    peoplePanelTab = tab.dataset.peopleTab === "teams" ? "teams" : "people";
    for (const other of peopleTabEls) {
      other.classList.toggle("active", other === tab);
    }
    renderPeopleBody();
  });
}

// --- online and rooms -----------------------------------------------------

let onlineUsers: OnlineUser[] = [];
let myGithub = false;
let remoteText = false;
let pendingJoin: string | null = null;
let sendTimer = 0;
let cursorTimer = 0;
let typingTimer = 0;
let typingAt = 0;

/** Ask the cloud if this account has GitHub. */
async function refreshGithub(): Promise<void> {
  myGithub = isCloudUser() ? await hasGithubAccount() : false;
  onlineMeEl.textContent = myGithub ? "github · можно в комнаты" : "только просмотр комнат";
}

/** Join the global channel after sign-in. */
async function startOnline(): Promise<void> {
  if (!serverReady || !isCloudUser()) {
    await stopPresence();
    renderOnline();
    return;
  }
  await refreshGithub();
  const user = currentUser();
  const room = currentRoom();
  await startPresence({
    id: user.id,
    name: user.name,
    avatar: user.avatar ?? "",
    hasGithub: myGithub,
  });
  setPresenceStatus(
    room ? `Кодит в комнате #${room.code}` : "В сети",
    room ? room.code : null,
  );
  renderOnline();
  syncCollabUi();
}

function renderOnline(): void {
  onlineCountEl.textContent = `В сети: ${onlineUsers.length}`;
  onlineListEl.replaceChildren();
  const me = currentUser().id;
  const room = currentRoom();

  if (!serverReady) {
    onlineNoteEl.textContent = "Облако не подключено: нет ключей Supabase.";
    return;
  }
  if (!isCloudUser()) {
    onlineNoteEl.textContent = "Войдите в аккаунт, чтобы видеть людей в сети.";
    return;
  }
  onlineNoteEl.textContent = myGithub
    ? "GitHub есть: комнаты доступны."
    : "Для комнат нужен GitHub. Список людей виден и с Google.";

  for (const person of onlineUsers) {
    const row = document.createElement("div");
    row.className = "online-row";

    const avatar = document.createElement("div");
    avatar.className = "online-avatar";
    if (person.avatar) {
      const img = document.createElement("img");
      img.src = person.avatar;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      avatar.append(img);
    } else {
      avatar.textContent = initials(person.name);
    }
    const dot = document.createElement("span");
    dot.className = "online-dot";
    avatar.append(dot);

    const main = document.createElement("div");
    main.className = "online-main";
    const name = document.createElement("span");
    name.className = "online-name";
    name.textContent = person.userId === me ? `${person.name} (вы)` : person.name;
    const status = document.createElement("span");
    status.className = "online-status";
    status.textContent = person.roomCode
      ? `Кодит в комнате #${person.roomCode}`
      : person.status;
    main.append(name, status);

    const badge = document.createElement("span");
    badge.className = person.hasGithub ? "online-badge github" : "online-badge";
    badge.textContent = person.hasGithub ? "GH" : "G";
    badge.title = person.hasGithub ? "GitHub" : "Google";

    row.append(avatar, main, badge);

    if (room && person.userId !== me && person.hasGithub) {
      const invite = document.createElement("button");
      invite.type = "button";
      invite.className = "online-invite";
      invite.textContent = "Пригласить";
      invite.addEventListener("click", () => {
        void copyText(joinLink(room.code), "Ссылка-приглашение скопирована");
      });
      row.append(invite);
    }

    onlineListEl.append(row);
  }

  if (!onlineUsers.length) {
    const empty = document.createElement("p");
    empty.className = "people-note";
    empty.textContent = "Пока никого нет. Откройте JetEdit на другом устройстве.";
    onlineListEl.append(empty);
  }
}

async function copyText(text: string, message: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showMessage(message);
  } catch {
    showMessage(text);
  }
}

function syncCollabUi(): void {
  const room = currentRoom();
  collabBar.hidden = !room;
  if (!room) {
    collabPeopleEl.replaceChildren();
    collabTypingEl.textContent = "";
    return;
  }
  collabRoomEl.textContent = `#${room.code} · ${room.name}`;
  roomCreateBtn.disabled = Boolean(room);
  roomJoinBtn.disabled = Boolean(room);
  renderOnline();
}

/** The doc that shared code lives in. */
function ensureRoomDoc(fileName: string): Doc {
  const name = fileName || "main.js";
  const found = docs.find((d) => d.name === name && !d.path);
  return found ?? createDoc({ name, text: "" });
}

function setDocText(doc: Doc, text: string): void {
  if (doc.view.state.doc.toString() === text) return;
  remoteText = true;
  doc.view.dispatch({
    changes: { from: 0, to: doc.view.state.doc.length, insert: text },
  });
  remoteText = false;
}

function noteRoomEdit(doc: Doc): void {
  if (!currentRoom()) return;
  const text = doc.view.state.doc.toString();
  keepRoomText(text, doc.name);
  window.clearTimeout(sendTimer);
  sendTimer = window.setTimeout(() => broadcastCode(text, doc.name), 120);
  const now = Date.now();
  if (now - typingAt > 1500) {
    typingAt = now;
    broadcastTyping(currentUser().name);
  }
}

function noteRoomCursor(doc: Doc): void {
  if (!currentRoom()) return;
  const state = doc.view.state;
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  const place = `${line.number}:${head - line.from + 1}`;
  window.clearTimeout(cursorTimer);
  cursorTimer = window.setTimeout(() => broadcastCursor(place), 250);
}

function showNeedGithub(): void {
  needGithubError.textContent = "";
  needGithubEl.hidden = false;
}

function openRoomUi(): void {
  const room = currentRoom();
  if (!room) return;
  const doc = ensureRoomDoc(room.activeFile);
  if (room.content) setDocText(doc, room.content);
  activate(doc);
  setPresenceStatus(`Кодит в комнате #${room.code}`, room.code);
  showPanel("online");
  syncCollabUi();
  showMessage(`Вы в комнате #${room.code}`);
}

async function createRoomFlow(): Promise<void> {
  if (!isCloudUser()) {
    requireCloud();
    return;
  }
  if (!myGithub) {
    showNeedGithub();
    return;
  }
  const title = await promptText("Название комнаты", "Например, Общий проект", "Комната");
  if (title === null) return;
  try {
    showMessage("Создаю комнату…");
    await createRoom(title, currentUser().name);
    openRoomUi();
  } catch (error) {
    showMessage(error instanceof Error ? error.message : "Комната не создана");
  }
}

async function joinRoomFlow(input?: string): Promise<void> {
  if (!isCloudUser()) {
    requireCloud();
    return;
  }
  const raw = input ?? (await promptText("Код комнаты", "A7B9K2 или jetedit://join/A7B9K2"));
  if (raw === null) return;
  const code = parseJoinText(raw);
  if (!code) {
    showMessage("Код не подходит: нужно 6 символов, например A7B9K2");
    return;
  }
  if (!myGithub) {
    pendingJoin = code;
    showNeedGithub();
    return;
  }
  try {
    showMessage(`Ищу комнату ${code}…`);
    const room = await findRoom(code);
    await joinRoom(room, currentUser().name);
    openRoomUi();
  } catch (error) {
    showMessage(error instanceof Error ? error.message : "Комната не открыта");
  }
}

async function leaveRoomFlow(): Promise<void> {
  await leaveRoom();
  collabBar.hidden = true;
  setPresenceStatus("В сети", null);
  syncCollabUi();
  showMessage("Вы вышли из комнаты");
}

onOnline((users) => {
  onlineUsers = users;
  renderOnline();
});

onRoomCode((text, member, fileName) => {
  const room = currentRoom();
  if (!room) return;
  if (!text) {
    const doc = activeDoc();
    if (doc) broadcastCode(doc.view.state.doc.toString(), doc.name);
    return;
  }
  const doc = ensureRoomDoc(fileName || room.activeFile);
  setDocText(doc, text);
  keepRoomText(text, doc.name);
  collabTypingEl.textContent = `${member.name} правит код`;
  window.clearTimeout(typingTimer);
  typingTimer = window.setTimeout(() => {
    collabTypingEl.textContent = "";
  }, 2500);
});

onRoomCursor((member) => {
  if (!member.place) return;
  collabTypingEl.textContent = `${member.name} · ${member.place}`;
  window.clearTimeout(typingTimer);
  typingTimer = window.setTimeout(() => {
    collabTypingEl.textContent = "";
  }, 2500);
});

onRoomTyping((member) => {
  collabTypingEl.textContent = `${member.name} печатает…`;
  window.clearTimeout(typingTimer);
  typingTimer = window.setTimeout(() => {
    collabTypingEl.textContent = "";
  }, 2500);
});

onRoomMembers((list) => {
  collabPeopleEl.replaceChildren();
  for (const member of list) {
    const chip = document.createElement("span");
    chip.style.background = colorFor(member.userId);
    chip.textContent = initials(member.name);
    chip.title = member.name;
    collabPeopleEl.append(chip);
  }
});

roomCreateBtn.addEventListener("click", () => void createRoomFlow());
roomJoinBtn.addEventListener("click", () => void joinRoomFlow());
document
  .querySelector<HTMLButtonElement>("#collab-leave")!
  .addEventListener("click", () => void leaveRoomFlow());
document.querySelector<HTMLButtonElement>("#collab-copy-code")!.addEventListener("click", () => {
  const room = currentRoom();
  if (room) void copyText(room.code, "Код комнаты скопирован");
});
document.querySelector<HTMLButtonElement>("#collab-copy-link")!.addEventListener("click", () => {
  const room = currentRoom();
  if (room) void copyText(joinLink(room.code), "Ссылка скопирована");
});

needGithubCancel.addEventListener("click", () => {
  needGithubEl.hidden = true;
  pendingJoin = null;
});

needGithubLink.addEventListener("click", () => {
  needGithubError.textContent = "Открываю GitHub…";
  void linkGithub()
    .then((text) => {
      needGithubError.textContent = text;
    })
    .catch((error: unknown) => {
      needGithubError.textContent =
        error instanceof Error ? error.message : "GitHub не подключён";
    });
});

// --- wiring ---------------------------------------------------------------

langSelect.addEventListener("change", () => {
  const doc = activeDoc();
  if (doc) applyLanguage(doc, langSelect.value);
});

for (const btn of railButtons) {
  btn.addEventListener("click", () => showPanel(btn.dataset.panel ?? "files"));
}

for (const btn of document.querySelectorAll<HTMLButtonElement>(
  "#welcome .welcome-item",
)) {
  btn.addEventListener("click", () => {
    hideBoot();
    const action = btn.dataset.action;
    if (action === "folder") void openFolderDialog();
    else if (action === "file") void openFileDialog();
    else if (action === "new") newFile();
    else if (action === "palette") commandPalette();
  });
}

accountEditBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  openAccountWindow();
});

accountCard.addEventListener("click", openAccountWindow);
accountCard.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openAccountWindow();
  }
});

document
  .querySelector<HTMLButtonElement>("#account-x")!
  .addEventListener("click", closeAccountWindow);
document
  .querySelector<HTMLButtonElement>("#settings-x")!
  .addEventListener("click", closeSettingsWindow);

accSignBtn.addEventListener("click", () => {
  if (isSignedIn() && currentUser().mode !== "guest") {
    signOut();
    void leaveRoomFlow();
    void stopPresence();
    closeAccountWindow();
    renderAccount();
    showMessage("Вы вышли из аккаунта.");
    return;
  }
  closeAccountWindow();
  setAuthTab("in");
  openAuth();
});

async function saveAccountName() {
  if (accRenameSave.disabled) return;
  accRenameSave.disabled = true;
  accRenameNote.textContent = "Сохраняю имя…";
  try {
    const user = await renameAccount(accRenameInput.value);
    renderAccount();
    accRenameNote.textContent = "Имя сохранено.";
    showMessage(`Имя изменено на «${user.name}».`);
  } catch (error: unknown) {
    accRenameNote.textContent =
      error instanceof Error ? error.message : "Не удалось сохранить имя.";
  } finally {
    accRenameSave.disabled = !isSignedIn() || currentUser().mode === "guest";
  }
}

accRenameSave.addEventListener("click", () => void saveAccountName());
accRenameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    void saveAccountName();
  }
});

accSignAllBtn.addEventListener("click", () => {
  accSignAllBtn.disabled = true;
  void signOutAllDevices()
    .then(() => {
      void leaveRoomFlow();
      void stopPresence();
      closeAccountWindow();
      renderAccount();
      showMessage("Вы вышли из аккаунта на всех устройствах.");
    })
    .catch((error: unknown) => {
      showMessage(
        error instanceof Error ? error.message : "Не удалось выйти на всех устройствах.",
      );
    })
    .finally(() => {
      accSignAllBtn.disabled = false;
    });
});

accGithubBtn.addEventListener("click", () => {
  if (!isCloudUser()) return;
  accGithubBtn.disabled = true;
  accGithubEl.textContent = "Открываю GitHub…";
  void linkGithub()
    .then((text) => {
      accGithubEl.textContent = text;
    })
    .catch((error: unknown) => {
      accGithubEl.textContent =
        error instanceof Error ? error.message : "GitHub не подключён";
    })
    .finally(() => {
      accGithubBtn.disabled = false;
    });
});

authForm.addEventListener("submit", (e) => {
  e.preventDefault();
  void submitAuth();
});

for (const btn of authTabEls) {
  btn.addEventListener("click", () =>
    setAuthTab(btn.dataset.authTab === "up" ? "up" : "in"),
  );
}

authGuestBtn.addEventListener("click", () => {
  continueAsGuest();
  finishAuth("Вы вошли как гость. Всё работает на этом компьютере.");
});

// --- cloud login (Google, GitHub) ------------------------------------------

const authOauthEl = document.querySelector<HTMLElement>("#auth-oauth")!;
if (!cloudReady) authOauthEl.hidden = true;

for (const btn of document.querySelectorAll<HTMLButtonElement>(
  "#auth-oauth .auth-oauth-btn",
)) {
  btn.addEventListener("click", () => {
    if (!requireCloudOrOpen()) return;
    const provider = btn.dataset.provider === "github" ? "github" : "google";
    btn.disabled = true;
    authErrorEl.textContent = "";
    void loginWith(provider)
      .then(() => {
        authErrorEl.textContent =
          "Завершите вход в браузере. Окно редактора вернётся само.";
      })
      .catch((error: unknown) => {
        authErrorEl.textContent =
          error instanceof Error ? error.message : "Не удалось открыть вход.";
      })
      .finally(() => {
        btn.disabled = false;
      });
  });
}

/** Open the auth window when the cloud is not set up yet. */
function requireCloudOrOpen(): boolean {
  if (serverReady) return true;
  authErrorEl.textContent =
    "Облако не подключено: нужны VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY в файле .env.";
  return false;
}

async function handleAuthCallback(url: string) {
  try {
    const user = await completeOAuth(url);
    if (user) {
      finishAuth(`Вы вошли как ${user.name}`);
      needGithubEl.hidden = true;
      if (pendingJoin) {
        const code = pendingJoin;
        pendingJoin = null;
        window.setTimeout(() => void joinRoomFlow(code), 900);
      }
    }
  } catch (error) {
    openAuth();
    authErrorEl.textContent =
      error instanceof Error ? error.message : "Не удалось завершить вход.";
  }
}

void onDeepLink((url) => {
  if (url.startsWith("jetedit://auth-callback")) {
    void handleAuthCallback(url);
    return;
  }
  const code = parseJoinText(url);
  if (code) void joinRoomFlow(code);
});

// Browser and Electron fallback: the provider returns to the page with ?code=...
if (window.location.search.includes("code=")) {
  void handleAuthCallback(window.location.href).then(() => {
    try {
      history.replaceState({}, "", window.location.pathname);
    } catch {
      /* the app protocol may not allow this */
    }
  });
}

document.addEventListener("click", (e) => {
  if (!openMenu || !(e.target instanceof Node)) return;
  if (!openMenu.contains(e.target)) closeMenus();
});

serverStart.addEventListener("click", startServer);
serverReload.addEventListener("click", startServer);
serverStop.addEventListener("click", stopServer);
document.querySelector<HTMLButtonElement>("#preview-reload")!.addEventListener("click", startServer);
document.querySelector<HTMLButtonElement>("#preview-close")!.addEventListener("click", stopServer);

setWrapEl.addEventListener("change", () => setWrapUi(setWrapEl.checked));
setIndentEl.addEventListener("change", () =>
  setIndentUi(Number(setIndentEl.value)),
);
setFontEl.addEventListener("change", () =>
  setFontUi(Number(setFontEl.value)),
);
setVimEl.addEventListener("change", () => setVimUi(setVimEl.checked));
document
  .querySelector<HTMLButtonElement>("#set-format")!
  .addEventListener("click", () => void formatDocument());
document
  .querySelector<HTMLButtonElement>("#set-commands")!
  .addEventListener("click", commandPalette);

window.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (mod && !e.shiftKey && (e.key === "`" || e.key === "~")) {
    e.preventDefault();
    toggleTerminal();
  } else if (mod && e.shiftKey && key === "p") {
    e.preventDefault();
    commandPalette();
  } else if (mod && !e.shiftKey && key === "p") {
    e.preventDefault();
    quickOpen();
  } else if (mod && e.shiftKey && key === "f") {
    e.preventDefault();
    void findInFiles();
  } else if (mod && key === "s") {
    e.preventDefault();
    const doc = activeDoc();
    if (doc) void saveDoc(doc, e.shiftKey);
  } else if (mod && e.shiftKey && key === "o") {
    e.preventDefault();
    void openFolderDialog();
  } else if (mod && key === "o") {
    e.preventDefault();
    void openFileDialog();
  } else if (mod && key === "n") {
    e.preventDefault();
    newFile();
  } else if (e.key === "Escape" && !accountWindowEl.hidden) {
    closeAccountWindow();
  } else if (e.key === "Escape" && !settingsWindowEl.hidden) {
    closeSettingsWindow();
  } else if (e.key === "Escape" && openMenu) {
    closeMenus();
  } else if (e.altKey && e.shiftKey && key === "f") {
    e.preventDefault();
    void formatDocument();
  } else if (mod && key === "g") {
    e.preventDefault();
    void goToLine();
  } else if (mod && key === "w") {
    e.preventDefault();
    const doc = activeDoc();
    if (doc) closeDoc(doc);
  } else if (mod && key === "tab") {
    e.preventDefault();
    nextTab();
  } else if (e.altKey && !mod && key === "w") {
    e.preventDefault();
    const doc = activeDoc();
    if (doc) closeDoc(doc);
  }
});

window.addEventListener("beforeunload", (e) => {
  if (docs.some((d) => d.dirty)) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// --- start ----------------------------------------------------------------

buildGarland();
buildMenus();
initTerminal();
renderAccount();
renderRecent();
renderPeopleBody();
syncWelcome();
renderOnline();
void startOnline();
bootEl.addEventListener("click", hideBoot);
window.setTimeout(hideBoot, 1600);
if (!isSignedIn()) openAuth();

updateStatus();
