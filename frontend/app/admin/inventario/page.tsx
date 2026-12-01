"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, History, PackagePlus, ClipboardCheck } from "lucide-react";
import ProductImage from "@/components/ProductImage";
import { assetUrl } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import {
  addStockMovement,
  stockLevel,
  useAdminAuth,
  useInventory,
  STOCK_LEVEL_LABEL,
  type InventoryItem,
  type StockLevel,
} from "@/lib/admin-store";
import {
  errorText,
  listMovements,
  MOVEMENT_LABEL,
  type Movement,
  type MovementType,
} from "@/lib/admin-team";

const LEVEL_STYLE: Record<StockLevel, string> = {
  agotado: "bg-red-50 text-red-700",
  bajo: "bg-amber-50 text-amber-800",
  ok: "bg-green-50 text-green-700",
  "sin-control": "bg-surface text-text-muted",
};

type Filter = "alertas" | StockLevel | "todos";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "alertas", label: "Por reponer" },
  { key: "agotado", label: "Agotados" },
  { key: "bajo", label: "Stock bajo" },
  { key: "ok", label: "Con stock" },
  { key: "sin-control", label: "Sin stock registrado" },
];

const inputClass =
  "border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function InventoryPage() {
  const { items, defaultMinStock, ready, error } = useInventory();
  const isAdmin = useAdminAuth().user?.role === "ADMIN";
  const [tab, setTab] = useState<"stock" | "movimientos">("stock");
  // El Resumen enlaza a /admin/inventario?filtro=alertas
  const [filter, setFilter] = useState<Filter>(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("filtro") === "alertas"
      ? "alertas"
      : "todos",
  );
  const [query, setQuery] = useState("");
  const [supplier, setSupplier] = useState("");
  const [historyFor, setHistoryFor] = useState("");

  const withLevel = useMemo(
    () => items.map((item) => ({ item, level: stockLevel(item, defaultMinStock) })),
    [items, defaultMinStock],
  );
  const counts = useMemo(() => {
    const c: Record<StockLevel, number> = { agotado: 0, bajo: 0, ok: 0, "sin-control": 0 };
    withLevel.forEach(({ level }) => c[level]++);
    return c;
  }, [withLevel]);
  const suppliers = useMemo(
    () =>
      [...new Map(items.filter((i) => i.supplierId).map((i) => [i.supplierId!, i.supplier!.name]))]
        .sort((a, b) => a[1].localeCompare(b[1])),
    [items],
  );

  const q = query.trim().toLowerCase();
  const visible = withLevel.filter(
    ({ item, level }) =>
      (filter === "todos" ||
        (filter === "alertas" ? level === "agotado" || level === "bajo" : level === filter)) &&
      (!supplier || item.supplierId === supplier) &&
      (!q || item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q)),
  );
  // Lo más urgente primero
  const ORDER: Record<StockLevel, number> = { agotado: 0, bajo: 1, ok: 2, "sin-control": 3 };
  visible.sort((a, b) => ORDER[a.level] - ORDER[b.level] || (a.item.stockQty ?? 0) - (b.item.stockQty ?? 0));

  const untracked = items.filter((i) => i.stockQty === null).length;
  const stockValue = isAdmin
    ? items.reduce((sum, i) => sum + (i.stockQty ?? 0) * Number(i.costPrice ?? 0), 0)
    : 0;

  function exportStock() {
    downloadCsv(`inventario-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["SKU", "Producto", "Categoría", "Estado", "Stock", "Mínimo", "Proveedor", "Precio (S/)", ...(isAdmin ? ["Costo (S/)", "Valor del stock (S/)"] : [])],
      ...visible.map(({ item, level }) => [
        item.sku,
        item.name,
        item.category.name,
        STOCK_LEVEL_LABEL[level],
        item.stockQty === null ? "" : String(item.stockQty),
        String(item.minStock ?? defaultMinStock),
        item.supplier?.name ?? "",
        Number(item.price).toFixed(2),
        ...(isAdmin
          ? [
              item.costPrice ? Number(item.costPrice).toFixed(2) : "",
              item.costPrice && item.stockQty !== null
                ? (Number(item.costPrice) * item.stockQty).toFixed(2)
                : "",
            ]
          : []),
      ]),
    ]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Inventario</h1>
          <p className="mt-1 text-sm text-text-muted">
            Cantidades, productos por reponer e historial de entradas y salidas.
          </p>
        </div>
        <Link
          href="/admin/avisos"
          className="text-xs font-medium text-accent hover:underline"
        >
          Stock mínimo general: {defaultMinStock} uds. →
        </Link>
      </div>

      {error && (
        <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["agotado", "Agotados", "text-red-700"],
            ["bajo", "Stock bajo", "text-amber-700"],
            ["ok", "Con stock", "text-green-700"],
            ["sin-control", "Sin stock registrado", "text-text-muted"],
          ] as const
        ).map(([key, label, color]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab("stock");
              setFilter(key);
            }}
            aria-pressed={tab === "stock" && filter === key}
            className={`border bg-bg p-4 text-left transition hover:border-accent ${
              tab === "stock" && filter === key ? "border-accent" : "border-border"
            }`}
          >
            <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{label}</p>
            <p className={`mt-1 font-display text-2xl font-bold ${color}`}>{ready ? counts[key] : "—"}</p>
          </button>
        ))}
      </div>
      {isAdmin && ready && (
        <p className="mt-2 font-mono text-[11px] text-text-muted">
          Valor del stock a precio de costo: S/ {stockValue.toFixed(2)} (solo productos con costo y cantidad).
        </p>
      )}
      {ready && untracked > 0 && (
        <p className="mt-4 border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
          <b>{untracked} {untracked === 1 ? "producto aún no tiene" : "productos aún no tienen"} stock registrado.</b>{" "}
          Pulsa <b>«+ Registrar stock»</b> y escribe cuántas unidades tienes: desde ese momento
          cada venta las descuenta y el panel te avisa antes de que se agoten.
        </p>
      )}

      <div className="mt-6 flex gap-1 border-b border-border">
        {(
          [
            ["stock", "Stock por producto"],
            ["movimientos", "Historial de movimientos"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              if (key === "stock") setHistoryFor("");
            }}
            aria-pressed={tab === key}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${
              tab === key ? "border-accent text-accent" : "border-transparent text-text-muted hover:text-text"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "movimientos" ? (
        <MovementsTab productId={historyFor} items={items} onClear={() => setHistoryFor("")} />
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre o SKU…"
              className={`${inputClass} w-full max-w-xs`}
            />
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filtrar por stock" className={inputClass}>
              {FILTERS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)} aria-label="Filtrar por proveedor" className={inputClass}>
              <option value="">Todos los proveedores</option>
              {suppliers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={exportStock}
              disabled={visible.length === 0}
              className="ml-auto inline-flex items-center gap-1.5 border border-border px-3 py-2 text-xs font-medium transition hover:border-accent hover:text-accent disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Exportar a Excel
            </button>
          </div>

          <div className="mt-4 overflow-x-auto border border-border bg-bg">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Mínimo</th>
                  <th className="hidden px-4 py-3 md:table-cell">Proveedor</th>
                  <th className="px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {!ready && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-text-muted">Cargando…</td>
                  </tr>
                )}
                {ready && visible.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-text-muted">
                      {filter === "alertas" ? "Nada por reponer. 👍" : "Ningún producto coincide."}
                    </td>
                  </tr>
                )}
                {visible.map(({ item, level }) => (
                  <StockRow
                    key={item.id}
                    item={item}
                    level={level}
                    defaultMin={defaultMinStock}
                    onHistory={() => {
                      setHistoryFor(item.id);
                      setTab("movimientos");
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 font-mono text-[11px] text-text-muted">
            «Entrada» suma unidades (compras). «Conteo» deja la cantidad que contaste
            en físico. Cada venta descuenta sola y un pedido rechazado devuelve sus unidades.
          </p>
        </>
      )}
    </div>
  );
}

function StockRow({
  item,
  level,
  defaultMin,
  onHistory,
}: {
  item: InventoryItem;
  level: StockLevel;
  defaultMin: number;
  onHistory: () => void;
}) {
  const [mode, setMode] = useState<"ENTRADA" | "AJUSTE" | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function open(next: "ENTRADA" | "AJUSTE") {
    setMode(mode === next ? null : next);
    setQty(next === "AJUSTE" && item.stockQty !== null ? String(item.stockQty) : "");
    setNote("");
    setError("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(qty);
    if (!Number.isInteger(n) || n < (mode === "ENTRADA" ? 1 : 0)) {
      setError(mode === "ENTRADA" ? "Ingresa cuántas unidades entran (1 o más)." : "Ingresa la cantidad contada (0 o más).");
      return;
    }
    setBusy(true);
    const res = await addStockMovement(item.id, mode!, n, note);
    setBusy(false);
    if (res.ok) setMode(null);
    else setError(res.error ?? "No se pudo guardar.");
  }

  const action = "inline-flex items-center gap-1 border border-border px-2 py-1 text-xs font-medium transition hover:border-accent hover:text-accent";

  return (
    <>
      <tr className="border-b border-border last:border-0">
        <td className="px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="hidden h-10 w-10 shrink-0 overflow-hidden border border-border bg-surface sm:block">
              <ProductImage src={assetUrl(item.images[0]?.url)} alt={item.name} />
            </div>
            <div className="min-w-0">
              <Link href={`/admin/productos/${item.slug}/editar`} className="line-clamp-2 font-medium hover:text-accent">
                {item.name}
              </Link>
              <p className="select-text font-mono text-[11px] text-text-muted">SKU {item.sku}</p>
            </div>
          </div>
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {item.stockQty === null ? (
              // Sin unidades registradas: el botón abre el conteo para ponerlas
              <button
                type="button"
                onClick={() => open("AJUSTE")}
                className="border border-dashed border-accent px-2 py-1 text-xs font-medium text-accent transition hover:bg-accent/5"
              >
                + Registrar stock
              </button>
            ) : (
              <span className="min-w-8 font-display text-lg font-bold tabular-nums">
                {item.stockQty}
              </span>
            )}
            {level !== "sin-control" && (
              <span className={`px-2 py-0.5 text-[11px] font-medium ${LEVEL_STYLE[level]}`}>
                {STOCK_LEVEL_LABEL[level]}
              </span>
            )}
          </div>
        </td>
        <td className="hidden px-4 py-3 font-mono text-xs text-text-muted tabular-nums sm:table-cell">
          {item.minStock ?? defaultMin}
          {item.minStock === null && " (general)"}
        </td>
        <td className="hidden px-4 py-3 text-xs text-text-muted md:table-cell">{item.supplier?.name ?? "—"}</td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {/* En celular solo el ícono: el nombre va en aria-label y title */}
            <button type="button" onClick={() => open("ENTRADA")} aria-pressed={mode === "ENTRADA"} aria-label="Entrada" title="Entrada: suma unidades" className={action}>
              <PackagePlus className="h-3.5 w-3.5" strokeWidth={1.75} /> <span className="hidden sm:inline">Entrada</span>
            </button>
            <button type="button" onClick={() => open("AJUSTE")} aria-pressed={mode === "AJUSTE"} aria-label="Conteo" title="Conteo físico: deja la cantidad contada" className={action}>
              <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} /> <span className="hidden sm:inline">Conteo</span>
            </button>
            <button type="button" onClick={onHistory} aria-label="Historial" title="Historial de movimientos" className={action}>
              <History className="h-3.5 w-3.5" strokeWidth={1.75} /> <span className="hidden sm:inline">Historial</span>
            </button>
          </div>
        </td>
      </tr>
      {mode && (
        <tr className="border-b border-border bg-surface">
          <td colSpan={5} className="px-4 py-3">
            <form onSubmit={save} className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-text-muted">
                {mode === "ENTRADA" ? "Unidades que entran" : "Unidades contadas"}
                <input
                  type="number"
                  min={mode === "ENTRADA" ? 1 : 0}
                  step={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  autoFocus
                  className={`${inputClass} mt-1 block w-32`}
                />
              </label>
              <label className="min-w-48 flex-1 text-xs text-text-muted">
                Nota (opcional)
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder={mode === "ENTRADA" ? "Ej: compra a proveedor, factura 123" : "Ej: inventario de fin de mes, merma"}
                  className={`${inputClass} mt-1 block w-full`}
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
              >
                {busy ? "Guardando…" : "Guardar"}
              </button>
              <button type="button" onClick={() => setMode(null)} className="px-2 py-2 text-sm text-text-muted hover:text-text">
                Cancelar
              </button>
              {mode === "AJUSTE" && item.stockQty !== null && qty !== "" && Number(qty) !== item.stockQty && (
                <p className="w-full font-mono text-[11px] text-text-muted">
                  Diferencia con el sistema: {Number(qty) - item.stockQty > 0 ? "+" : ""}
                  {Number(qty) - item.stockQty} uds.
                </p>
              )}
              {error && <p className="w-full text-xs text-red-600" role="alert">{error}</p>}
            </form>
          </td>
        </tr>
      )}
    </>
  );
}

const MOVEMENT_STYLE: Record<MovementType, string> = {
  ENTRADA: "bg-green-50 text-green-700",
  VENTA: "bg-accent/10 text-accent",
  DEVOLUCION: "bg-amber-50 text-amber-800",
  AJUSTE: "bg-surface text-text-muted",
};

function MovementsTab({
  productId,
  items,
  onClear,
}: {
  productId: string;
  items: InventoryItem[];
  onClear: () => void;
}) {
  const [movements, setMovements] = useState<Movement[] | null>(null);
  const [error, setError] = useState("");
  const [type, setType] = useState<MovementType | "">("");
  const [query, setQuery] = useState("");

  // Se vuelve a pedir al cambiar de producto o al registrar un movimiento
  const reloadKey = `${productId}|${items.map((i) => i.stockQty).join(",")}`;
  useEffect(() => {
    let alive = true;
    listMovements(productId || undefined).then(
      (list) => alive && setMovements(list),
      (e: unknown) => alive && setError(errorText(e, "No se pudo cargar el historial.")),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reloadKey resume productId e items
  }, [reloadKey]);

  const product = items.find((i) => i.id === productId);
  const q = query.trim().toLowerCase();
  const visible = (movements ?? []).filter(
    (m) =>
      (!type || m.type === type) &&
      (!q ||
        m.product.name.toLowerCase().includes(q) ||
        m.product.sku.toLowerCase().includes(q) ||
        (m.orderNumber ?? "").toLowerCase().includes(q)),
  );

  function exportMovements() {
    downloadCsv(`movimientos-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Fecha", "SKU", "Producto", "Tipo", "Cantidad", "Stock resultante", "Pedido", "Usuario", "Nota"],
      ...visible.map((m) => [
        formatDate(m.createdAt),
        m.product.sku,
        m.product.name,
        MOVEMENT_LABEL[m.type],
        String(m.quantity),
        String(m.stockAfter),
        m.orderNumber ?? "",
        m.userName ?? "",
        m.note ?? "",
      ]),
    ]);
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {product ? (
          <span className="inline-flex items-center gap-2 border border-accent bg-accent/5 px-3 py-2 text-sm">
            Solo: <b>{product.name}</b>
            <button type="button" onClick={onClear} className="text-xs text-accent hover:underline">
              ver todos
            </button>
          </span>
        ) : (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto, SKU o pedido…"
            className={`${inputClass} w-full max-w-xs`}
          />
        )}
        <select value={type} onChange={(e) => setType(e.target.value as MovementType | "")} aria-label="Filtrar por tipo" className={inputClass}>
          <option value="">Todos los tipos</option>
          {(Object.keys(MOVEMENT_LABEL) as MovementType[]).map((t) => (
            <option key={t} value={t}>
              {MOVEMENT_LABEL[t]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={exportMovements}
          disabled={visible.length === 0}
          className="ml-auto inline-flex items-center gap-1.5 border border-border px-3 py-2 text-xs font-medium transition hover:border-accent hover:text-accent disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          Exportar a Excel
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-4 overflow-x-auto border border-border bg-bg">
        <table className="w-full min-w-180 text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <th className="px-4 py-3">Fecha</th>
              <th className="px-4 py-3">Producto</th>
              <th className="px-4 py-3">Movimiento</th>
              <th className="px-4 py-3 text-right">Cant.</th>
              <th className="px-4 py-3 text-right">Queda</th>
              <th className="px-4 py-3">Detalle</th>
            </tr>
          </thead>
          <tbody>
            {!movements && !error && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-muted">Cargando…</td>
              </tr>
            )}
            {movements && visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-muted">
                  Sin movimientos todavía. Aparecen al registrar entradas, conteos o ventas de productos con control de cantidad.
                </td>
              </tr>
            )}
            {visible.map((m) => (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-text-muted">{formatDate(m.createdAt)}</td>
                <td className="px-4 py-2.5">
                  <span className="font-medium">{m.product.name}</span>
                  <span className="block font-mono text-[11px] text-text-muted">SKU {m.product.sku}</span>
                </td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 text-[11px] font-medium ${MOVEMENT_STYLE[m.type]}`}>
                    {MOVEMENT_LABEL[m.type]}
                  </span>
                </td>
                <td className={`px-4 py-2.5 text-right font-medium tabular-nums ${m.quantity < 0 ? "text-red-700" : "text-green-700"}`}>
                  {m.quantity > 0 ? "+" : ""}
                  {m.quantity}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{m.stockAfter}</td>
                <td className="px-4 py-2.5 text-xs text-text-muted">
                  {m.orderNumber && (
                    <Link href={`/admin/pedidos?pedido=${m.orderNumber}`} className="mr-1 font-mono text-accent hover:underline">
                      {m.orderNumber}
                    </Link>
                  )}
                  {m.note}
                  {m.userName && <span className="block">por {m.userName}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {movements && movements.length >= 500 && (
        <p className="mt-2 font-mono text-[11px] text-text-muted">Se muestran los últimos 500 movimientos.</p>
      )}
    </>
  );
}
