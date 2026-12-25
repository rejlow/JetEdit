/** Accounts: guest, a local profile with a password, or an online account. */

import {
  finishOAuth,
  serverOAuth,
  serverReady,
  serverRename,
  serverSignIn,
  serverSignOut,
  serverSignOutAll,
  serverSignUp,
  type Provider,
} from "./server";

export type Mode = "guest" | "local" | "online";

export type User = {
  id: string;
  name: string;
  email: string;
  mode: Mode;
  /** How the account was made: email, Google or GitHub. */
  provider?: Provider;
  avatar?: string;
};

export type ProfileInfo = {
  id: string;
  name: string;
  email: string;
  created: number;
};

type Profile = ProfileInfo & { salt: string; hash: string };

type StoredSession = User & { token?: string };

const PROFILES_KEY = "jetedit.profiles";
const SESSION_KEY = "jetedit.session";
const GUEST: User = { id: "guest", name: "Гость", email: "", mode: "guest" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The password never goes to disk as text: only a slow PBKDF2 hash and a salt.
async function derive(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: 120_000, hash: "SHA-256" },
    key,
    256,
  );
  return [...new Uint8Array(bits)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readProfiles(): Profile[] {
  const list = read<Profile[]>(PROFILES_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is Profile =>
      Boolean(p) &&
      typeof p.id === "string" &&
      typeof p.email === "string" &&
      typeof p.salt === "string" &&
      typeof p.hash === "string",
  );
}

function startSession(user: User, token?: string): User {
  const session: StoredSession = token ? { ...user, token } : { ...user };
  write(SESSION_KEY, session);
  return user;
}

// --- session --------------------------------------------------------------

export function isSignedIn(): boolean {
  const session = read<Partial<User> | null>(SESSION_KEY, null);
  return Boolean(session && typeof session.id === "string");
}

export function currentUser(): User {
  const session = read<Partial<StoredSession> | null>(SESSION_KEY, null);
  if (!session || typeof session.id !== "string") return GUEST;
  const mode: Mode =
    session.mode === "local" || session.mode === "online" ? session.mode : "guest";
  return {
    id: session.id,
    name: session.name?.trim() || "Гость",
    email: session.email ?? "",
    mode,
    provider: session.provider,
    avatar: session.avatar,
  };
}

/** True when the current account lives in the cloud (needed for people and teams). */
export function isCloudUser(): boolean {
  return currentUser().mode === "online";
}

export function accountName(): string {
  return currentUser().name;
}

/** Key part for the project list and folder handles: one set per account. */
export function profileScope(): string {
  return currentUser().id;
}

export function signOut() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* nothing to clear */
  }
  void serverSignOut();
}

/** Close the account on this computer and on every other device. */
export async function signOutAllDevices(): Promise<void> {
  if (currentUser().mode === "online") await serverSignOutAll();
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** Change the account name. Guest accounts have no name to save. */
export async function renameAccount(name: string): Promise<User> {
  const clean = name.trim();
  if (clean.length < 2) throw new Error("Введите имя: не меньше 2 символов.");
  if (clean.length > 40) throw new Error("Имя слишком длинное: не больше 40 символов.");
  const user = currentUser();
  if (!isSignedIn() || user.mode === "guest") {
    throw new Error("Сначала войдите в аккаунт.");
  }

  if (user.mode === "online") {
    await serverRename(clean);
  } else {
    const list = readProfiles();
    const idx = list.findIndex((p) => p.id === user.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx]!, name: clean };
      write(PROFILES_KEY, list);
    }
  }

  const session = read<StoredSession | null>(SESSION_KEY, null);
  startSession({ ...user, name: clean }, session?.token);
  return currentUser();
}

