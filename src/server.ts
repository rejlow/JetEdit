/** Online accounts through Supabase. Keys live in .env (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY). */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { openExternal, usesDeepLink } from "./platform";

const SUPA_URL = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const SUPA_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim();

/** True when the app has Supabase keys. Without keys only local profiles work. */
export const serverReady = SUPA_URL.length > 0 && SUPA_KEY.length > 0;
export const cloudReady = serverReady;

export type Provider = "email" | "google" | "github";

export type CloudUser = {
  id: string;
  name: string;
  email: string;
  avatar: string;
  provider: Provider;
  token: string;
};

export type Person = {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  provider: Provider;
};

export type Team = {
  id: string;
  name: string;
  owner_id: string;
};

export type TeamInvite = {
  team_id: string;
  team: string;
  from: string;
};

export type TeamMember = {
  user_id: string;
  name: string;
  email: string;
  role: string;
  status: string;
};

let client: SupabaseClient | null = null;

export function sb(): SupabaseClient {
  if (!client) {
    client = createClient(SUPA_URL, SUPA_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        flowType: "pkce",
      },
    });
  }
  return client;
}

function ruError(message: string): Error {
  const text = message.toLowerCase();
  if (text.includes("invalid login credentials")) return new Error("Неверная почта или пароль.");
  if (text.includes("email not confirmed")) return new Error("Почта не подтверждена. Проверьте письмо.");
  if (text.includes("already registered")) return new Error("Профиль с такой почтой уже есть. Войдите.");
  if (text.includes("failed to fetch") || text.includes("network")) return new Error("Нет связи с сервером. Проверьте интернет.");
  if (text.includes("password should be")) return new Error("Пароль слишком короткий: нужно не меньше 6 символов.");
  if (text.includes("invalid email")) return new Error("Введите почту, например you@example.com.");
  if (text.includes("rate limit") || text.includes("too many")) return new Error("Слишком много попыток. Подождите минуту.");
  return new Error(message || "Не удалось выполнить запрос.");
}

function providerOf(value: unknown): Provider {
  return value === "google" || value === "github" ? value : "email";
}

/** Save the profile row: id, name, email, avatar and login method. */
export async function saveProfile(user: CloudUser): Promise<void> {
  if (!serverReady) return;
  const { error } = await sb()
    .from("profiles")
    .upsert(
      {
        id: user.id,
        name: user.name,
        email: user.email,
        avatar_url: user.avatar,
        provider: user.provider,
      },
      { onConflict: "id" },
    );
  if (error) console.warn("Профиль не сохранён:", error.message);
}

