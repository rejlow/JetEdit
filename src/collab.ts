/**
 * Collaboration: who is online, rooms, shared code and cursors.
 *
 * Presence runs on one global channel. A room runs on its own channel.
 * The room also keeps a copy of the code in the `rooms` table.
 */

import type { RealtimeChannel } from "@supabase/supabase-js";
import { openExternal } from "./platform";
import { sb } from "./server";

/** Global channel with everyone who is signed in. */
const PRESENCE_TOPIC = "jetedit-global-presence";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-Z0-9]{6}$/;

export type OnlineUser = {
  userId: string;
  name: string;
  avatar: string;
  hasGithub: boolean;
  status: string;
  roomCode: string | null;
};

export type RoomMember = {
  userId: string;
  name: string;
  color: string;
  place: string;
};

export type Room = {
  code: string;
  name: string;
  ownerId: string;
  activeFile: string;
  content: string;
};

/** Short, stable colour from a user id. */
export function colorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 360;
  return `hsl(${hash} 70% 62%)`;
}

export function isRoomCode(text: string): boolean {
  return CODE_RE.test(text.trim().toUpperCase());
}

/** Accept `A7B9K2`, `jetedit://join/A7B9K2` or a full link. */
export function parseJoinText(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;
  const link = raw.match(/jetedit:\/\/join\/([A-Za-z0-9]{6})/);
  if (link) return link[1].toUpperCase();
  const bare = raw.replace(/^.*\/join\//, "");
  const code = bare.split(/[?#\s]/)[0]?.toUpperCase() ?? "";
  return CODE_RE.test(code) ? code : null;
}

export function joinLink(code: string): string {
  return `jetedit://join/${code}`;
}

export function makeCode(): string {
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

// --- GitHub rights ---------------------------------------------------------

/** True when the signed-in account is linked to GitHub. */
export async function hasGithubAccount(): Promise<boolean> {
  try {
    const { data, error } = await sb().auth.getUser();
    if (error) return false;
    const identities = data.user?.identities ?? [];
    if (identities.some((item) => item.provider === "github")) return true;
    return data.user?.app_metadata?.provider === "github";
  } catch {
    return false;
  }
}

/**
 * Ask the browser to add GitHub to the current account.
 * Manual linking is off in some projects, so a normal GitHub sign-in is the fallback.
 */
export async function linkGithub(): Promise<string> {
  const redirectTo = "jetedit://auth-callback";

  const link = await sb().auth.linkIdentity({
    provider: "github",
    options: { redirectTo, skipBrowserRedirect: true },
  });

  if (!link.error && link.data?.url) {
    await openExternal(link.data.url);
    return "Открываю GitHub в браузере…";
  }

  const signIn = await sb().auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (signIn.error) {
    throw new Error(
      "Привязка GitHub недоступна. Включите Manual Linking в Supabase или войдите через GitHub.",
    );
  }
  if (!signIn.data?.url) throw new Error("Не удалось получить ссылку GitHub.");
  await openExternal(signIn.data.url);
  return "Открываю GitHub в браузере…";
}

// --- presence --------------------------------------------------------------

let presenceChannel: RealtimeChannel | null = null;
let online: OnlineUser[] = [];
let onlineListener: ((users: OnlineUser[]) => void) | null = null;
let myTrack: OnlineUser | null = null;

function readTrack(raw: unknown): OnlineUser | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const userId = String(data.user_id ?? "");
  if (!userId) return null;
  return {
    userId,
    name: String(data.username ?? "Пользователь"),
    avatar: String(data.avatar_url ?? ""),
    hasGithub: data.has_github === true,
    status: String(data.status ?? "В сети"),
    roomCode: data.room_code ? String(data.room_code) : null,
  };
}

function publishOnline() {
  onlineListener?.([...online]);
}

/** Join the global channel. Call after sign-in. */
export async function startPresence(user: {
  id: string;
  name: string;
  avatar: string;
  hasGithub: boolean;
}): Promise<void> {
  await stopPresence();
  myTrack = {
    userId: user.id,
    name: user.name,
    avatar: user.avatar,
    hasGithub: user.hasGithub,
    status: "В сети",
    roomCode: null,
  };

  const channel = sb().channel(PRESENCE_TOPIC, {
    config: { presence: { key: user.id } },
  });

  channel.on("presence", { event: "sync" }, () => {
    const state = channel.presenceState();
    const seen = new Map<string, OnlineUser>();
    for (const key of Object.keys(state)) {
      for (const item of state[key]) {
        const track = readTrack(item);
        if (track) seen.set(track.userId, track);
      }
    }
    online = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    publishOnline();
  });

  channel.subscribe((status) => {
    if (status === "SUBSCRIBED" && myTrack) void channel.track(trackPayload(myTrack));
  });

  presenceChannel = channel;
}

function trackPayload(user: OnlineUser): Record<string, unknown> {
  return {
    user_id: user.userId,
    username: user.name,
    avatar_url: user.avatar,
    has_github: user.hasGithub,
    status: user.status,
    room_code: user.roomCode,
  };
}

/** Update my status: «В сети» or «Кодит в комнате #CODE». */
export function setPresenceStatus(status: string, roomCode: string | null): void {
  if (!myTrack || !presenceChannel) return;
  myTrack = { ...myTrack, status, roomCode };
  void presenceChannel.track(trackPayload(myTrack));
}

export async function stopPresence(): Promise<void> {
  if (presenceChannel) {
    await presenceChannel.untrack().catch(() => undefined);
    await sb().removeChannel(presenceChannel).catch(() => undefined);
    presenceChannel = null;
  }
  online = [];
  myTrack = null;
  publishOnline();
}

export function onOnline(listener: (users: OnlineUser[]) => void): void {
  onlineListener = listener;
  listener([...online]);
}

// --- rooms -----------------------------------------------------------------

let room: Room | null = null;
let roomChannel: RealtimeChannel | null = null;
let members: RoomMember[] = [];
let codeListener:
  | ((text: string, member: RoomMember, fileName: string) => void)
  | null = null;
let cursorListener: ((member: RoomMember) => void) | null = null;
let membersListener: ((list: RoomMember[]) => void) | null = null;
let typingListener: ((member: RoomMember) => void) | null = null;
let saveTimer = 0;
let lastSaved = "";

export function currentRoom(): Room | null {
  return room ? { ...room } : null;
}

export function onRoomCode(
  listener: (text: string, member: RoomMember, fileName: string) => void,
): void {
  codeListener = listener;
}

export function onRoomCursor(listener: (member: RoomMember) => void): void {
  cursorListener = listener;
}

export function onRoomMembers(listener: (list: RoomMember[]) => void): void {
  membersListener = listener;
  listener([...members]);
}

export function onRoomTyping(listener: (member: RoomMember) => void): void {
  typingListener = listener;
}

type Payload = Record<string, unknown>;

function memberFrom(data: Payload): RoomMember {
  const userId = String(data.sender_id ?? "");
  return {
    userId,
    name: String(data.sender_name ?? "Участник"),
    color: userId ? colorFor(userId) : "hsl(0 0% 60%)",
    place: String(data.place ?? ""),
  };
}

function publishMembers() {
  membersListener?.([...members]);
}

/** Create a room and open it. The caller must already have GitHub. */
export async function createRoom(name: string, userName: string): Promise<Room> {
  const client = sb();
  const title = name.trim() || "Комната";
  const { data: me } = await client.auth.getUser();
  const ownerId = me.user?.id;
  if (!ownerId) throw new Error("Сначала войдите в аккаунт.");

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = makeCode();
    const { data, error } = await client
      .from("rooms")
      .insert({
        code,
        name: title,
        owner_id: ownerId,
        active_file_name: "main.js",
        content: "",
      })
      .select("code, name, owner_id, active_file_name, content")
      .single();
    if (!error && data) {
      const created: Room = {
        code: String(data.code),
        name: String(data.name),
        ownerId: String(data.owner_id),
        activeFile: String(data.active_file_name ?? "main.js"),
        content: String(data.content ?? ""),
      };
      await joinRoom(created, userName);
      return created;
    }
    if (error && !/duplicate key|unique/i.test(error.message)) {
      throw new Error(`Комната не создана: ${error.message}`);
    }
  }
  throw new Error("Не удалось подобрать свободный код. Попробуйте ещё раз.");
}

/** Find a room by its 6-symbol code. */
export async function findRoom(code: string): Promise<Room> {
  const { data, error } = await sb()
    .from("rooms")
    .select("code, name, owner_id, active_file_name, content")
    .eq("code", code.toUpperCase())
    .maybeSingle();

  if (error) throw new Error(`Комната не найдена: ${error.message}`);
  if (!data) throw new Error(`Комнаты с кодом ${code.toUpperCase()} нет.`);
  return {
    code: String(data.code),
    name: String(data.name),
    ownerId: String(data.owner_id),
    activeFile: String(data.active_file_name ?? "main.js"),
    content: String(data.content ?? ""),
  };
}

/** Open a room: subscribe to its channel and show who is inside. */
export async function joinRoom(next: Room, userName: string): Promise<void> {
  await leaveRoom();
  room = next;
  members = [];
  lastSaved = next.content;

  const channel = sb().channel(`room:${next.code}`, {
    config: {
      broadcast: { self: false },
      presence: { key: next.code + ":" + userName },
    },
  });

  channel.on("broadcast", { event: "code_change" }, (msg) => {
    const payload = (msg as { payload?: Payload }).payload ?? {};
    const text = String(payload.text ?? "");
    codeListener?.(text, memberFrom(payload), String(payload.file ?? next.activeFile));
  });

  channel.on("broadcast", { event: "cursor_move" }, (msg) => {
    const payload = (msg as { payload?: Payload }).payload ?? {};
    cursorListener?.(memberFrom(payload));
  });

  channel.on("broadcast", { event: "typing" }, (msg) => {
    const payload = (msg as { payload?: Payload }).payload ?? {};
    typingListener?.(memberFrom(payload));
  });

  channel.on("broadcast", { event: "sync_request" }, (msg) => {
    const payload = (msg as { payload?: Payload }).payload ?? {};
    const senderId = String(payload.sender_id ?? "");
    const me = sb().auth.getUser();
    void me.then(({ data }) => {
      if (data.user?.id === senderId) return;
      codeListener?.("", memberFrom(payload), "");
    });
  });

  channel.on("presence", { event: "sync" }, () => {
    const state = channel.presenceState();
    const seen = new Map<string, RoomMember>();
    for (const key of Object.keys(state)) {
      for (const item of state[key]) {
        const data = item as unknown as Payload;
        const member = memberFrom(data);
        if (member.userId) seen.set(member.userId, member);
      }
    }
    members = [...seen.values()];
    publishMembers();
  });

  await new Promise<void>((resolve) => {
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
    });
    window.setTimeout(resolve, 4000);
  });

  const { data } = await sb().auth.getUser();
  const me = data.user;
  const member: RoomMember = {
    userId: me?.id ?? "me",
    name: userName,
    color: colorFor(me?.id ?? userName),
    place: "",
  };
  await channel
    .track({
      sender_id: member.userId,
      sender_name: member.name,
      place: "",
    })
    .catch(() => undefined);

  roomChannel = channel;
  publishMembers();

  saveTimer = window.setInterval(() => void saveRoom(), 5000);
  await channel.send({
    type: "broadcast",
    event: "sync_request",
    payload: { sender_id: member.userId },
  });
}

