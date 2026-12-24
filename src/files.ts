import { LANGS } from "./langs";

type FsWindow = Window & {
  showOpenFilePicker?: () => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
  }) => Promise<FileSystemFileHandle>;
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
};

const fsWindow = window as FsWindow;

export const supportsFolders = Boolean(fsWindow.showDirectoryPicker);
export const supportsFilePickers = Boolean(
  fsWindow.showOpenFilePicker && fsWindow.showSaveFilePicker,
);

export type Folder = { handle: FileSystemDirectoryHandle; name: string };

export type IndexedFile = { path: string; handle: FileSystemFileHandle };

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  ".next",
  ".cache",
  "coverage",
  "target",
  "vendor",
  ".venv",
  "venv",
  "__pycache__",
  ".idea",
  ".vscode",
]);

const TEXT_NAMES = new Set([
  "license",
  "licence",
  "readme",
  "makefile",
  "dockerfile",
  "procfile",
  "gemfile",
  "rakefile",
  "justfile",
  ".gitignore",
  ".gitattributes",
  ".editorconfig",
  ".env",
  ".npmrc",
  ".prettierrc",
  ".eslintrc",
]);

const TEXT_EXTS = new Set([
  ...LANGS.flatMap((l) => [l.ext, ...(l.aliases ?? [])]),
  "txt",
  "log",
  "env",
  "lock",
  "toml",
  "ini",
  "cfg",
  "conf",
  "sh",
  "bat",
  "ps1",
  "css",
  "svg",
  "csv",
]);

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function isTextPath(path: string): boolean {
  const name = baseName(path).toLowerCase();
  if (TEXT_NAMES.has(name)) return true;
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  return TEXT_EXTS.has(name.slice(dot + 1));
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export async function pickFolder(): Promise<Folder | null> {
  if (!fsWindow.showDirectoryPicker) return null;
  try {
    const handle = await fsWindow.showDirectoryPicker();
    return { handle, name: handle.name };
  } catch (error) {
    if (!isAbort(error)) console.error(error);
    return null;
  }
}

export async function pickFile(): Promise<{
  handle: FileSystemFileHandle;
  name: string;
  text: string;
} | null> {
  if (!fsWindow.showOpenFilePicker) return null;
  try {
    const [handle] = await fsWindow.showOpenFilePicker();
    const file = await handle.getFile();
    return { handle, name: file.name, text: await file.text() };
  } catch (error) {
    if (!isAbort(error)) console.error(error);
    return null;
  }
}

export async function pickSaveTarget(
  suggestedName: string,
): Promise<FileSystemFileHandle | null> {
  if (!fsWindow.showSaveFilePicker) return null;
  try {
    return await fsWindow.showSaveFilePicker({ suggestedName });
  } catch (error) {
    if (!isAbort(error)) console.error(error);
    return null;
  }
}

export async function writeHandle(
  handle: FileSystemFileHandle,
  text: string,
): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

export async function readHandle(
  handle: FileSystemFileHandle,
  maxBytes = 4 * 1024 * 1024,
): Promise<string> {
  const file = await handle.getFile();
  if (file.size > maxBytes) {
    throw new Error(`Файл слишком большой: ${Math.round(file.size / 1024)} КБ`);
  }
  return file.text();
}

type DirIterator = {
  values(): AsyncIterableIterator<FileSystemHandle>;
};

export async function listChildren(
  dir: FileSystemDirectoryHandle,
): Promise<{ name: string; handle: FileSystemHandle }[]> {
  const out: { name: string; handle: FileSystemHandle }[] = [];
  const iterator = (dir as unknown as DirIterator).values();
  for await (const handle of iterator) {
    out.push({ name: handle.name, handle });
  }
  out.sort((a, b) => {
    const aDir = a.handle.kind === "directory";
    const bDir = b.handle.kind === "directory";
    if (aDir !== bDir) return aDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return out;
}

/** Walk the folder and collect text files. Bounded to keep startup fast. */
export async function indexFolder(
  root: FileSystemDirectoryHandle,
  limit = 5000,
): Promise<IndexedFile[]> {
  const files: IndexedFile[] = [];

  async function walk(dir: FileSystemDirectoryHandle, prefix: string) {
    if (files.length >= limit) return;
    const children = await listChildren(dir);
    for (const child of children) {
      if (files.length >= limit) return;
      if (child.handle.kind === "directory") {
        if (SKIP_DIRS.has(child.name)) continue;
        await walk(child.handle as FileSystemDirectoryHandle, `${prefix}${child.name}/`);
      } else if (isTextPath(child.name)) {
        files.push({
          path: `${prefix}${child.name}`,
          handle: child.handle as FileSystemFileHandle,
        });
      }
    }
  }

  await walk(root, "");
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}