export function continueAsGuest(): User {
  return startSession(GUEST);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Text for the login window: where the account will be kept. */
export function networkNote(): string {
  if (serverReady && navigator.onLine) {
    return "Облако подключено. Аккаунт сохранится на сервере.";
  }
  if (serverReady) return "Нет интернета. Вход через облако сейчас недоступен.";
  return "Облако не подключено. Аккаунт и пароль останутся на этом компьютере.";
}

export function profiles(): ProfileInfo[] {
  return readProfiles().map(({ id, name, email, created }) => ({
    id,
    name,
    email,
    created,
  }));
}

// --- sign up / sign in ----------------------------------------------------

function useServer(): boolean {
  return serverReady && navigator.onLine;
}

function checkEmail(email: string) {
  if (!EMAIL_RE.test(email)) throw new Error("Введите почту, например you@example.com.");
}

function checkPassword(password: string) {
  if (password.length < 6) throw new Error("Пароль должен быть не короче 6 символов.");
}

export async function signUp(
  name: string,
  email: string,
  password: string,
): Promise<User> {
  const cleanName = name.trim();
  const cleanEmail = normalizeEmail(email);
  if (cleanName.length < 2) throw new Error("Введите имя.");
  checkEmail(cleanEmail);
  checkPassword(password);

  if (useServer()) {
    const res = await serverSignUp(cleanName, cleanEmail, password);
    return startSession(
      {
        id: res.id,
        name: res.name || cleanName,
        email: cleanEmail,
        mode: "online",
        provider: res.provider,
        avatar: res.avatar,
      },
      res.token,
    );
  }

  const list = readProfiles();
  if (list.some((p) => p.email === cleanEmail)) {
    throw new Error("Профиль с такой почтой уже есть. Войдите.");
  }
  const salt = randomHex(16);
  const profile: Profile = {
    id: `p_${randomHex(6)}`,
    name: cleanName,
    email: cleanEmail,
    salt,
    hash: await derive(password, salt),
    created: Date.now(),
  };
  write(PROFILES_KEY, [...list, profile]);
  return startSession({
    id: profile.id,
    name: profile.name,
    email: profile.email,
    mode: "local",
  });
}

async function signInLocal(email: string, password: string): Promise<User> {
  const profile = readProfiles().find((p) => p.email === email);
  if (!profile) throw new Error("Профиль не найден. Зарегистрируйтесь.");
  if ((await derive(password, profile.salt)) !== profile.hash) {
    throw new Error("Неверный пароль.");
  }
  return startSession({
    id: profile.id,
    name: profile.name,
    email: profile.email,
    mode: "local",
  });
}

export async function signIn(email: string, password: string): Promise<User> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) throw new Error("Введите почту.");
  if (!password) throw new Error("Введите пароль.");

  if (useServer()) {
    try {
      const res = await serverSignIn(cleanEmail, password);
      return startSession(
        {
          id: res.id,
          name: res.name,
          email: cleanEmail,
          mode: "online",
          provider: res.provider,
          avatar: res.avatar,
        },
        res.token,
      );
    } catch (error) {
      // A profile made on this computer still works when the server says no.
      const local = await signInLocal(cleanEmail, password).catch(() => null);
      if (local) return local;
      throw error;
    }
  }

  try {
    return await signInLocal(cleanEmail, password);
  } catch (error) {
    if (serverReady && !navigator.onLine) {
      throw new Error("Нет интернета. Вход через сервер сейчас недоступен.");
    }
    throw error;
  }
}

// --- OAuth (Google, GitHub) ------------------------------------------------

/** Open the provider page in the system browser. The answer comes by deep link. */
export async function loginWith(provider: "google" | "github"): Promise<void> {
  if (!serverReady) throw new Error("Облако не подключено.");
  await serverOAuth(provider);
}

/** Finish an OAuth login from the callback link (deep link or page URL). */
export async function completeOAuth(url: string): Promise<User | null> {
  const res = await finishOAuth(url);
  if (!res) return null;
  return startSession(
    {
      id: res.id,
      name: res.name,
      email: res.email,
      mode: "online",
      provider: res.provider,
      avatar: res.avatar,
    },
    res.token,
  );
}
