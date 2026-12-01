"use client";

import { useEffect, useState } from "react";
import {
  errorText,
  getNotificationConfig,
  saveNotificationConfig,
  sendTestNotification,
  type NotificationConfig,
} from "@/lib/admin-team";

const inputClass =
  "w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";
const labelClass =
  "mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted";

export default function AdminNotificationsPage() {
  const [config, setConfig] = useState<NotificationConfig | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    getNotificationConfig().then(setConfig, (e: unknown) =>
      setLoadError(errorText(e, "No se pudo cargar la configuración.")),
    );
  }, []);

  return (
    <div className="max-w-xl">
      <h1 className="font-display text-2xl font-bold">Alertas y avisos</h1>
      <p className="mt-1 text-sm text-text-muted">
        Por cada pedido llega un correo con los datos del cliente, los productos,
        el total, la boleta en PDF y la captura del pago. Aquí también defines
        cuándo un producto tiene stock bajo.
      </p>

      {loadError && (
        <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {loadError}
        </p>
      )}
      {!config && !loadError && (
        <p className="mt-4 font-mono text-sm text-text-muted">Cargando…</p>
      )}
      {config && <NotificationForm initial={config} />}
      <BrowserAlerts />
    </div>
  );
}

/** Aviso del sistema (con sonido) cuando entra un pedido y el panel está abierto. */
function BrowserAlerts() {
  const [permission, setPermission] = useState<NotificationPermission | "no-soportado">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "no-soportado",
  );

  const text: Record<typeof permission, string> = {
    granted: "Activadas en este navegador.",
    denied:
      "Bloqueadas. Para activarlas, permite las notificaciones de este sitio en la configuración del navegador.",
    default: "Desactivadas en este navegador.",
    "no-soportado": "Este navegador no permite notificaciones.",
  };

  return (
    <section className="mt-4 border border-border bg-bg p-4">
      <h2 className="font-display text-base font-bold">Notificaciones en este equipo</h2>
      <p className="mt-1 text-sm text-text-muted">
        Con el panel abierto (aunque esté en otra pestaña), cada pedido nuevo muestra un
        aviso en la pantalla. Se activa por separado en cada computadora o celular.
      </p>
      <p className="mt-2 text-sm font-medium">{text[permission]}</p>
      {permission === "default" && (
        <button
          type="button"
          onClick={() => void Notification.requestPermission().then(setPermission)}
          className="mt-3 border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark"
        >
          Activar notificaciones
        </button>
      )}
    </section>
  );
}

function NotificationForm({ initial }: { initial: NotificationConfig }) {
  const [saved, setSaved] = useState(initial);
  const [enabled, setEnabled] = useState(initial.notifyEnabled);
  const [name, setName] = useState(initial.notifyName);
  const [emails, setEmails] = useState(initial.notifyEmails);
  const [minStock, setMinStock] = useState(String(initial.defaultMinStock));
  const [stockAlerts, setStockAlerts] = useState(initial.stockAlertsEnabled);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const dirty =
    enabled !== saved.notifyEnabled ||
    name !== saved.notifyName ||
    emails !== saved.notifyEmails ||
    minStock !== String(saved.defaultMinStock) ||
    stockAlerts !== saved.stockAlertsEnabled;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const min = Number(minStock);
    if (!Number.isInteger(min) || min < 0) {
      setError("El stock mínimo debe ser un número entero de 0 o más.");
      return;
    }
    setBusy("save");
    setError("");
    setMessage("");
    try {
      const next = await saveNotificationConfig({
        notifyEnabled: enabled,
        notifyName: name,
        notifyEmails: emails,
        defaultMinStock: min,
        stockAlertsEnabled: stockAlerts,
      });
      setSaved(next);
      setName(next.notifyName);
      setEmails(next.notifyEmails);
      setMinStock(String(next.defaultMinStock));
      setMessage("Cambios guardados.");
    } catch (err) {
      setError(errorText(err, "No se pudo guardar."));
    }
    setBusy(null);
  }

  async function handleTest() {
    setBusy("test");
    setError("");
    setMessage("");
    try {
      const res = await sendTestNotification();
      setMessage(
        `Correo de prueba enviado a ${res.recipients.join(", ")}. Revisa también la carpeta de spam.`,
      );
    } catch (err) {
      setError(errorText(err, "No se pudo enviar la prueba."));
    }
    setBusy(null);
  }

  return (
    <>
      <p
        className={`mt-5 border px-3 py-2 text-sm ${
          saved.mailerConfigured
            ? "border-green-200 bg-green-50 text-green-800"
            : "border-amber-200 bg-amber-50 text-amber-800"
        }`}
      >
        {saved.mailerConfigured ? (
          <>
            Servicio de correo conectado. Remitente:{" "}
            <span className="select-text font-mono">{saved.from}</span>
          </>
        ) : (
          "El servidor todavía no tiene la clave de correo (RESEND_API_KEY): no se enviará nada hasta que el desarrollador la configure."
        )}
      </p>

      <form onSubmit={handleSave} className="mt-4 space-y-4 border border-border bg-bg p-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Enviarme un correo por cada pedido nuevo
        </label>

        <div>
          <label className={labelClass}>Nombre para el saludo</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="Victor"
            className={inputClass}
          />
          <p className="mt-1 font-mono text-[11px] text-text-muted">
            El correo empezará con «Hola {name.trim() || "…"}, tienes un pedido nuevo pendiente».
          </p>
        </div>

        <div>
          <label className={labelClass}>Correos que reciben el aviso</label>
          <input
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder="dueño@correo.com"
            className={inputClass}
          />
          <p className="mt-1 font-mono text-[11px] text-text-muted">
            Hasta 5, separados por coma.
          </p>
        </div>

        <fieldset className="border-t border-dashed border-border pt-4">
          <legend className="pr-2 font-display text-sm font-bold">Stock</legend>
          <label className={labelClass} htmlFor="min-stock">
            Stock mínimo general
          </label>
          <input
            id="min-stock"
            type="number"
            min={0}
            step={1}
            value={minStock}
            onChange={(e) => setMinStock(e.target.value)}
            className={`${inputClass} max-w-40`}
          />
          <p className="mt-1 font-mono text-[11px] text-text-muted">
            Con esta cantidad o menos, un producto aparece en «Stock bajo». Cada
            producto puede tener su propio mínimo en su ficha.
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={stockAlerts}
              onChange={(e) => setStockAlerts(e.target.checked)}
            />
            Avisarme en el correo del pedido qué productos quedaron con stock bajo
          </label>
        </fieldset>

        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="text-sm font-medium text-green-700" role="status">
            {message}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy !== null}
            className="border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
          >
            {busy === "save" ? "Guardando…" : "Guardar cambios"}
          </button>
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={busy !== null || dirty || saved.recipients.length === 0}
            className="border border-border px-5 py-2.5 text-sm font-medium transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy === "test" ? "Enviando…" : "Enviar correo de prueba"}
          </button>
        </div>
        {dirty && (
          <p className="font-mono text-[11px] text-text-muted">
            Guarda los cambios antes de enviar la prueba.
          </p>
        )}
      </form>
    </>
  );
}
