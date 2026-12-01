"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download, Minus } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  errorText,
  getProductsReport,
  getSalesReport,
  type DateRange,
  type ProductReportRow,
  type SalesReport,
} from "@/lib/admin-team";

// ---------- Fechas (días de Perú como "YYYY-MM-DD") ----------

const todayLima = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
};
const monthStart = (day: string, offset = 0) => {
  const d = toDate(day);
  return toDay(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1)));
};
const monthEnd = (day: string) => addDays(monthStart(day, 1), -1);
const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000);
const minDay = (a: string, b: string) => (a < b ? a : b);

type PresetKey = "7d" | "30d" | "mes" | "mes-pasado" | "anio" | "personalizado";
type Period = { range: DateRange; compare: DateRange; vs: string };
type Report = Period & { sales: SalesReport; products: ProductReportRow[] };

/** Qué le falta al rango escrito a mano ("" si ya se puede calcular). */
function customProblem({ from, to }: DateRange) {
  // Mientras se escribe llegan fechas vacías o años a medias ("0002-11-15")
  const complete = /^20\d{2}-\d{2}-\d{2}$/;
  if (!complete.test(from) || !complete.test(to)) return "Completa ambas fechas.";
  if (from > to) return "La fecha inicial no puede ser posterior a la final.";
  if (daysBetween(from, to) >= 3 * 366) return "El rango máximo es de 3 años.";
  return "";
}

/** Periodo y con qué se compara (el equivalente anterior). */
function presetRanges(key: PresetKey, custom: DateRange): Period {
  const today = todayLima();
  const previousOf = (r: DateRange) => {
    const len = daysBetween(r.from, r.to) + 1;
    return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
  };
  switch (key) {
    case "7d":
    case "30d": {
      const range = { from: addDays(today, key === "7d" ? -6 : -29), to: today };
      return { range, compare: previousOf(range), vs: key === "7d" ? "vs 7 días anteriores" : "vs 30 días anteriores" };
    }
    case "mes": {
      const from = monthStart(today);
      const prevFrom = monthStart(today, -1);
      const day = daysBetween(from, today);
      return {
        range: { from, to: today },
        compare: { from: prevFrom, to: minDay(addDays(prevFrom, day), monthEnd(prevFrom)) },
        vs: "vs mismo tramo del mes pasado",
      };
    }
    case "mes-pasado": {
      const from = monthStart(today, -1);
      const prev = monthStart(today, -2);
      return { range: { from, to: monthEnd(from) }, compare: { from: prev, to: monthEnd(prev) }, vs: "vs el mes anterior" };
    }
    case "anio": {
      const year = Number(today.slice(0, 4));
      return {
        range: { from: `${year}-01-01`, to: today },
        compare: { from: `${year - 1}-01-01`, to: `${year - 1}${today.slice(4)}` },
        vs: "vs mismo tramo del año pasado",
      };
    }
    default:
      return { range: custom, compare: previousOf(custom), vs: "vs periodo anterior de igual duración" };
  }
}

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: "7d", label: "Últimos 7 días" },
  { key: "30d", label: "Últimos 30 días" },
  { key: "mes", label: "Este mes" },
  { key: "mes-pasado", label: "Mes pasado" },
  { key: "anio", label: "Este año" },
  { key: "personalizado", label: "Personalizado" },
];

const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dayLabel = (day: string, unit: "day" | "month") => {
  const [y, m, d] = day.split("-").map(Number);
  return unit === "month" ? `${MONTHS[m - 1]} ${y}` : `${d} ${MONTHS[m - 1]}`;
};

/** Todos los días (o meses) del rango, para que los días sin ventas cuenten como 0. */
function buckets(range: DateRange, unit: "day" | "month") {
  const out: string[] = [];
  let cur = unit === "month" ? monthStart(range.from) : range.from;
  while (cur <= range.to && out.length < 1200) {
    out.push(cur);
    cur = unit === "month" ? monthStart(cur, 1) : addDays(cur, 1);
  }
  return out;
}

const inputClass = "border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