function toCloudUser(meta: Record<string, unknown>, email: string, id: string, token: string): CloudUser {
  const userMeta = (meta.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (meta.app_metadata ?? {}) as Record<string, unknown>;
  const name =
    String(userMeta.full_name ?? userMeta.name ?? "").trim() || email.split("@")[0] || "Пользователь";
  return {
    id,
    name,
    email,
    avatar: String(userMeta.avatar_url ?? userMeta.picture ?? ""),
    provider: providerOf(appMeta.provider),
    token,
  };
}

export async function serverSignUp(
  name: string,
  email: string,
  password: string,
): Promise<CloudUser> {
  if (!serverReady) throw new Error("Облако не подключено.");
  const { data, error } = await sb().auth.signUp({
    email,
    password,
    options: { data: { name } },
  });
  if (error) throw ruError(error.message);
  if (!data.session || !data.user) {
    throw new Error("Аккаунт создан. Проверьте почту, подтвердите адрес и войдите.");
  }
  const user: CloudUser = {
    id: data.user.id,
    name,
    email,
    avatar: "",
    provider: "email",
    token: data.session.access_token,
  };
  await saveProfile(user);
  return user;
}

export async function serverSignIn(email: string, password: string): Promise<CloudUser> {
  if (!serverReady) throw new Error("Облако не подключено.");
  const { data, error } = await sb().auth.signInWithPassword({ email, password });
  if (error) throw ruError(error.message);
  const u = data.user;
  const user = toCloudUser(
    { user_metadata: u.user_metadata, app_metadata: u.app_metadata },
    u.email ?? email,
    u.id,
    data.session.access_token,
  );
  await saveProfile(user);
  return user;
}

/** Start Google / GitHub login in the system browser. The answer comes back by deep link. */
export async function serverOAuth(provider: "google" | "github"): Promise<void> {
  if (!serverReady) throw new Error("Облако не подключено.");
  const redirectTo = usesDeepLink() ? "jetedit://auth-callback" : `${window.location.origin}/`;
  const { data, error } = await sb().auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw ruError(error.message);
  if (!data.url) throw new Error("Не удалось получить ссылку для входа.");
  await openExternal(data.url);
}

/** Finish an OAuth login from the redirected URL (deep link or browser query). */
export async function finishOAuth(url: string): Promise<CloudUser | null> {
  if (!serverReady) return null;
  let params: URLSearchParams;
  try {
    const parsed = new URL(url);
    params = parsed.searchParams;
    const hash = parsed.hash.replace(/^#/, "");
    if (hash) {
      for (const [k, v] of new URLSearchParams(hash)) params.set(k, v);
    }
  } catch {
    return null;
  }
  const code = params.get("code");
  const access = params.get("access_token");
  const refresh = params.get("refresh_token");
  const errorText = params.get("error_description") ?? params.get("error");
  if (errorText) throw new Error(errorText);

  if (access && refresh) {
    const { data, error } = await sb().auth.setSession({
      access_token: access,
      refresh_token: refresh,
    });
    if (error) throw ruError(error.message);
    if (!data.user) return null;
    const user = toCloudUser(
      { user_metadata: data.user.user_metadata, app_metadata: data.user.app_metadata },
      data.user.email ?? "",
      data.user.id,
      data.session?.access_token ?? access,
    );
    await saveProfile(user);
    return user;
  }

  if (code) {
    const { data, error } = await sb().auth.exchangeCodeForSession(code);
    if (error) throw ruError(error.message);
    if (!data.user) return null;
    const user = toCloudUser(
      { user_metadata: data.user.user_metadata, app_metadata: data.user.app_metadata },
      data.user.email ?? "",
      data.user.id,
      data.session?.access_token ?? "",
    );
    await saveProfile(user);
    return user;
  }
  return null;
}

export async function serverSignOut(): Promise<void> {
  if (!serverReady) return;
  await sb().auth.signOut().catch(() => undefined);
}

/** Close the session on every device: all refresh tokens are revoked. */
export async function serverSignOutAll(): Promise<void> {
  if (!serverReady) return;
  await sb()
    .auth.signOut({ scope: "global" })
    .catch(() => undefined);
}

/** Change the account name in the cloud: login data and the profile row. */
export async function serverRename(name: string): Promise<void> {
  if (!serverReady) throw new Error("Облако не подключено.");
  const clean = name.trim();
  const { data, error } = await sb().auth.updateUser({ data: { name: clean } });
  if (error) throw ruError(error.message);
  const id = data.user?.id;
  if (!id) return;
  const { error: rowError } = await sb().from("profiles").update({ name: clean }).eq("id", id);
  if (rowError) console.warn("Имя в профиле не сохранено:", rowError.message);
}

// --- people, teams, friends ------------------------------------------------

async function myId(): Promise<string> {
  if (!serverReady) throw new Error("Облако не подключено.");
  const { data } = await sb().auth.getUser();
  if (!data.user) throw new Error("Извините, но сначала надо войти в аккаунт");
  return data.user.id;
}

export async function listPeople(): Promise<Person[]> {
  if (!serverReady) return [];
  const { data, error } = await sb()
    .from("profiles")
    .select("id, name, email, avatar_url, provider")
    .order("name", { ascending: true });
  if (error) throw ruError(error.message);
  return (data ?? []) as Person[];
}

export async function myTeams(): Promise<Team[]> {
  if (!serverReady) return [];
  const me = await myId();
  const { data, error } = await sb().from("team_members").select("team_id, teams(id, name, owner_id)").eq("user_id", me).eq("status", "active");
  if (error) throw ruError(error.message);
  const list = (data ?? []) as unknown as { teams: Team | Team[] | null }[];
  const out: Team[] = [];
  for (const row of list) {
    const t = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    if (t) out.push(t);
  }
  return out;
}

export async function createTeam(name: string): Promise<Team> {
  const me = await myId();
  const clean = name.trim();
  if (clean.length < 2) throw new Error("Введите название команды.");
  const { data, error } = await sb().from("teams").insert({ name: clean, owner_id: me }).select("id, name, owner_id").single();
  if (error) throw ruError(error.message);
  const team = data as Team;
  await sb().from("team_members").insert({ team_id: team.id, user_id: me, invited_by: me, role: "owner", status: "active" });
  return team;
}

export async function teamMembers(teamId: string): Promise<TeamMember[]> {
  const { data, error } = await sb()
    .from("team_members")
    .select("user_id, role, status, profiles(name, email)")
    .eq("team_id", teamId);
  if (error) throw ruError(error.message);
  const rows = (data ?? []) as unknown as {
    user_id: string;
    role: string;
    status: string;
    profiles: { name: string; email: string } | { name: string; email: string }[] | null;
  }[];
  return rows.map((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return {
      user_id: r.user_id,
      name: p?.name ?? "Пользователь",
      email: p?.email ?? "",
      role: r.role,
      status: r.status,
    };
  });
}

export async function inviteToTeam(teamId: string, userId: string): Promise<void> {
  const me = await myId();
  const { error } = await sb()
    .from("team_members")
    .insert({ team_id: teamId, user_id: userId, invited_by: me, role: "member", status: "invited" });
  if (error) {
    const t = error.message.toLowerCase();
    if (t.includes("duplicate") || error.code === "23505") throw new Error("Этот человек уже приглашён в команду.");
    if (t.includes("limit") || t.includes("10")) throw new Error("Лимит: не больше 10 непринятых приглашений.");
    throw ruError(error.message);
  }
}

export async function myInvites(): Promise<TeamInvite[]> {
  const me = await myId();
  const { data, error } = await sb()
    .from("team_members")
    .select("team_id, teams(name), invited_by")
    .eq("user_id", me)
    .eq("status", "invited");
  if (error) throw ruError(error.message);
  const rows = (data ?? []) as unknown as {
    team_id: string;
    teams: { name: string } | { name: string }[] | null;
    invited_by: string;
  }[];
  const ids = [...new Set(rows.map((r) => r.invited_by))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profs } = await sb().from("profiles").select("id, name").in("id", ids);
    for (const p of (profs ?? []) as { id: string; name: string }[]) names.set(p.id, p.name);
  }
  return rows.map((r) => {
    const t = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    return { team_id: r.team_id, team: t?.name ?? "Команда", from: names.get(r.invited_by) ?? "" };
  });
}

export async function answerInvite(teamId: string, accept: boolean): Promise<void> {
  const me = await myId();
  if (accept) {
    const { error } = await sb().from("team_members").update({ status: "active" }).eq("team_id", teamId).eq("user_id", me);
    if (error) throw ruError(error.message);
  } else {
    const { error } = await sb().from("team_members").delete().eq("team_id", teamId).eq("user_id", me).eq("status", "invited");
    if (error) throw ruError(error.message);
  }
}

// --- friends ---------------------------------------------------------------

export type FriendLink = { id: string; other: string; status: string; incoming: boolean };

export async function myFriends(): Promise<FriendLink[]> {
  const me = await myId();
  const { data, error } = await sb()
    .from("friendships")
    .select("id, requester_id, addressee_id, status")
    .or(`requester_id.eq.${me},addressee_id.eq.${me}`);
  if (error) throw ruError(error.message);
  const rows = (data ?? []) as { id: string; requester_id: string; addressee_id: string; status: string }[];
  return rows.map((r) => ({
    id: r.id,
    other: r.requester_id === me ? r.addressee_id : r.requester_id,
    status: r.status,
    incoming: r.addressee_id === me && r.status === "pending",
  }));
}

export async function addFriend(userId: string): Promise<void> {
  const me = await myId();
  const { error } = await sb().from("friendships").insert({ requester_id: me, addressee_id: userId, status: "pending" });
  if (error) {
    if (error.code === "23505" || error.message.toLowerCase().includes("duplicate")) throw new Error("Заявка уже отправлена.");
    throw ruError(error.message);
  }
}

export async function answerFriend(id: string, accept: boolean): Promise<void> {
  const { error } = accept
    ? await sb().from("friendships").update({ status: "active" }).eq("id", id)
    : await sb().from("friendships").delete().eq("id", id);
  if (error) throw ruError(error.message);
}
