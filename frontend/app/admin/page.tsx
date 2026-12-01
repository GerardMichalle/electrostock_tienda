"use client";

import { useState } from "react";
import Link from "next/link";
import {
  stockLevel,
  useProducts,
  useCategories,
  useAdminOrders,
  useInventory,
  type AdminOrder,
} from "@/lib/admin-store";

// Un pedido cuenta como venta cuando ya se confirmó el pago
const SOLD = new Set<AdminOrder["status"]>(["PAGO_VERIFICADO", "ENVIADO", "ENTREGADO"]);

/** "2026-11-27" en hora de Perú. */
const limaDay = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(date);

const soles = (value: number) => `S/ ${value.toFixed(2)}`;

function salesSummary(orders: AdminOrder[], today: string) {
  const sold = orders.filter((o) => SOLD.has(o.status));
  const total = (list: AdminOrder[]) => list.reduce((sum, o) => sum + Number(o.total), 0);
  const ofToday = sold.filter((o) => limaDay(new Date(o.createdAt)) === today);
  const ofMonth = sold.filter((o) =>
    limaDay(new Date(o.createdAt)).startsWith(today.slice(0, 7)),
  );

  const units = new Map<string, number>();
  for (const order of sold) {
    for (const item of order.items) {
      units.set(item.name, (units.get(item.name) ?? 0) + item.qty);
    }
  }

  return {
    today: { count: ofToday.length, total: total(ofToday) },
    month: { count: ofMonth.length, total: total(ofMonth) },
    all: { count: sold.length, total: total(sold) },
    top: [...units].sort((a, b) => b[1] - a[1]).slice(0, 5),
  };
}

