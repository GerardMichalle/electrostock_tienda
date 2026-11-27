"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminAuth, ROLE_LABEL, type AdminRole, type Result } from "@/lib/admin-store";
import {
  createTeamUser,
  deleteTeamUser,
  errorText,
  generatePassword,
  listTeam,
  updateTeamUser,
  type TeamUser,
} from "@/lib/admin-team";

const inputClass =
  "w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";
const labelClass =
  "mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted";
const smallButton =
  "border border-border px-2.5 py-1.5 text-xs font-medium transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40";

const ROLE_HELP: Record<AdminRole, string> = {
  STAFF:
    "Sube y edita productos y categorías, y atiende pedidos. No ve pagos, avisos ni usuarios, y no puede borrar pedidos.",
  ADMIN:
    "Acceso total: además cambia los números y QR de pago, los avisos y el equipo. Dalo solo a alguien de plena confianza.",
};

function formatLogin(iso: string | null) {
  if (!iso) return "Nunca ha entrado";
  return `Último ingreso: ${new Date(iso).toLocaleString("es-PE", {
    timeZone: "America/Lima",
    dateStyle: "medium",
    timeStyle: "short",
  })}`;
}

export default function AdminUsersPage() {
  const { user: me } = useAdminAuth();
  const [users, setUsers] = useState<TeamUser[] | null>(null);
  const [loadError, setLoadError] = useState("");

  const reload = useCallback(
    () =>
      listTeam().then(
        (list) => {
          setUsers(list);
          setLoadError("");
        },
        (e: unknown) => setLoadError(errorText(e, "No se pudo cargar el equipo.")),
      ),
    [],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl font-bold">Usuarios del panel</h1>
      <p className="mt-1 text-sm text-text-muted">
        Agrega a tu equipo para que suba productos y atienda pedidos. Cada persona entra
        con su propio correo y contraseña.
      </p>

      {loadError && (
        <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {loadError}
        </p>
      )}

      <NewUserForm onCreated={reload} />

      <h2 className="mt-8 font-display text-base font-bold">
        Equipo {users ? `(${users.length})` : ""}
      </h2>
      {!users && !loadError && (
        <p className="mt-3 font-mono text-sm text-text-muted">Cargando…</p>
      )}
      <div className="mt-3 space-y-3">
        {users?.map((u) => (
          <UserCard key={u.id} user={u} isSelf={u.id === me?.id} onChanged={reload} />
        ))}
      </div>
    </div>
  );
}

