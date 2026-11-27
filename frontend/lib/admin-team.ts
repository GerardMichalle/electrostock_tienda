// Llamadas del panel exclusivas del rol ADMIN: equipo y avisos por correo.
import { apiFetch, ApiError } from "@/lib/api";
import { readToken, type AdminRole, type Result } from "@/lib/admin-store";

export type TeamUser = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export type NotificationConfig = {
  notifyEnabled: boolean;
  notifyName: string;
  notifyEmails: string;
  /** a quién se enviará de verdad */
  recipients: string[];
  mailerConfigured: boolean;
  from: string;
};

export const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.message : fallback;

function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method,
    token: readToken(),
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
}

async function attempt(action: () => Promise<unknown>, fallback: string): Promise<Result> {
  try {
    await action();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorText(e, fallback) };
  }
}

export const listTeam = () => send<TeamUser[]>("/api/users", "GET");

export const createTeamUser = (data: {
  name: string;
  email: string;
  password: string;
  role: AdminRole;
}) => attempt(() => send("/api/users", "POST", data), "No se pudo crear el usuario.");

export const updateTeamUser = (
  id: string,
  data: Partial<{
    name: string;
    email: string;
    role: AdminRole;
    active: boolean;
    password: string;
  }>,
) => attempt(() => send(`/api/users/${id}`, "PATCH", data), "No se pudo guardar.");

export const deleteTeamUser = (id: string) =>
  attempt(() => send(`/api/users/${id}`, "DELETE"), "No se pudo eliminar.");

export const getNotificationConfig = () =>
  send<NotificationConfig>("/api/notifications", "GET");

export const saveNotificationConfig = (data: {
  notifyEnabled: boolean;
  notifyName: string;
  notifyEmails: string;
}) => send<NotificationConfig>("/api/notifications", "PATCH", data);

export const sendTestNotification = () =>
  send<{ ok: true; recipients: string[] }>("/api/notifications/test", "POST");

/** Contraseña aleatoria fácil de dictar (sin 0/O ni 1/l/I). */
export function generatePassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const pick = (alphabet: string, count: number) => {
    const random = crypto.getRandomValues(new Uint32Array(count));
    return Array.from(random, (n) => alphabet[n % alphabet.length]).join("");
  };
  return `${pick(letters, 5)}${pick(digits, 3)}${pick(letters, 4)}`;
}