/** Write the editor text to the room channel. */
export function broadcastCode(text: string, fileName: string): void {
  if (!roomChannel || !room) return;
  void sb().auth.getUser().then(({ data }) => {
    const me = data.user;
    void roomChannel?.send({
      type: "broadcast",
      event: "code_change",
      payload: {
        sender_id: me?.id ?? "me",
        sender_name: me?.user_metadata?.name ?? me?.email ?? "Участник",
        text,
        file: fileName,
      },
    });
  });
}

export function broadcastCursor(place: string): void {
  if (!roomChannel) return;
  void sb().auth.getUser().then(({ data }) => {
    const me = data.user;
    void roomChannel?.send({
      type: "broadcast",
      event: "cursor_move",
      payload: { sender_id: me?.id ?? "me", sender_name: me?.email ?? "Участник", place },
    });
  });
}

/** Short «я печатаю» signal for the room. */
export function broadcastTyping(name: string): void {
  if (!roomChannel) return;
  void sb().auth.getUser().then(({ data }) => {
    void roomChannel?.send({
      type: "broadcast",
      event: "typing",
      payload: { sender_id: data.user?.id ?? "me", sender_name: name },
    });
  });
}

/** Keep the room row in step with the editor. Runs every 5 seconds. */
async function saveRoom(): Promise<void> {
  if (!room) return;
  const text = room.content;
  if (text === lastSaved) return;
  lastSaved = text;
  const { error } = await sb()
    .from("rooms")
    .update({ content: text, updated_at: new Date().toISOString() })
    .eq("code", room.code);
  if (error) console.warn("Комната не сохранена:", error.message);
}

/** Remember the newest text so the autosave can pick it up. */
export function keepRoomText(text: string, fileName: string): void {
  if (!room) return;
  room = { ...room, content: text, activeFile: fileName || room.activeFile };
}

export async function leaveRoom(): Promise<void> {
  if (saveTimer) {
    window.clearInterval(saveTimer);
    saveTimer = 0;
  }
  if (room) await saveRoom();
  if (roomChannel) {
    await roomChannel.untrack().catch(() => undefined);
    await sb().removeChannel(roomChannel).catch(() => undefined);
    roomChannel = null;
  }
  room = null;
  members = [];
  publishMembers();
}
