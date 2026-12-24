/** Built-in terminal: xterm.js in the bottom panel, ConPTY through Rust (Tauri only). */

import { isTauri } from "./platform";

type Term = import("@xterm/xterm").Terminal;

const TERM_HEIGHT_KEY = "jetedit.terminalHeight";
const DEFAULT_HEIGHT = 220;

let opened = false;
let ready = false;
let term: Term | null = null;
let fit: { fit: () => void } | null = null;
let resizeTimer = 0;

function $(id: string): HTMLElement {
  return document.querySelector<HTMLElement>(id)!;
}

/** Hide the terminal button in builds without a backend (Electron, plain browser). */
export function initTerminal(): void {
  const btn = $("#terminal-btn") as HTMLButtonElement;
  const panel = $("#terminal");
  const host = $("#terminal-body");

  if (!isTauri()) {
    btn.hidden = true;
    panel.hidden = true;
    return;
  }

  btn.hidden = false;
  const saved = Number(localStorage.getItem(TERM_HEIGHT_KEY));
  const height = Number.isFinite(saved) && saved >= 80 ? saved : DEFAULT_HEIGHT;
  panel.style.height = `${height}px`;

  btn.addEventListener("click", () => {
    toggleTerminal();
    // The button keeps the focus: give it to the terminal, so typing works at once.
    btn.blur();
    window.setTimeout(() => term?.focus(), 60);
  });
  $("#terminal-close").addEventListener("click", () => closeTerminal());

  // Drag the top edge of the panel to change its height.
  const grip = $("#terminal-resize");
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = panel.getBoundingClientRect().height;
    const onMove = (ev: PointerEvent) => {
      const h = Math.min(window.innerHeight - 150, Math.max(80, startH + startY - ev.clientY));
      panel.style.height = `${h}px`;
      scheduleFit();
    };
    const onUp = () => {
      grip.removeEventListener("pointermove", onMove);
      grip.removeEventListener("pointerup", onUp);
      try {
        localStorage.setItem(TERM_HEIGHT_KEY, String(Math.round(panel.getBoundingClientRect().height)));
      } catch {
        /* not critical */
      }
    };
    grip.addEventListener("pointermove", onMove);
    grip.addEventListener("pointerup", onUp);
  });

  window.addEventListener("resize", scheduleFit);
  if (host) scheduleFit();
}

function scheduleFit() {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => void fitTerminal(), 60);
}

async function fitTerminal() {
  if (!opened || !term || !fit) return;
  fit.fit();
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("pty_resize", { rows: term.rows, cols: term.cols });
  } catch {
    /* terminal not started yet */
  }
}

async function loadTerminal(): Promise<void> {
  const [{ Terminal }, { FitAddon }, css] = await Promise.all([
    import("@xterm/xterm"),
    import("@xterm/addon-fit"),
    import("@xterm/xterm/css/xterm.css").catch(() => null),
  ]);
  void css;
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");

  const t = new Terminal({
    fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
    fontSize: 13,
    lineHeight: 1.2,
    cursorBlink: true,
    scrollback: 3000,
    theme: {
      background: "#18181b",
      foreground: "#d7d9db",
      cursor: "#d7d9db",
      selectionBackground: "#3a4250",
      black: "#1c1c1e",
      brightBlack: "#6b7075",
    },
  });
  const f = new FitAddon();
  t.loadAddon(f);
  t.open($("#terminal-body"));
  term = t;
  fit = f;
  f.fit();

  await listen<string>("pty:data", (event) => {
    const bin = atob(event.payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    t.write(bytes);
  });
  await listen("pty:exit", () => {
    t.writeln("\\r\\n[процесс завершён]");
  });
  t.onData((data) => {
    void invoke("pty_write", { data }).catch(() => undefined);
  });

  await invoke("pty_spawn", { cols: t.cols, rows: t.rows });
  ready = true;
}

export function isTerminalOpen(): boolean {
  return opened;
}

export async function openTerminal(): Promise<void> {
  if (!isTauri() || opened) return;
  opened = true;
  const panel = $("#terminal");
  panel.hidden = false;
  $("#terminal-btn").classList.add("active");
  try {
    if (!ready) await loadTerminal();
    requestAnimationFrame(() => {
      void fitTerminal();
      term?.focus();
    });
  } catch (error) {
    opened = false;
    panel.hidden = true;
    $("#terminal-btn").classList.remove("active");
    const detail = error instanceof Error ? error.message : String(error);
    $("#msg").textContent = `Терминал не запустился: ${detail}`;
    console.error("Терминал не запустился", error);
  }
}

export function closeTerminal(): void {
  if (!opened) return;
  opened = false;
  $("#terminal").hidden = true;
  $("#terminal-btn").classList.remove("active");
}

export function toggleTerminal(): void {
  if (opened) closeTerminal();
  else void openTerminal();
}
