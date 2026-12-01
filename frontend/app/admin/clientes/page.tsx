"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Download, MessageCircle } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { useAdminOrders, type AdminOrder, type OrderStatus } from "@/lib/admin-store";

// Cuenta como compra cuando el pago ya se confirmó
const PAID = new Set<OrderStatus>(["PAGO_VERIFICADO", "ENVIADO", "ENTREGADO"]);

const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDIENTE_VERIFICACION: "Pendiente",
  PAGO_VERIFICADO: "Pago verificado",
  RECHAZADO: "Rechazado",
  ENVIADO: "Enviado",
  ENTREGADO: "Entregado",
};

type Customer = {
  key: string;
  name: string;
  phone: string;
  district: string | null;
  orders: AdminOrder[]; // del más reciente al más antiguo
  paidCount: number;
  spent: number;
  firstAt: string;
  lastAt: string;
};

/** El mismo celular con o sin +51 es el mismo cliente. */
function phoneKey(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 9 ? `51${digits}` : digits;
}

function groupCustomers(orders: AdminOrder[]): Customer[] {
  const map = new Map<string, Customer>();
  for (const o of orders) {
    const key = phoneKey(o.customerPhone) || o.customerName.toLowerCase();
    let c = map.get(key);
    if (!c) {
      // Los pedidos llegan del más reciente al más antiguo: el primero da los datos actuales
      c = { key, name: o.customerName, phone: o.customerPhone, district: o.district, orders: [], paidCount: 0, spent: 0, firstAt: o.createdAt, lastAt: o.createdAt };
      map.set(key, c);
    }
    c.orders.push(o);
    c.firstAt = o.createdAt;
    if (PAID.has(o.status)) {
      c.paidCount++;
      c.spent += Number(o.total);
    }
  }
  return [...map.values()];
}

const soles = (n: number) => `S/ ${n.toFixed(2)}`;
const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "short", year: "numeric" });
const limaMonth = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit" }).format(new Date(iso));

const SORTS = {
  recientes: { label: "Más recientes", fn: (a: Customer, b: Customer) => b.lastAt.localeCompare(a.lastAt) },
  gasto: { label: "Más compras (S/)", fn: (a: Customer, b: Customer) => b.spent - a.spent },
  pedidos: { label: "Más pedidos", fn: (a: Customer, b: Customer) => b.orders.length - a.orders.length },
} as const;

const inputClass = "border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

export default function CustomersPage() {
  const { orders, ready, error } = useAdminOrders();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("recientes");
  const [open, setOpen] = useState<string | null>(null);

  const customers = useMemo(() => groupCustomers(orders), [orders]);
  const [thisMonth] = useState(() => limaMonth(new Date().toISOString()));
  const repeat = customers.filter((c) => c.paidCount >= 2).length;
  const newThisMonth = customers.filter((c) => limaMonth(c.firstAt) === thisMonth).length;

  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const visible = customers
    .filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && c.key.includes(qDigits)),
    )
    .sort(SORTS[sort].fn);

  function exportCustomers() {
    downloadCsv(`clientes-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Cliente", "Celular", "Distrito", "Pedidos", "Pedidos pagados", "Total comprado (S/)", "Primer pedido", "Último pedido"],
      ...visible.map((c) => [
        c.name,
        c.phone.replace(/^\+/, ""),
        c.district ?? "",
        String(c.orders.length),
        String(c.paidCount),
        c.spent.toFixed(2),
        formatDay(c.firstAt),
        formatDay(c.lastAt),
      ]),
    ]);
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-bold">Clientes</h1>
      <p className="mt-1 text-sm text-text-muted">
        Se arman solos con los pedidos: un cliente es un número de celular.
      </p>
      {error && <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {(
          [
            ["Clientes", customers.length],
            ["Recurrentes (2+ compras)", repeat],
            ["Nuevos este mes", newThisMonth],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="border border-border bg-bg p-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold">{ready ? value : "—"}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre o celular…" className={`${inputClass} w-full max-w-xs`} />
        <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} aria-label="Ordenar" className={inputClass}>
          {Object.entries(SORTS).map(([key, s]) => (
            <option key={key} value={key}>{s.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={exportCustomers}
          disabled={!visible.length}
          className="ml-auto inline-flex items-center gap-1.5 border border-border px-3 py-2 text-xs font-medium transition hover:border-accent hover:text-accent disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          Exportar a Excel
        </button>
      </div>

      <div className="mt-4 overflow-x-auto border border-border bg-bg">
        <table className="w-full min-w-160 text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3 text-right">Pedidos</th>
              <th className="px-4 py-3 text-right">Comprado</th>
              <th className="px-4 py-3">Último pedido</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {!ready && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-text-muted">Cargando…</td></tr>
            )}
            {ready && !visible.length && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-text-muted">{customers.length ? "Ningún cliente coincide." : "Aún no hay pedidos."}</td></tr>
            )}
            {visible.map((c) => {
              const wa = c.key.length >= 8 ? `https://wa.me/${c.key}` : null;
              const isOpen = open === c.key;
              return (
                <Fragment key={c.key}>
                  <tr className="border-b border-border">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => setOpen(isOpen ? null : c.key)} aria-expanded={isOpen} className="text-left">
                        <span className="font-medium hover:text-accent">{c.name}</span>
                        {c.paidCount >= 2 && <span className="ml-2 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">Recurrente</span>}
                        <span className="block select-text text-xs text-text-muted">
                          {c.phone}{c.district ? ` · ${c.district}` : ""}
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {c.orders.length}
                      {c.paidCount !== c.orders.length && <span className="block text-[11px] text-text-muted">{c.paidCount} pagados</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{soles(c.spent)}</td>
                    <td className="px-4 py-3 text-xs text-text-muted">{formatDay(c.lastAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {wa && (
                          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${c.name}`} className="border border-border p-1.5 text-text-muted transition hover:border-accent hover:text-accent">
                            <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                          </a>
                        )}
                        <button type="button" onClick={() => setOpen(isOpen ? null : c.key)} className="border border-border px-2.5 py-1 text-xs font-medium transition hover:border-accent hover:text-accent">
                          {isOpen ? "Ocultar" : "Historial"}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-border bg-surface">
                      <td colSpan={5} className="px-4 py-3">
                        <ul className="space-y-2">
                          {c.orders.map((o) => (
                            <li key={o.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
                              <Link href={`/admin/pedidos?pedido=${o.orderNumber}`} className="font-mono font-medium text-accent hover:underline">{o.orderNumber}</Link>
                              <span className="text-text-muted">{formatDay(o.createdAt)}</span>
                              <span className="text-text-muted">{STATUS_LABEL[o.status]}</span>
                              <span className="min-w-0 flex-1 truncate">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                              <span className="font-medium tabular-nums">{soles(Number(o.total))}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