/** Productos agotados o en su stock mínimo, lo más urgente primero. */
function StockAlerts() {
  const { items, defaultMinStock, ready } = useInventory();
  if (!ready) return null;
  const alerts = items
    .map((item) => ({ item, level: stockLevel(item, defaultMinStock) }))
    .filter(({ level }) => level === "agotado" || level === "bajo")
    .sort((a, b) => (a.item.stockQty ?? 0) - (b.item.stockQty ?? 0));
  const tracked = items.some((i) => i.stockQty !== null);

  return (
    <div
      className={`mt-4 border bg-bg p-4 ${alerts.length ? "border-red-200" : "border-border"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
          Por reponer {alerts.length > 0 && `(${alerts.length})`}
        </p>
        <Link
          href="/admin/inventario?filtro=alertas"
          className="text-xs font-medium text-accent hover:underline"
        >
          Ver inventario →
        </Link>
      </div>
      {alerts.length === 0 ? (
        <p className="mt-2 text-sm text-text-muted">
          {tracked
            ? "Todo con stock suficiente."
            : "Registra las unidades de tus productos (en su ficha o en Inventario) para que el panel te avise antes de que se agoten."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border text-sm">
          {alerts.slice(0, 5).map(({ item, level }) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 truncate">
                {item.name}{" "}
                <span className="font-mono text-[11px] text-text-muted">· {item.sku}</span>
              </span>
              <span
                className={`shrink-0 px-2 py-0.5 text-[11px] font-medium ${
                  level === "agotado" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
                }`}
              >
                {level === "agotado"
                  ? "Agotado"
                  : `Quedan ${item.stockQty} (mín. ${item.minStock ?? defaultMinStock})`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const { products, ready } = useProducts();
  const categories = useCategories();
  const { orders, ready: ordersReady } = useAdminOrders();

  const enStock = products.filter((p) => p.stock === "En stock").length;
  const agotado = products.filter((p) => p.stock === "Agotado").length;
  const bajoPedido = products.filter((p) => p.stock === "Bajo pedido").length;
  const pendingOrders = orders.filter((o) => o.status === "PENDIENTE_VERIFICACION");
  const pendientes = pendingOrders.length;
  const [today] = useState(() => limaDay(new Date()));
  const sales = salesSummary(orders, today);

  return (
    <div>
      <h1 className="font-display text-2xl font-bold">Resumen</h1>
      <p className="mt-1 text-sm text-text-muted">
        Vista general de tus ventas y tu catálogo.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {(
          [
            ["Ventas de hoy", sales.today],
            ["Ventas del mes", sales.month],
            ["Ventas totales", sales.all],
          ] as const
        ).map(([label, data]) => (
          <div key={label} className="border border-border bg-bg p-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
              {label}
            </p>
            <p className="mt-1 select-text font-display text-2xl font-bold text-accent">
              {ordersReady ? soles(data.total) : "—"}
            </p>
            <p className="font-mono text-[11px] text-text-muted">
              {ordersReady
                ? `${data.count} ${data.count === 1 ? "pedido pagado" : "pedidos pagados"}`
                : ""}
            </p>
          </div>
        ))}
      </div>

      <StockAlerts />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="border border-border bg-bg p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Últimos pendientes
          </p>
          {pendingOrders.length === 0 ? (
            <p className="mt-3 text-sm text-text-muted">No hay pedidos por verificar.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border text-sm">
              {pendingOrders.slice(0, 5).map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/admin/pedidos?pedido=${o.orderNumber}`}
                    className="flex justify-between gap-3 py-2 hover:text-accent"
                  >
                    <span className="min-w-0 truncate">
                      {o.orderNumber} · {o.customerName}
                    </span>
                    <span className="shrink-0 font-medium">{soles(Number(o.total))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border border-border bg-bg p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Productos más vendidos
          </p>
          {sales.top.length === 0 ? (
            <p className="mt-3 text-sm text-text-muted">
              Aparecerán cuando confirmes pagos.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border text-sm">
              {sales.top.map(([name, qty]) => (
                <li key={name} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{name}</span>
                  <span className="shrink-0 font-medium">{qty} uds.</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-border bg-bg p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Total productos
          </p>
          <p className="mt-1 font-display text-2xl font-bold">
            {ready ? products.length : "—"}
          </p>
        </div>
        <div className="border border-border bg-bg p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            En stock
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-accent">
            {ready ? enStock : "—"}
          </p>
        </div>
        <div className="border border-border bg-bg p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Bajo pedido
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-600">
            {ready ? bajoPedido : "—"}
          </p>
        </div>
        <div className="border border-border bg-bg p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Agotados
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-text-muted">
            {ready ? agotado : "—"}
          </p>
        </div>
      </div>

      <Link
        href="/admin/pedidos"
        className="mt-4 flex items-center justify-between border border-border bg-bg p-4 transition hover:border-accent"
      >
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Pedidos por verificar
          </p>
          <p
            className={`mt-1 font-display text-2xl font-bold ${
              pendientes > 0 ? "text-accent" : "text-text-muted"
            }`}
          >
            {ordersReady ? pendientes : "—"}
          </p>
        </div>
        <span className="text-sm font-medium text-accent">Ver pedidos →</span>
      </Link>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link
          href="/admin/productos/nuevo"
          className="border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark"
        >
          + Nuevo producto
        </Link>
        <Link
          href="/admin/productos"
          className="border border-border px-4 py-2 text-sm font-medium transition hover:border-accent hover:text-accent"
        >
          Ver todos los productos
        </Link>
      </div>

      <div className="mt-10 border border-border bg-bg p-5">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Categorías
          </p>
          <Link
            href="/admin/categorias"
            className="text-xs font-medium text-accent hover:underline"
          >
            Gestionar →
          </Link>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {categories.map((cat) => (
            <div key={cat.slug} className="border border-dashed border-border p-3">
              <p className="font-display text-sm font-semibold">{cat.name}</p>
              <p className="mt-1 font-mono text-xs text-text-muted">
                {ready
                  ? products.filter((p) => p.categorySlug === cat.slug).length
                  : "—"}{" "}
                productos
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
