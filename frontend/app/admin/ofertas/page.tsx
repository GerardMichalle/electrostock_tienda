"use client";

import { useMemo, useState } from "react";
import ProductImage from "@/components/ProductImage";
import { assetUrl } from "@/lib/api";
import { useInventory, type InventoryItem } from "@/lib/admin-store";
import { applyOffer, endOffer } from "@/lib/admin-team";

const inputClass =
  "border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";
const labelClass = "mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted";
const soles = (n: number) => `S/ ${n.toFixed(2)}`;

/** Precio normal: el tachado si ya está en oferta. */
const normalPrice = (i: InventoryItem) =>
  Math.max(Number(i.price), Number(i.compareAtPrice ?? 0));

const onSale = (i: InventoryItem) => Number(i.compareAtPrice ?? 0) > Number(i.price);

/** Mismo cálculo que el servidor (redondeo a céntimos, mínimo S/ 0.01). */
const discounted = (i: InventoryItem, percent: number) =>
  Math.max(Math.round(normalPrice(i) * (100 - percent)) / 100, 0.01);

/** "2026-12-05" (día de Perú) → fin de ese día. */
const endOfLimaDay = (day: string) => `${day}T23:59:59-05:00`;

const todayLima = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

function formatEnd(iso: string | null) {
  if (!iso) return "Sin fecha de fin";
  return `Hasta el ${new Date(iso).toLocaleDateString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`;
}

export default function OffersPage() {
  const { items, ready, error } = useInventory();
  const active = items.filter(onSale);

  return (
    <div className="max-w-5xl">
      <h1 className="font-display text-2xl font-bold">Ofertas y descuentos</h1>
      <p className="mt-1 text-sm text-text-muted">
        Aplica un descuento a varios productos a la vez. En la tienda salen con el
        precio tachado y en la sección Ofertas. Con fecha de fin, el precio normal
        vuelve solo.
      </p>
      {error && (
        <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      )}

      <ActiveOffers items={active} ready={ready} />
      <NewOffer items={items} ready={ready} />
    </div>
  );
}

