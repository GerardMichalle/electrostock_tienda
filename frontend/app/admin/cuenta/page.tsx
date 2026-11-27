"use client";

import { useState } from "react";
import { useAdminAuth, ROLE_LABEL, type AdminUser } from "@/lib/admin-store";

function ProfileForm({ user }: { user: AdminUser }) {
  const { updateProfile } = useAdminAuth();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone(false);
    setBusy(true);
    const res = await updateProfile({
      name,
      email,
      ...(emailChanged ? { currentPassword: password } : {}),
    });
    setBusy(false);
    if (res.ok) {
      setDone(true);
      setPassword("");
    } else {
      setError(res.error ?? "No se pudieron guardar tus datos.");
    }
  }

  const inputClass =
    "w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";
  const labelClass =
    "mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted";

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4 border border-border bg-bg p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-base font-bold">Mis datos</h2>
        <span className="bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">
          {ROLE_LABEL[user.role]}
        </span>
      </div>
      <div>
        <label className={labelClass}>Nombre</label>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Correo (con él inicias sesión)</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} className={inputClass} />
      </div>
      {emailChanged && (
        <div>
          <label className={labelClass}>Contraseña actual (para cambiar el correo)</label>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>
      )}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="text-sm font-medium text-green-700" role="status">
          Datos guardados.
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
      >
        {busy ? "Guardando…" : "Guardar datos"}
      </button>
    </form>
  );
}

export default function AdminAccountPage() {
  const { user, changePassword } = useAdminAuth();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone(false);

    if (!current || !next) {
      setError("Completa tu contraseña actual y la nueva.");
      return;
    }
    if (next.length < 8 || !/\p{L}/u.test(next) || !/\d/.test(next)) {
      setError("La nueva contraseña debe tener al menos 8 caracteres, con letras y números.");
      return;
    }
    if (next !== confirm) {
      setError("La confirmación no coincide con la nueva contraseña.");
      return;
    }
    if (next === current) {
      setError("La nueva contraseña debe ser distinta de la actual.");
      return;
    }

    setBusy(true);
    const res = await changePassword(current, next);
    setBusy(false);

    if (res.ok) {
      setDone(true);
      setCurrent("");
      setNext("");
      setConfirm("");
    } else {
      setError(res.error ?? "No se pudo cambiar la contraseña.");
    }
  }

  return (
    <div className="max-w-lg">
      <h1 className="font-display text-2xl font-bold">Mi cuenta</h1>
      <p className="mt-1 text-sm text-text-muted">
        Tus datos de acceso y cambio de contraseña.
      </p>

      {user ? (
        <ProfileForm key={user.id} user={user} />
      ) : (
        <p className="mt-6 font-mono text-sm text-text-muted">Cargando…</p>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-4 border border-border bg-bg p-4"
      >
        <h2 className="font-display text-base font-bold">Cambiar contraseña</h2>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Contraseña actual
          </label>
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Nueva contraseña (mínimo 8, con letras y números)
          </label>
          <input
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Repetir la nueva contraseña
          </label>
          <input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="text-sm font-medium text-green-700" role="status">
            Contraseña actualizada. Las sesiones abiertas en otros equipos se cerraron.
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
        >
          {busy ? "Guardando…" : "Cambiar contraseña"}
        </button>
      </form>
    </div>
  );
}
