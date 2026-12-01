"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  Boxes,
  ClipboardList,
  CreditCard,
  LayoutGrid,
  LogOut,
  Package,
  Percent,
  Store,
  Tags,
  Truck,
  UserCog,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  fetchOrderStats,
  refreshCatalog,
  refreshOrdersIfLoaded,
  stockLevel,
  useAdminAuth,
  useInventory,
  ROLE_LABEL,
  type OrderStats,
} from "@/lib/admin-store";
import logoMark from "@/src/img/logo-mark.png";

/** Cada cuánto el panel pregunta si entró un pedido (consulta liviana). */
const STATS_REFRESH_MS = 45_000;

type NavItem = {
  href: string;
  label: string;
  Icon: LucideIcon;
  group: "" | "Ventas" | "Catálogo" | "Ajustes";
  /** solo para el rol ADMIN (la API también lo exige) */
  adminOnly?: boolean;
};

export const navItems: NavItem[] = [
  { href: "/admin", label: "Resumen", Icon: LayoutGrid, group: "" },
  { href: "/admin/pedidos", label: "Pedidos", Icon: ClipboardList, group: "Ventas" },
  { href: "/admin/clientes", label: "Clientes", Icon: UserRound, group: "Ventas" },
  { href: "/admin/ofertas", label: "Ofertas", Icon: Percent, group: "Ventas" },
  { href: "/admin/reportes", label: "Reportes", Icon: BarChart3, group: "Ventas", adminOnly: true },
  { href: "/admin/productos", label: "Productos", Icon: Package, group: "Catálogo" },
  { href: "/admin/inventario", label: "Inventario", Icon: Boxes, group: "Catálogo" },
  { href: "/admin/categorias", label: "Categorías", Icon: Tags, group: "Catálogo" },
  { href: "/admin/proveedores", label: "Proveedores", Icon: Truck, group: "Catálogo" },
  { href: "/admin/configuracion", label: "Pagos", Icon: CreditCard, group: "Ajustes", adminOnly: true },
  { href: "/admin/avisos", label: "Alertas", Icon: Bell, group: "Ajustes", adminOnly: true },
  { href: "/admin/usuarios", label: "Usuarios", Icon: Users, group: "Ajustes", adminOnly: true },
  { href: "/admin/cuenta", label: "Mi cuenta", Icon: UserCog, group: "Ajustes" },
];

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

type NewOrder = NonNullable<OrderStats["latest"]>;

/**
 * Pregunta cada cierto tiempo por los pedidos pendientes. Si entró uno nuevo,
 * actualiza las listas abiertas y lo devuelve para mostrar el aviso.
 */