function ActiveOffers({ items, ready }: { items: InventoryItem[]; ready: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function end(ids: string[], label: string) {
    if (!confirm(`¿Terminar ${label}? El precio vuelve al normal.`)) return;
    setBusy(ids.length > 1 ? "todas" : ids[0]);
    const res = await endOffer(ids);
    setBusy(null);
    setMessage(res.ok ? "Oferta terminada: el precio volvió al normal." : (res.error ?? "No se pudo."));
  }

  return (
    <section className="mt-6 border border-border bg-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="font-display text-base font-bold">
          En oferta ahora {ready && `(${items.length})`}
        </h2>
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => void end(items.map((i) => i.id), `las ${items.length} ofertas`)}
            disabled={busy !== null}
            className="border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:border-red-400 disabled:opacity-50"
          >
            {busy === "todas" ? "Terminando…" : "Terminar todas"}
          </button>
        )}
      </div>
      {message && <p className="border-b border-border px-4 py-2 text-sm text-text-muted" role="status">{message}</p>}
      {ready && items.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-text-muted">No hay productos en oferta.</p>
      )}
      <ul className="divide-y divide-border">
        {items.map((i) => {
          const was = normalPrice(i);
          const off = Math.round(((was - Number(i.price)) / was) * 100);
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="h-10 w-10 shrink-0 overflow-hidden border border-border bg-surface">
                <ProductImage src={assetUrl(i.images[0]?.url)} alt={i.name} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{i.name}</p>
                <p className="font-mono text-[11px] text-text-muted">
                  SKU {i.sku} · {formatEnd(i.offerEndsAt)}
                </p>
              </div>
              <span className="bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white">−{off}%</span>
              <span className="w-32 text-right">
                <span className="font-bold text-accent">{soles(Number(i.price))}</span>{" "}
                <span className="text-xs text-text-muted line-through">{soles(was)}</span>
              </span>
              <button
                type="button"
                onClick={() => void end([i.id], `la oferta de «${i.name}»`)}
                disabled={busy !== null}
                className="border border-border px-2.5 py-1 text-xs font-medium transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
              >
                {busy === i.id ? "…" : "Terminar"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NewOffer({ items, ready }: { items: InventoryItem[]; ready: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [percent, setPercent] = useState("10");
  const [endDay, setEndDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const categories = useMemo(
    () => [...new Map(items.map((i) => [i.category.slug, i.category.name]))].sort((a, b) => a[1].localeCompare(b[1])),
    [items],
  );
  const q = query.trim().toLowerCase();
  const visible = items.filter(
    (i) =>
      (!category || i.category.slug === category) &&
      (!q || i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)),
  );
  const pct = Number(percent);
  const validPct = Number.isInteger(pct) && pct >= 1 && pct <= 90;
  const allVisibleSelected = visible.length > 0 && visible.every((i) => selected.has(i.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleVisible() {
    setSelected((prev) => {
      const next = new Set(prev);
      visible.forEach((i) => (allVisibleSelected ? next.delete(i.id) : next.add(i.id)));
      return next;
    });
  }

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone("");
    if (!selected.size) return setError("Elige al menos un producto.");
    if (!validPct) return setError("El descuento va de 1% a 90%.");
    if (endDay && endDay < todayLima()) return setError("La fecha de fin no puede ser pasada.");
    setBusy(true);
    const res = await applyOffer([...selected], pct, endDay ? endOfLimaDay(endDay) : null);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "No se pudo aplicar.");
    setDone(`Listo: ${selected.size} producto(s) con ${pct}% de descuento.`);
    setSelected(new Set());
  }

  return (
    <form onSubmit={apply} className="mt-6 border border-border bg-bg">
      <div className="border-b border-border px-4 py-3">
        <h2 className="font-display text-base font-bold">Nueva oferta</h2>
        <p className="text-xs text-text-muted">
          El descuento se calcula sobre el precio normal (si el producto ya estaba en
          oferta, se reemplaza, no se suma).
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3 px-4 py-3">
        <div>
          <label className={labelClass} htmlFor="offer-pct">Descuento (%)</label>
          <input id="offer-pct" type="number" min={1} max={90} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} className={`${inputClass} w-24`} />
        </div>
        <div>
          <label className={labelClass} htmlFor="offer-end">Termina el (opcional)</label>
          <input id="offer-end" type="date" min={todayLima()} value={endDay} onChange={(e) => setEndDay(e.target.value)} className={inputClass} />
        </div>
        <button
          type="submit"
          disabled={busy || !selected.size}
          className="border border-accent bg-accent px-5 py-2 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-50"
        >
          {busy ? "Aplicando…" : `Aplicar a ${selected.size} producto(s)`}
        </button>
      </div>
      {error && <p className="px-4 pb-2 text-sm text-red-600" role="alert">{error}</p>}
      {done && <p className="px-4 pb-2 text-sm font-medium text-green-700" role="status">{done}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre o SKU…" className={`${inputClass} w-full max-w-xs`} />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filtrar por categoría" className={inputClass}>
          <option value="">Todas las categorías</option>
          {categories.map(([slug, name]) => (
            <option key={slug} value={slug}>{name}</option>
          ))}
        </select>
        <label className="ml-auto flex items-center gap-2 text-xs font-medium">
          <input type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} disabled={!visible.length} />
          Seleccionar los {visible.length} visibles
        </label>
      </div>
      <ul className="max-h-112 divide-y divide-border overflow-y-auto border-t border-border">
        {!ready && <li className="px-4 py-6 text-center text-sm text-text-muted">Cargando…</li>}
        {visible.map((i) => (
          <li key={i.id}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-2 text-sm hover:bg-surface">
              <input type="checkbox" checked={selected.has(i.id)} onChange={() => toggle(i.id)} />
              <span className="min-w-0 flex-1 truncate">
                {i.name} <span className="font-mono text-[11px] text-text-muted">· {i.sku}</span>
              </span>
              <span className="shrink-0 text-right text-xs tabular-nums">
                {soles(normalPrice(i))}
                {validPct && selected.has(i.id) && (
                  <b className="ml-2 text-accent">→ {soles(discounted(i, pct))}</b>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </form>
  );
}