export default function ReportsPage() {
  const [preset, setPreset] = useState<PresetKey>("30d");
  const [custom, setCustom] = useState<DateRange>(() => ({ from: monthStart(todayLima()), to: todayLima() }));
  // No se calcula nada con un rango incompleto o al revés
  const problem = preset === "personalizado" ? customProblem(custom) : "";
  const wanted = problem ? null : presetRanges(preset, custom);
  // Cada reporte se guarda con sus fechas: se dibuja siempre con las suyas
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const period = wanted ?? report;

  const key = wanted ? `${wanted.range.from}|${wanted.range.to}|${wanted.compare.from}|${wanted.compare.to}` : "";
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- indicador de carga al cambiar el periodo
    setLoading(true);
    Promise.all([getSalesReport(wanted.range, wanted.compare), getProductsReport(wanted.range)]).then(
      ([sales, products]) => {
        if (!alive) return;
        setReport({ ...wanted, sales, products });
        setError("");
        setLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setError(errorText(e, "No se pudo cargar el reporte."));
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` resume ambos rangos
  }, [key]);

  return (
    <div>
      <h1 className="font-display text-2xl font-bold">Reportes</h1>
      <p className="mt-1 text-sm text-text-muted">
        Ventas pagadas (pago verificado, enviado o entregado), ganancias y productos.
      </p>

      {/* Filtros: una fila, arriba de todo lo que afectan */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPreset(p.key)}
            aria-pressed={preset === p.key}
            className={`border px-3 py-1.5 text-xs font-medium transition ${
              preset === p.key ? "border-accent bg-accent/10 text-accent" : "border-border text-text-muted hover:text-text"
            }`}
          >
            {p.label}
          </button>
        ))}
        {preset === "personalizado" && (
          <span className="flex items-center gap-2 text-xs text-text-muted">
            <input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} aria-label="Desde" className={inputClass} />
            a
            <input type="date" value={custom.to} min={custom.from} max={todayLima()} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} aria-label="Hasta" className={inputClass} />
          </span>
        )}
      </div>
      {problem && (
        <p role="status" className="mt-2 text-xs font-medium text-amber-700">
          {problem}
          {report && " Mientras tanto, abajo sigue el último reporte."}
        </p>
      )}
      {period && (
        <p className="mt-2 font-mono text-[11px] text-text-muted">
          {dayLabel(period.range.from, "day")} – {dayLabel(period.range.to, "day")} {period.range.to.slice(0, 4)} · {period.vs} ({dayLabel(period.compare.from, "day")} – {dayLabel(period.compare.to, "day")} {period.compare.to.slice(0, 4)})
        </p>
      )}

      {error && <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {!report && !error && !problem && <p className="mt-6 font-mono text-sm text-text-muted">Cargando…</p>}

      {report && (
        // Al cambiar de periodo se mantiene lo anterior, atenuado, hasta que llega lo nuevo
        <div className={`transition-opacity ${loading && !problem ? "opacity-60" : ""}`}>
          <Kpis sales={report.sales} />
          <SalesChart sales={report.sales} range={report.range} compare={report.compare} />
          <ProductsTable rows={report.products} range={report.range} />
        </div>
      )}
    </div>
  );
}

// ---------- Indicadores ----------

function Delta({ now, before, upIsGood = true }: { now: number; before: number; upIsGood?: boolean }) {
  if (before === 0) {
    return <span className="text-[11px] text-text-muted">{now > 0 ? "Sin ventas el periodo anterior" : "—"}</span>;
  }
  const pct = Math.round(((now - before) / before) * 100);
  const Icon = pct > 0 ? ArrowUpRight : pct < 0 ? ArrowDownRight : Minus;
  const good = pct === 0 ? null : (pct > 0) === upIsGood;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${good === null ? "text-text-muted" : good ? "text-green-700" : "text-red-700"}`}>
      <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
      {pct > 0 ? "+" : ""}
      {pct}% vs anterior
    </span>
  );
}

