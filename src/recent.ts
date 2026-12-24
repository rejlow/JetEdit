/** The list of opened projects, kept between runs. One list per account. */

import { profileScope } from "./auth";

const RECENT_KEY = "jetedit.recent";
const RECENT_LIMIT = 12;

const DB_NAME = "jetedit";
const DB_STORE = "folders";

export type RecentProject = { name: string; opened: number };
export type ProjectGroup = { title: string; items: RecentProject[] };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be full or blocked: the app still works */
  }
}

// --- projects -------------------------------------------------------------

function recentKey(): string {
  return `${RECENT_KEY}.${profileScope()}`;
}

export function recentProjects(): RecentProject[] {
  // The list without a suffix came from before accounts: it belongs to the guest.
  const list = read<RecentProject[]>(recentKey(), read<RecentProject[]>(RECENT_KEY, []));
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (p): p is RecentProject =>
        Boolean(p) && typeof p.name === "string" && Number.isFinite(p.opened),
    )
    .sort((a, b) => b.opened - a.opened)
    .slice(0, RECENT_LIMIT);
}

export function rememberProject(name: string, opened = Date.now()) {
  const rest = recentProjects().filter((p) => p.name !== name);
  write(recentKey(), [{ name, opened }, ...rest].slice(0, RECENT_LIMIT));
}

function startOfDay(ts: number): number {
  const date = new Date(ts);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

const DAY = 86_400_000;

export function groupProjects(
  items: RecentProject[],
  now = Date.now(),
): ProjectGroup[] {
  const today = startOfDay(now);
  const yesterday = today - DAY;
  const week = today - 6 * DAY;
  const month = today - 29 * DAY;

  const order = [
    "Сегодня",
    "Вчера",
    "На этой неделе",
    "В этом месяце",
    "Ранее",
  ] as const;
  const buckets = new Map<string, RecentProject[]>(order.map((t) => [t, []]));

  for (const item of items) {
    const key =
      item.opened >= today
        ? "Сегодня"
        : item.opened >= yesterday
          ? "Вчера"
          : item.opened >= week
            ? "На этой неделе"
            : item.opened >= month
              ? "В этом месяце"
              : "Ранее";
    buckets.get(key)!.push(item);
  }

  return order
    .map((title) => ({ title, items: buckets.get(title)! }))
    .filter((group) => group.items.length > 0);
}

export function projectTimeLabel(opened: number, now = Date.now()): string {
  const today = startOfDay(now);
  if (opened >= today) {
    return new Date(opened).toLocaleTimeString("ru-RU", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  if (opened >= today - DAY) return "вчера";
  const sameYear = new Date(opened).getFullYear() === new Date(now).getFullYear();
  return new Date(opened).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

// --- folder handles -------------------------------------------------------
// Handles cannot go into localStorage. IndexedDB can store them, so a
// project in the list can open again without picking the folder by hand.

function handleKey(name: string): string {
  return `${profileScope()}:${name}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) {
        req.result.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFolderHandle(
  name: string,
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(handle, handleKey(name));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (error) {
    console.warn("Не удалось запомнить папку", error);
  }
}

export async function loadFolderHandle(
  name: string,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>(
      (resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const req = tx.objectStore(DB_STORE).get(handleKey(name));
        req.onsuccess = () =>
          resolve((req.result as FileSystemDirectoryHandle) ?? null);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return handle;
  } catch (error) {
    console.warn("Не удалось прочитать папку", error);
    return null;
  }
}
