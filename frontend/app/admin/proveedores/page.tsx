"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { stockLevel, useAdminAuth, useInventory } from "@/lib/admin-store";
import {
  deleteSupplier,
  errorText,
  listSuppliers,
  saveSupplier,
  type Supplier,
  type SupplierInput,
} from "@/lib/admin-team";

const inputClass =
  "w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";
const labelClass = "mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted";

const EMPTY: SupplierInput = { name: "", contactName: "", phone: "", email: "", notes: "" };

/** Celular → WhatsApp (sin código de país se asume Perú). */
function whatsapp(phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  return `https://wa.me/${digits.length === 9 ? `51${digits}` : digits}`;
}

export default function SuppliersPage() {
  const isAdmin = useAdminAuth().user?.role === "ADMIN";
  const { items, defaultMinStock } = useInventory();
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState<string | "nuevo" | null>(null);

  const reload = useCallback(
    () =>
      listSuppliers().then(
        (list) => {
          setSuppliers(list);
          setLoadError("");
        },
        (e: unknown) => setLoadError(errorText(e, "No se pudieron cargar los proveedores.")),
      ),
    [],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  // Productos por reponer de cada proveedor
  const toRestock = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const level = stockLevel(item, defaultMinStock);
      if (item.supplierId && (level === "agotado" || level === "bajo")) {
        map.set(item.supplierId, (map.get(item.supplierId) ?? 0) + 1);
      }
    }
    return map;
  }, [items, defaultMinStock]);

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Proveedores</h1>
          <p className="mt-1 text-sm text-text-muted">
            A quién le compras cada producto. Asígnalo en la ficha del producto.
          </p>
        </div>
        {editing !== "nuevo" && (
          <button
            type="button"
            onClick={() => setEditing("nuevo")}
            className="border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark"
          >
            + Nuevo proveedor
          </button>
        )}
      </div>

      {loadError && (
        <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{loadError}</p>
      )}

      {editing === "nuevo" && (
        <SupplierForm
          initial={EMPTY}
          onCancel={() => setEditing(null)}
          onSave={async (data) => {
            const res = await saveSupplier(null, data);
            if (res.ok) {
              setEditing(null);
              await reload();
            }
            return res;
          }}
        />
      )}

      {!suppliers && !loadError && <p className="mt-6 font-mono text-sm text-text-muted">Cargando…</p>}
      {suppliers?.length === 0 && editing !== "nuevo" && (
        <p className="mt-6 border border-dashed border-border p-8 text-center text-sm text-text-muted">
          Aún no hay proveedores. Agrégalos para saber a quién pedir cada producto.
        </p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {suppliers?.map((s) =>
          editing === s.id ? (
            <SupplierForm
              key={s.id}
              initial={{
                name: s.name,
                contactName: s.contactName ?? "",
                phone: s.phone ?? "",
                email: s.email ?? "",
                notes: s.notes ?? "",
              }}
              onCancel={() => setEditing(null)}
              onDelete={
                isAdmin
                  ? async () => {
                      if (!confirm(`¿Eliminar a "${s.name}"? Sus productos quedarán sin proveedor.`)) return;
                      const res = await deleteSupplier(s.id);
                      if (res.ok) {
                        setEditing(null);
                        await reload();
                      } else alert(res.error);
                    }
                  : undefined
              }
              onSave={async (data) => {
                const res = await saveSupplier(s.id, data);
                if (res.ok) {
                  setEditing(null);
                  await reload();
                }
                return res;
              }}
            />
          ) : (
            <SupplierCard
              key={s.id}
              supplier={s}
              restock={toRestock.get(s.id) ?? 0}
              onEdit={() => setEditing(s.id)}
            />
          ),
        )}
      </div>
    </div>
  );
}

function SupplierCard({
  supplier: s,
  restock,
  onEdit,
}: {
  supplier: Supplier;
  restock: number;
  onEdit: () => void;
}) {
  const wa = whatsapp(s.phone);
  const link = "inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline";
  return (
    <article className="flex flex-col border border-border bg-bg p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="select-text font-medium">{s.name}</p>
          {s.contactName && <p className="select-text text-sm text-text-muted">{s.contactName}</p>}
        </div>
        <button type="button" onClick={onEdit} className="shrink-0 border border-border px-2.5 py-1 text-xs font-medium transition hover:border-accent hover:text-accent">
          Editar
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {s.phone && (
          <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className={link}>
            <Phone className="h-3.5 w-3.5" strokeWidth={1.75} /> {s.phone}
          </a>
        )}
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={link}>
            <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} /> WhatsApp
          </a>
        )}
        {s.email && (
          <a href={`mailto:${s.email}`} className={link}>
            <Mail className="h-3.5 w-3.5" strokeWidth={1.75} /> {s.email}
          </a>
        )}
      </div>
      {s.notes && <p className="mt-2 select-text whitespace-pre-line text-xs text-text-muted">{s.notes}</p>}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-dashed border-border pt-3 text-xs">
        <span className="text-text-muted">
          {s._count.products} {s._count.products === 1 ? "producto" : "productos"}
        </span>
        {restock > 0 && (
          <Link href="/admin/inventario?filtro=alertas" className="bg-red-50 px-2 py-0.5 font-medium text-red-700 hover:underline">
            {restock} por reponer
          </Link>
        )}
      </div>
    </article>
  );
}

function SupplierForm({
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: SupplierInput;
  onSave: (data: SupplierInput) => Promise<{ ok: boolean; error?: string }>;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof SupplierInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setData((d) => ({ ...d, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await onSave(data);
    setBusy(false);
    if (!res.ok) setError(res.error ?? "No se pudo guardar.");
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-3 border border-accent bg-bg p-4 sm:col-span-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass}>Empresa o nombre *</label>
          <input value={data.name} onChange={set("name")} maxLength={120} required className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Persona de contacto</label>
          <input value={data.contactName} onChange={set("contactName")} maxLength={120} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Celular / teléfono</label>
          <input value={data.phone} onChange={set("phone")} maxLength={40} inputMode="tel" className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Correo</label>
          <input type="email" value={data.email} onChange={set("email")} maxLength={160} className={inputClass} />
        </div>
      </div>
      <div>
        <label className={labelClass}>Notas (plazos, condiciones, cuenta bancaria…)</label>
        <textarea value={data.notes} onChange={set("notes")} maxLength={1000} rows={2} className={inputClass} />
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60">
          {busy ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" onClick={onCancel} className="px-3 py-2 text-sm text-text-muted hover:text-text">
          Cancelar
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className="ml-auto border border-red-200 px-3 py-2 text-xs font-medium text-red-600 transition hover:border-red-400">
            Eliminar proveedor
          </button>
        )}
      </div>
    </form>
  );
}