function Kpis({ sales }: { sales: SalesReport }) {
  const { current: c, previous: p } = sales;
  const ticket = (t: SalesReport["current"]) => (t.orders ? t.revenue / t.orders : 0);
  const margin = c.costedRevenue ? Math.round((c.profit / c.costedRevenue) * 100) : null;
  const coverage = c.revenue ? Math.round((c.costedRevenue / c.revenue) * 100) : 0;

  const tiles = [
    { label: "Ventas", value: soles(c.revenue), now: c.revenue, before: p.revenue },
    { label: "Pedidos pagados", value: String(c.orders), now: c.orders, before: p.orders },
    { label: "Ticket promedio", value: soles(ticket(c)), now: ticket(c), before: ticket(p) },
    { label: "Unidades vendidas", value: String(c.units), now: c.units, before: p.units },
    { label: "Ganancia", value: soles(c.profit), now: c.profit, before: p.profit },
  ];

  return (
    <>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="border border-border bg-bg p-4">
            <p className="text-xs text-text-muted">{t.label}</p>
            <p className="mt-1 font-display text-xl font-bold">{t.value}</p>
            <Delta now={t.now} before={t.before} />
          </div>
        ))}
      </div>
      <p className="mt-2 font-mono text-[11px] text-text-muted">
        {c.revenue === 0
          ? "Sin ventas pagadas en este periodo."
          : margin === null
            ? "Para ver la ganancia, registra el costo de tus productos en su ficha."
            : `Margen ${margin}% · calculado sobre el ${coverage}% de las ventas (productos con costo registrado).`}
      </p>
    </>
  );
}

// ---------- Gráfico: este periodo vs el anterior ----------

const CURRENT = "#1554b3"; // azul de la marca: el periodo que importa
const PREVIOUS = "#7c8696"; // gris: contexto (validado: contraste 3:1 y separable)
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";
const INK_MUTED = "#5b6472";

function niceMax(v: number) {
  if (v <= 0) return 100;
  const mag = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((n) => n >= v)!;
}
const tickLabel = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString("es-PE"));