function useOrderWatcher() {
  const [pending, setPending] = useState(0);
  const [incoming, setIncoming] = useState<NewOrder | null>(null);
  const lastId = useRef<string | null | undefined>(undefined); // undefined = aún no se consultó

  useEffect(() => {
    let alive = true;
    async function check() {
      if (document.visibilityState !== "visible") return;
      let stats: OrderStats;
      try {
        stats = await fetchOrderStats();
      } catch {
        return; // sin conexión: se reintenta en la siguiente vuelta
      }
      if (!alive) return;
      setPending(stats.pending);
      const id = stats.latest?.id ?? null;
      if (lastId.current !== undefined && id && id !== lastId.current) {
        setIncoming(stats.latest);
        void refreshOrdersIfLoaded();
        void refreshCatalog(); // la venta descontó stock
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(`Nuevo pedido ${stats.latest!.orderNumber}`, {
            body: `${stats.latest!.customerName} · S/ ${Number(stats.latest!.total).toFixed(2)}`,
            icon: "/icon.png",
          });
        }
      }
      lastId.current = id;
    }
    void check();
    const timer = window.setInterval(() => void check(), STATS_REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  return { pending, incoming, dismiss: () => setIncoming(null) };
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, user } = useAdminAuth();
  const { pending, incoming, dismiss } = useOrderWatcher();
  const { items, defaultMinStock } = useInventory();
  const stockAlerts = items.filter((i) => {
    const level = stockLevel(i, defaultMinStock);
    return level === "agotado" || level === "bajo";
  }).length;
  const visibleItems = navItems.filter((item) => !item.adminOnly || user?.role === "ADMIN");

  const badge = (href: string) => {
    const [count, color, title] =
      href === "/admin/pedidos"
        ? [pending, "bg-amber-500", "por verificar"]
        : href === "/admin/inventario"
          ? [stockAlerts, "bg-red-600", "con stock bajo o agotados"]
          : [0, "", ""];
    return count > 0 ? (
      <span
        className={`ml-auto ${color} px-1.5 text-[11px] font-bold leading-5 text-white`}
        title={`${count} ${title}`}
      >
        {count}
      </span>
    ) : null;
  };

  function handleLogout() {
    logout();
    router.push("/admin/login");
  }

  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="hidden w-56 shrink-0 border-r border-border bg-bg md:flex md:flex-col">
        <div className="flex h-16 items-center gap-2 border-b border-border px-5">
          <Image
            src={logoMark}
            alt="AMYTRONICS"
            width={28}
            height={28}
            loading="eager"
            className="h-7 w-7"
          />
          <span className="font-display text-sm font-bold uppercase">
            Panel admin
          </span>
        </div>

        <Link
          href="/"
          className="flex items-center gap-2 border-b border-border px-5 py-2.5 text-xs font-medium text-text-muted transition hover:text-accent"
        >
          <Store className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Ver tienda
        </Link>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3">
          {visibleItems.map((item, i) => (
            <div key={item.href}>
              {item.group && item.group !== visibleItems[i - 1]?.group && (
                <p className="mb-1 mt-3 px-3 font-mono text-[10px] uppercase tracking-wider text-text-muted">
                  {item.group}
                </p>
              )}
              <Link
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className={`flex items-center gap-2 px-3 py-2 text-sm transition ${
                  isActive(pathname, item.href)
                    ? "bg-accent/10 font-medium text-accent"
                    : "text-text-muted hover:bg-surface hover:text-text"
                }`}
              >
                <item.Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                {item.label}
                {badge(item.href)}
              </Link>
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          {user?.email && (
            <p
              className="mb-2 truncate px-1 font-mono text-[11px] text-text-muted"
              title={user.email}
            >
              {user.email}
              <br />
              {ROLE_LABEL[user.role]}
            </p>
          )}
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2 border border-border px-3 py-2 text-left text-sm text-text-muted transition hover:border-accent hover:text-accent"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="md:hidden">
          <header className="flex h-14 items-center justify-between border-b border-border bg-bg px-4">
            <span className="flex items-center gap-2">
              <Image
                src={logoMark}
                alt="AMYTRONICS"
                width={24}
                height={24}
                loading="eager"
                className="h-6 w-6"
              />
              <span className="font-display text-sm font-bold uppercase">
                Panel admin
              </span>
            </span>
            <Link
              href="/"
              className="flex items-center gap-1 font-mono text-xs text-accent"
            >
              <Store className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              Ver tienda
            </Link>
          </header>
          <nav className="flex items-center gap-1 overflow-x-auto border-b border-border bg-bg px-2 py-2">
            {visibleItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition ${
                  isActive(pathname, item.href)
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border text-text-muted"
                }`}
              >
                {item.label}
                {badge(item.href)}
              </Link>
            ))}
            <button
              onClick={handleLogout}
              className="ml-1 shrink-0 border border-border px-3 py-1.5 text-xs font-medium text-text-muted transition hover:border-accent hover:text-accent"
            >
              Salir
            </button>
          </nav>
        </div>

        <main className="flex-1 p-4 sm:p-5 md:p-8">{children}</main>
      </div>

      {incoming && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-80 w-[min(22rem,calc(100vw-2rem))] border border-accent bg-bg p-4 shadow-xl"
        >
          <button
            type="button"
            onClick={dismiss}
            aria-label="Cerrar aviso"
            className="absolute right-2 top-2 p-1 text-text-muted hover:text-text"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <p className="font-mono text-[11px] uppercase tracking-wider text-accent">
            Nuevo pedido
          </p>
          <p className="mt-1 select-text font-display text-base font-bold">
            {incoming.orderNumber}
          </p>
          <p className="text-sm text-text-muted">
            {incoming.customerName} · S/ {Number(incoming.total).toFixed(2)}
          </p>
          <Link
            href={`/admin/pedidos?pedido=${incoming.orderNumber}`}
            onClick={dismiss}
            className="mt-3 inline-block border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-white transition hover:bg-accent-dark"
          >
            Ver pedido
          </Link>
        </div>
      )}
    </div>
  );
}