function PasswordField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label className={labelClass}>{label}</label>
      <div className="flex gap-2">
        <input
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} select-text font-mono`}
        />
        <button type="button" onClick={() => setVisible((v) => !v)} className={smallButton}>
          {visible ? "Ocultar" : "Ver"}
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(generatePassword());
            setVisible(true);
          }}
          className={smallButton}
        >
          Generar
        </button>
      </div>
      <p className="mt-1 font-mono text-[11px] text-text-muted">
        Mínimo 8 caracteres, con letras y números.
      </p>
    </div>
  );
}

function RoleField({
  value,
  onChange,
  disabled,
}: {
  value: AdminRole;
  onChange: (r: AdminRole) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className={labelClass}>Permisos</label>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as AdminRole)}
        className={`${inputClass} disabled:text-text-muted`}
      >
        <option value="STAFF">{ROLE_LABEL.STAFF}</option>
        <option value="ADMIN">{ROLE_LABEL.ADMIN}</option>
      </select>
      <p className="mt-1 text-xs text-text-muted">{ROLE_HELP[value]}</p>
    </div>
  );
}

function NewUserForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AdminRole>("STAFF");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setCreated(null);
    setBusy(true);
    const res = await createTeamUser({ name, email, password, role });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "No se pudo crear el usuario.");
      return;
    }
    setCreated({ email: email.trim().toLowerCase(), password });
    setName("");
    setEmail("");
    setPassword("");
    setRole("STAFF");
    await onCreated();
  }

  return (
    <form
      onSubmit={handleSubmit}
      autoComplete="off"
      className="mt-6 space-y-4 border border-border bg-bg p-4"
    >
      <h2 className="font-display text-base font-bold">Agregar usuario</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass}>Nombre</label>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Correo</label>
          <input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={160}
            className={inputClass}
          />
        </div>
      </div>
      <PasswordField label="Contraseña inicial" value={password} onChange={setPassword} />
      <RoleField value={role} onChange={setRole} />

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {created && (
        <p className="border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800" role="status">
          Usuario creado. Entrégale estos datos ahora (la contraseña no se vuelve a mostrar):{" "}
          <span className="select-text font-mono font-semibold">
            {created.email} · {created.password}
          </span>
          . Pídele que la cambie en «Mi cuenta».
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
      >
        {busy ? "Creando…" : "Crear usuario"}
      </button>
    </form>
  );
}

function UserCard({
  user,
  isSelf,
  onChanged,
}: {
  user: TeamUser;
  isSelf: boolean;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<AdminRole>(user.role);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function run(action: () => Promise<Result>, success: string): Promise<boolean> {
    setBusy(true);
    setError("");
    setMessage("");
    const res = await action();
    if (res.ok) {
      setMessage(success);
      await onChanged();
    } else {
      setError(res.error ?? "No se pudo completar.");
    }
    setBusy(false);
    return res.ok;
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(
      () =>
        updateTeamUser(user.id, {
          name,
          email,
          // El rol y la contraseña propios no se tocan desde aquí
          ...(isSelf ? {} : { role }),
          ...(password ? { password } : {}),
        }),
      password
        ? "Guardado. Entrégale la nueva contraseña: sus sesiones abiertas se cerraron."
        : "Cambios guardados.",
    );
    if (ok) {
      setPassword("");
      setEditing(false);
    }
  }

  function openEditor() {
    setName(user.name);
    setEmail(user.email);
    setRole(user.role);
    setPassword("");
    setError("");
    setMessage("");
    setEditing((v) => !v);
  }

  return (
    <article className="border border-border bg-bg p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="select-text font-medium">
            {user.name}
            {isSelf && <span className="ml-2 text-xs text-text-muted">(tú)</span>}
          </p>
          <p className="select-text truncate text-sm text-text-muted">{user.email}</p>
          <p className="mt-1 font-mono text-[11px] text-text-muted">{formatLogin(user.lastLoginAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">
            {ROLE_LABEL[user.role]}
          </span>
          <span
            className={`px-2 py-0.5 text-[11px] font-medium ${
              user.active ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"
            }`}
          >
            {user.active ? "Activo" : "Desactivado"}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-dashed border-border pt-3">
        <button type="button" onClick={openEditor} className={smallButton}>
          {editing ? "Cerrar" : "Editar"}
        </button>
        {!isSelf && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  () => updateTeamUser(user.id, { active: !user.active }),
                  user.active ? "Acceso desactivado: ya no puede entrar." : "Acceso reactivado.",
                )
              }
              className={smallButton}
            >
              {user.active ? "Desactivar acceso" : "Reactivar acceso"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(`¿Eliminar a "${user.name}"? Perderá el acceso de inmediato.`)) {
                  void run(() => deleteTeamUser(user.id), "Usuario eliminado.");
                }
              }}
              className="ml-auto border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:border-red-400 disabled:opacity-40"
            >
              Eliminar
            </button>
          </>
        )}
      </div>

      {editing && (
        <form onSubmit={handleSave} autoComplete="off" className="mt-3 space-y-3 border-t border-dashed border-border pt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Nombre</label>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Correo</label>
              <input
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSelf}
                className={`${inputClass} disabled:text-text-muted`}
              />
            </div>
          </div>
          {isSelf ? (
            <p className="text-xs text-text-muted">
              Tu correo y tu contraseña se cambian en «Mi cuenta».
            </p>
          ) : (
            <>
              <RoleField value={role} onChange={setRole} />
              <PasswordField label="Nueva contraseña (opcional)" value={password} onChange={setPassword} />
            </>
          )}
          <button
            type="submit"
            disabled={busy}
            className="border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
          >
            {busy ? "Guardando…" : "Guardar"}
          </button>
        </form>
      )}

      {error && (
        <p className="mt-2 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="mt-2 text-xs font-medium text-green-700" role="status">
          {message}
        </p>
      )}
    </article>
  );
}
