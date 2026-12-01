// Llamadas directas del panel (sin caché compartida): equipo, alertas,
// proveedores, ofertas, movimientos de inventario y reportes.
import { apiFetch, ApiError } from "@/lib/api";
import { readToken, refreshCatalog, type AdminRole, type Result } from "@/lib/admin-store";

export type TeamUser = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export type NotificationConfig = {
  notifyEnabled: boolean;
  notifyName: string;
  notifyEmails: string;
  /** a quién se enviará de verdad */
  recipients: string[];
  mailerConfigured: boolean;
  from: string;
  defaultMinStock: number;
  stockAlertsEnabled: boolean;
};

export const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.message : fallback;

function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method,
    token: readToken(),
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
}

async function attempt(action: () => Promise<unknown>, fallback: string): Promise<Result> {
  try {
    await action();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorText(e, fallback) };
  }
}

export const listTeam = () => send<TeamUser[]>("/api/users", "GET");

export const createTeamUser = (data: {
  name: string;
  email: string;
  password: string;
  role: AdminRole;
}) => attempt(() => send("/api/users", "POST", data), "No se pudo crear el usuario.");

export const updateTeamUser = (
  id: string,
  data: Partial<{
    name: string;
    email: string;
    role: AdminRole;
    active: boolean;
    password: string;
  }>,
) => attempt(() => send(`/api/users/${id}`, "PATCH", data), "No se pudo guardar.");

export const deleteTeamUser = (id: string) =>
  attempt(() => send(`/api/users/${id}`, "DELETE"), "No se pudo eliminar.");

export const getNotificationConfig = () =>
  send<NotificationConfig>("/api/notifications", "GET");

export const saveNotificationConfig = (data: {
  notifyEnabled: boolean;
  notifyName: string;
  notifyEmails: string;
  defaultMinStock: number;
  stockAlertsEnabled: boolean;
}) => send<NotificationConfig>("/api/notifications", "PATCH", data);

export const sendTestNotification = () =>
  send<{ ok: true; recipients: string[] }>("/api/notifications/test", "POST");

// ---------- Proveedores ----------

export type Supplier = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  _count: { products: number };
};

export type SupplierInput = {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
};

export const listSuppliers = () => send<Supplier[]>("/api/suppliers", "GET");

export const saveSupplier = (id: string | null, data: SupplierInput) =>
  attempt(
    () => send(id ? `/api/suppliers/${id}` : "/api/suppliers", id ? "PATCH" : "POST", data),
    "No se pudo guardar el proveedor.",
  );

export const deleteSupplier = (id: string) =>
  attempt(async () => {
    await send(`/api/suppliers/${id}`, "DELETE");
    await refreshCatalog(); // sus productos quedan sin proveedor
  }, "No se pudo eliminar el proveedor.");

// ---------- Ofertas ----------

export const applyOffer = (productIds: string[], percent: number, endsAt: string | null) =>
  attempt(async () => {
    await send("/api/offers/apply", "POST", { productIds, percent, endsAt });
    await refreshCatalog();
  }, "No se pudo aplicar la oferta.");

export const endOffer = (productIds: string[]) =>
  attempt(async () => {
    await send("/api/offers/end", "POST", { productIds });
    await refreshCatalog();
  }, "No se pudo terminar la oferta.");

// ---------- Movimientos de inventario ----------

export type MovementType = "ENTRADA" | "VENTA" | "DEVOLUCION" | "AJUSTE";

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  ENTRADA: "Entrada",
  VENTA: "Venta",
  DEVOLUCION: "Devolución",
  AJUSTE: "Ajuste",
};

export type Movement = {
  id: string;
  productId: string;
  type: MovementType;
  quantity: number;
  stockAfter: number;
  note: string | null;
  orderNumber: string | null;
  userName: string | null;
  createdAt: string;
  product: { name: string; sku: string };
};

export const listMovements = (productId?: string) =>
  send<Movement[]>(
    `/api/inventory/movements?limit=500${productId ? `&productId=${encodeURIComponent(productId)}` : ""}`,
    "GET",
  );

// ---------- Reportes (solo ADMIN) ----------

export type SalesTotals = {
  orders: number;
  units: number;
  revenue: number;
  profit: number;
  costedRevenue: number;
  series: { bucket: string; orders: number; revenue: number }[];
};

export type SalesReport = { unit: "day" | "month"; current: SalesTotals; previous: SalesTotals };

export type ProductReportRow = {
  id: string;
  name: string;
  sku: string;
  price: string;
  costPrice: string | null;
  stock: "EN_STOCK" | "AGOTADO" | "BAJO_PEDIDO";
  stockQty: number | null;
  createdAt: string;
  units: number;
  revenue: number;
  profit: number;
  missingCost: boolean;
  lastSaleAt: string | null;
};

export type DateRange = { from: string; to: string };

export const getSalesReport = (range: DateRange, compare: DateRange) =>
  send<SalesReport>(
    `/api/reports/sales?from=${range.from}&to=${range.to}&cfrom=${compare.from}&cto=${compare.to}`,
    "GET",
  );

export const getProductsReport = (range: DateRange) =>
  send<ProductReportRow[]>(`/api/reports/products?from=${range.from}&to=${range.to}`, "GET");

/** Contraseña aleatoria fácil de dictar (sin 0/O ni 1/l/I). */
export function generatePassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const pick = (alphabet: string, count: number) => {
    const random = crypto.getRandomValues(new Uint32Array(count));
    return Array.from(random, (n) => alphabet[n % alphabet.length]).join("");
  };
  return `${pick(letters, 5)}${pick(digits, 3)}${pick(letters, 4)}`;
}