function SalesChart({ sales, range, compare }: { sales: SalesReport; range: DateRange; compare: DateRange }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [pointed, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const unit = sales.unit;
  const xsNow = buckets(range, unit);
  const xsBefore = buckets(compare, unit);
  const byNow = new Map(sales.current.series.map((s) => [s.bucket, s.revenue]));
  const byBefore = new Map(sales.previous.series.map((s) => [s.bucket, s.revenue]));
  const now = xsNow.map((b) => byNow.get(b) ?? 0);
  const before = xsNow.map((_, i) => (xsBefore[i] ? (byBefore.get(xsBefore[i]) ?? 0) : null));

  const H = 220, top = 12, bottom = 26, left = 52, right = 12;
  const plotW = width - left - right, plotH = H - top - bottom;
  const max = niceMax(Math.max(...now, ...before.map((v) => v ?? 0)));
  const n = xsNow.length;
  // Si llega un periodo más corto con el mouse encima, ese día ya no existe
  const hover = pointed !== null && pointed < n ? pointed : null;
  const x = (i: number) => left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const path = (vals: (number | null)[]) =>
    vals.map((v, i) => (v === null ? "" : `${i === 0 || vals[i - 1] === null ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join("");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const xLabels = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];

  function pick(clientX: number) {
    const rect = box.current!.getBoundingClientRect();
    // La tienda usa `zoom: 0.9` en pantallas grandes (globals.css): el mouse
    // llega en píxeles de pantalla y el gráfico se dibuja en píxeles internos.
    const scale = rect.width / width || 1;
    const rel = (clientX - rect.left) / scale - left;
    setHover(Math.min(n - 1, Math.max(0, Math.round(n === 1 ? 0 : (rel / plotW) * (n - 1)))));
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
    else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, Math.min(h ?? n, n) - 1));
    else return;
    e.preventDefault();
  }

  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover) - 90, 0), width - 180);

  return (
    <section className="mt-6 border border-border bg-bg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold">Ventas {unit === "month" ? "por mes" : "por día"}</h2>
        {/* Leyenda: la clave es un trazo, como las líneas */}
        <div className="flex items-center gap-4 text-xs text-text-muted">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: CURRENT }} /> Este periodo</span>
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: PREVIOUS }} /> Periodo anterior</span>
        </div>
      </div>

      <div
        ref={box}
        className="relative mt-3 outline-none focus-visible:ring-2 focus-visible:ring-accent"
        tabIndex={0}
        role="img"
        aria-label={`Ventas de este periodo ${soles(sales.current.revenue)} frente a ${soles(sales.previous.revenue)} del periodo anterior. Usa las flechas para recorrer los ${unit === "month" ? "meses" : "días"}.`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <svg width={width} height={H} className="block" aria-hidden>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={INK_MUTED} style={{ fontVariantNumeric: "tabular-nums" }}>
                {tickLabel(t)}
              </text>
            </g>
          ))}
          {xLabels.map((i) => (
            <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} fontSize={11} fill={INK_MUTED}>
              {dayLabel(xsNow[i], unit)}
            </text>
          ))}
          <path d={path(before)} fill="none" stroke={PREVIOUS} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <path d={`${path(now)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={CURRENT} opacity={0.1} />
          <path d={path(now)} fill="none" stroke={CURRENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {/* Valor al final de la línea principal */}
          <circle cx={x(n - 1)} cy={y(now[n - 1])} r={4} fill={CURRENT} stroke="#fff" strokeWidth={2} />
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + plotH} stroke={AXIS} strokeWidth={1} />
              {before[hover] !== null && <circle cx={x(hover)} cy={y(before[hover]!)} r={4} fill={PREVIOUS} stroke="#fff" strokeWidth={2} />}
              <circle cx={x(hover)} cy={y(now[hover])} r={4} fill={CURRENT} stroke="#fff" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-0 w-45 border border-border bg-bg p-2 text-xs shadow-md" style={{ left: tipLeft }}>
            <div className="flex items-center gap-2">
              <span className="h-0.5 w-3 rounded" style={{ background: CURRENT }} />
              <b className="tabular-nums">{soles(now[hover])}</b>
              <span className="text-text-muted">{dayLabel(xsNow[hover], unit)}</span>
            </div>
            {before[hover] !== null && (
              <div className="mt-1 flex items-center gap-2">
                <span className="h-0.5 w-3 rounded" style={{ background: PREVIOUS }} />
                <b className="tabular-nums">{soles(before[hover]!)}</b>
                <span className="text-text-muted">{dayLabel(xsBefore[hover], unit)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-accent">Ver como tabla</summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-text-muted">
                <th className="py-1 pr-3 font-medium">{unit === "month" ? "Mes" : "Día"}</th>
                <th className="py-1 pr-3 text-right font-medium">Este periodo</th>
                <th className="py-1 pr-3 font-medium">Anterior</th>
                <th className="py-1 text-right font-medium">Ventas anterior</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {xsNow.map((b, i) => (
                <tr key={b} className="border-t border-border">
                  <td className="py-1 pr-3">{dayLabel(b, unit)}</td>
                  <td className="py-1 pr-3 text-right">{soles(now[i])}</td>
                  <td className="py-1 pr-3 text-text-muted">{xsBefore[i] ? dayLabel(xsBefore[i], unit) : "—"}</td>
                  <td className="py-1 text-right">{before[i] === null ? "—" : soles(before[i]!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

// ---------- Productos ----------

type Tab = "vendidos" | "rentables" | "rotacion" | "sin-costo";

const TABS: { key: Tab; label: string; help: string }[] = [
  { key: "vendidos", label: "Más vendidos", help: "Ordenados por unidades vendidas en el periodo." },
  { key: "rentables", label: "Más rentables", help: "Ordenados por ganancia (precio de venta menos costo)." },
  { key: "rotacion", label: "Baja rotación", help: "Disponibles para vender pero sin ventas en el periodo (sin contar productos creados después de su inicio). Candidatos a oferta." },
  { key: "sin-costo", label: "Sin costo registrado", help: "Se vendieron pero no tienen costo: su ganancia no se puede calcular. Complétalo en la ficha del producto." },
];

function ProductsTable({ rows, range }: { rows: ProductReportRow[]; range: DateRange }) {
  const [tab, setTab] = useState<Tab>("vendidos");
  const start = new Date(`${range.from}T00:00:00-05:00`).getTime();
  const available = (r: ProductReportRow) => r.stock !== "AGOTADO" && (r.stockQty === null || r.stockQty > 0);

  const lists: Record<Tab, ProductReportRow[]> = {
    vendidos: rows.filter((r) => r.units > 0).sort((a, b) => b.units - a.units || b.revenue - a.revenue),
    rentables: rows.filter((r) => r.units > 0 && r.costPrice !== null).sort((a, b) => b.profit - a.profit),
    rotacion: rows
      .filter((r) => r.units === 0 && available(r) && new Date(r.createdAt).getTime() < start)
      .sort((a, b) => (a.lastSaleAt ?? "").localeCompare(b.lastSaleAt ?? "")),
    "sin-costo": rows.filter((r) => r.units > 0 && (r.missingCost || r.costPrice === null)),
  };
  const list = lists[tab];
  const margin = (r: ProductReportRow) => (r.revenue && !r.missingCost ? `${Math.round((r.profit / r.revenue) * 100)}%` : "—");
  const lastSale = (r: ProductReportRow) =>
    r.lastSaleAt ? new Date(r.lastSaleAt).toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "short", year: "numeric" }) : "Nunca";

  function exportRows() {
    downloadCsv(`reporte-${tab}-${range.from}-a-${range.to}.csv`, [
      ["SKU", "Producto", "Unidades", "Ventas (S/)", "Ganancia (S/)", "Margen", "Stock", "Última venta"],
      ...list.map((r) => [
        r.sku,
        r.name,
        String(r.units),
        r.revenue.toFixed(2),
        r.missingCost || r.costPrice === null ? "" : r.profit.toFixed(2),
        margin(r),
        r.stockQty === null ? "" : String(r.stockQty),
        lastSale(r),
      ]),
    ]);
  }

  return (
    <section className="mt-6 border border-border bg-bg">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 pt-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            aria-pressed={tab === t.key}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${
              tab === t.key ? "border-accent text-accent" : "border-transparent text-text-muted hover:text-text"
            }`}
          >
            {t.label} ({lists[t.key].length})
          </button>
        ))}
        <button
          type="button"
          onClick={exportRows}
          disabled={!list.length}
          className="mb-2 ml-auto inline-flex items-center gap-1.5 border border-border px-3 py-1.5 text-xs font-medium transition hover:border-accent hover:text-accent disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          Exportar a Excel
        </button>
      </div>
      <p className="px-4 pt-3 text-xs text-text-muted">{TABS.find((t) => t.key === tab)!.help}</p>
      <div className="overflow-x-auto p-4 pt-2">
        <table className="w-full min-w-160 text-left text-sm">
          <thead>
            <tr className="border-b border-border font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <th className="py-2 pr-3">Producto</th>
              <th className="py-2 pr-3 text-right">Uds.</th>
              <th className="py-2 pr-3 text-right">Ventas</th>
              <th className="py-2 pr-3 text-right">Ganancia</th>
              <th className="py-2 pr-3 text-right">Margen</th>
              <th className="py-2 pr-3 text-right">Stock</th>
              <th className="py-2">Última venta</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {!list.length && (
              <tr><td colSpan={7} className="py-6 text-center text-text-muted">Nada en esta lista para el periodo.</td></tr>
            )}
            {list.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b border-border last:border-0">
                <td className="py-2 pr-3">
                  <span className="font-medium">{r.name}</span>
                  <span className="block font-mono text-[11px] text-text-muted">SKU {r.sku}</span>
                </td>
                <td className="py-2 pr-3 text-right">{r.units}</td>
                <td className="py-2 pr-3 text-right">{soles(r.revenue)}</td>
                <td className="py-2 pr-3 text-right">{r.missingCost || r.costPrice === null ? "—" : soles(r.profit)}</td>
                <td className="py-2 pr-3 text-right">{margin(r)}</td>
                <td className="py-2 pr-3 text-right">{r.stockQty ?? "—"}</td>
                <td className="py-2 text-xs text-text-muted">{lastSale(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length > 100 && (
          <p className="mt-2 font-mono text-[11px] text-text-muted">Se muestran 100 de {list.length}. Exporta para ver todos.</p>
        )}
      </div>
    </section>
  );
}
