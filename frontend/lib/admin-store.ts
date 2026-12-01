"use client";

import { useCallback, useSyncExternalStore } from "react";
import { apiFetch, ApiError, API_URL, setSessionExpiredHandler } from "@/lib/api";
import {
  adaptCategory,
  adaptProduct,
  type ApiCategory,
  type ApiProduct,
} from "@/lib/adapters";
import type { Category, Product, StoreSettings } from "@/lib/data";

const TOKEN_KEY = "electro_admin_token";

export type Result = { ok: boolean; error?: string };
/** @deprecated usa `Result` */
export type CategoryResult = Result;

export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

export function readToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}


// Store de categorías (lectura pública + escritura admin) todo detallado


type CatState = { list: Category[]; loaded: boolean; error: string | null };

let catState: CatState = { list: [], loaded: false, error: null };
const CAT_SERVER: CatState = { list: [], loaded: false, error: null };
const catListeners = new Set<() => void>();
let catLoading: Promise<void> | null = null;

function emitCat() {
  catListeners.forEach((l) => l());
}

async function loadCategories(force = false): Promise<void> {
  if (catLoading) return catLoading;
  if (catState.loaded && !force) return;
  catLoading = (async () => {
    try {
      const raw = await apiFetch<ApiCategory[]>("/api/categories");
      catState = { list: raw.map(adaptCategory), loaded: true, error: null };
    } catch (e) {
      catState = {
        list: catState.list,
        loaded: true,
        error: errMsg(e, "No se pudieron cargar las categorías."),
      };
    } finally {
      catLoading = null;
      emitCat();
    }
  })();
  return catLoading;
}

function subscribeCategories(cb: () => void) {
  catListeners.add(cb);
  if (!catState.loaded) void loadCategories();
  return () => {
    catListeners.delete(cb);
  };
}

function useCatState(): CatState {
  return useSyncExternalStore(
    subscribeCategories,
    () => catState,
    () => CAT_SERVER,
  );
}

/** Lista de categorías (tienda pública y panel). */
export function useCategories(): Category[] {
  return useCatState().list;
}

/** Igual que `useCategories` pero con `loading` y `error`. */
export function useCategoriesState() {
  const s = useCatState();
  return { categories: s.list, loading: !s.loaded, error: s.error };
}

function findCat(slug: string) {
  return catState.list.find((c) => c.slug === slug);
}
function findSub(catSlug: string, subSlug: string) {
  return findCat(catSlug)?.subcategories.find((s) => s.slug === subSlug);
}

/** CRUD + reordenamiento de categorías/subcategorías (panel admin). */
export function useAdminCategories() {
  const state = useCatState();

  const reload = useCallback(() => loadCategories(true), []);

  const createCategory = useCallback(async (name: string): Promise<Result> => {
    try {
      await apiFetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
        token: readToken(),
      });
      await loadCategories(true);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errMsg(e, "No se pudo crear la categoría.") };
    }
  }, []);

  const renameCategory = useCallback(
    async (slug: string, name: string): Promise<Result> => {
      const cat = findCat(slug);
      if (!cat?.id) return { ok: false, error: "Categoría no encontrada." };
      try {
        await apiFetch(`/api/categories/${cat.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
          token: readToken(),
        });
        await loadCategories(true);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo renombrar.") };
      }
    },
    [],
  );

  const deleteCategory = useCallback(
    async (slug: string): Promise<Result> => {
      const cat = findCat(slug);
      if (!cat?.id) return { ok: false, error: "Categoría no encontrada." };
      try {
        await apiFetch(`/api/categories/${cat.id}`, {
          method: "DELETE",
          token: readToken(),
        });
        await loadCategories(true);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo eliminar.") };
      }
    },
    [],
  );

  const moveCategory = useCallback(async (slug: string, dir: -1 | 1) => {
    const cat = findCat(slug);
    if (!cat?.id) return;
    try {
      await apiFetch(`/api/categories/${cat.id}/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction: dir < 0 ? "up" : "down" }),
        token: readToken(),
      });
      await loadCategories(true);
    } catch {
      /* no-op visual: la lista se queda como estaba */
    }
  }, []);

  const createSubcategory = useCallback(
    async (catSlug: string, name: string): Promise<Result> => {
      const cat = findCat(catSlug);
      if (!cat?.id) return { ok: false, error: "Categoría no encontrada." };
      try {
        await apiFetch(`/api/categories/${cat.id}/subcategories`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
          token: readToken(),
        });
        await loadCategories(true);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo crear la subcategoría.") };
      }
    },
    [],
  );

  const renameSubcategory = useCallback(
    async (catSlug: string, subSlug: string, name: string): Promise<Result> => {
      const cat = findCat(catSlug);
      const sub = findSub(catSlug, subSlug);
      if (!cat?.id || !sub?.id) return { ok: false, error: "Subcategoría no encontrada." };
      try {
        await apiFetch(`/api/categories/${cat.id}/subcategories/${sub.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
          token: readToken(),
        });
        await loadCategories(true);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo renombrar.") };
      }
    },
    [],
  );

  const deleteSubcategory = useCallback(
    async (catSlug: string, subSlug: string): Promise<Result> => {
      const cat = findCat(catSlug);
      const sub = findSub(catSlug, subSlug);
      if (!cat?.id || !sub?.id) return { ok: false, error: "Subcategoría no encontrada." };
      try {
        await apiFetch(`/api/categories/${cat.id}/subcategories/${sub.id}`, {
          method: "DELETE",
          token: readToken(),
        });
        await loadCategories(true);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo eliminar.") };
      }
    },
    [],
  );

  const moveSubcategory = useCallback(
    async (catSlug: string, subSlug: string, dir: -1 | 1) => {
      const cat = findCat(catSlug);
      const sub = findSub(catSlug, subSlug);
      if (!cat?.id || !sub?.id) return;
      try {
        await apiFetch(`/api/categories/${cat.id}/subcategories/${sub.id}/move`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ direction: dir < 0 ? "up" : "down" }),
          token: readToken(),
        });
        await loadCategories(true);
      } catch {
        /* no-op */
      }
    },
    [],
  );

  return {
    categories: state.list,
    loading: !state.loaded,
    error: state.error,
    reload,
    createCategory,
    renameCategory,
    deleteCategory,
    moveCategory,
    createSubcategory,
    renameSubcategory,
    deleteSubcategory,
    moveSubcategory,
  };
}

// ===========================================================================
// Store de productos (lectura pública + escritura admin)
// ===========================================================================

type ProdState = { list: Product[]; loaded: boolean; error: string | null };

let prodState: ProdState = { list: [], loaded: false, error: null };
const PROD_SERVER: ProdState = { list: [], loaded: false, error: null };
const prodListeners = new Set<() => void>();
let prodLoading: Promise<void> | null = null;

/** La API entrega máximo 100 por página: se piden todas las páginas. */
async function fetchAllProducts(): Promise<ApiProduct[]> {
  const byId = new Map<string, ApiProduct>();
  for (let page = 1; page <= 200; page++) {
    const { items, total } = await apiFetch<{ items: ApiProduct[]; total: number }>(
      `/api/products?page=${page}&pageSize=100`,
    );
    items.forEach((p) => byId.set(p.id, p));
    if (items.length < 100 || byId.size >= total) break;
  }
  return [...byId.values()];
}

async function loadProducts(force = false): Promise<void> {
  if (prodLoading) return prodLoading;
  if (prodState.loaded && !force) return;
  prodLoading = (async () => {
    try {
      prodState = {
        list: (await fetchAllProducts()).map(adaptProduct),
        loaded: true,
        error: null,
      };
    } catch (e) {
      prodState = {
        list: prodState.list,
        loaded: true,
        error: errMsg(e, "No se pudieron cargar los productos."),
      };
    } finally {
      prodLoading = null;
      prodListeners.forEach((l) => l());
    }
  })();
  return prodLoading;
}

function subscribeProducts(cb: () => void) {
  prodListeners.add(cb);
  if (!prodState.loaded) void loadProducts();
  return () => {
    prodListeners.delete(cb);
  };
}

function useProdState(): ProdState {
  return useSyncExternalStore(
    subscribeProducts,
    () => prodState,
    () => PROD_SERVER,
  );
}

/** Lista de productos para la tienda pública. */
export function useProducts() {
  const state = useProdState();
  return {
    products: state.list,
    ready: state.loaded,
    error: state.error,
    reload: () => loadProducts(true),
  };
}

/** Lista + CRUD de productos (panel admin). `FormData` porque hay fotos. */
export function useAdminProducts() {
  const state = useProdState();

  const createProduct = useCallback(
    async (formData: FormData): Promise<Result> => {
      try {
        await apiFetch("/api/products", {
          method: "POST",
          body: formData,
          token: readToken(),
        });
        await refreshCatalog();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo crear el producto.") };
      }
    },
    [],
  );

  const updateProduct = useCallback(
    async (id: string, formData: FormData): Promise<Result> => {
      try {
        await apiFetch(`/api/products/${id}`, {
          method: "PATCH",
          body: formData,
          token: readToken(),
        });
        await refreshCatalog();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo guardar el producto.") };
      }
    },
    [],
  );

  const deleteProduct = useCallback(async (id: string): Promise<Result> => {
    try {
      await apiFetch(`/api/products/${id}`, {
        method: "DELETE",
        token: readToken(),
      });
      await refreshCatalog();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errMsg(e, "No se pudo eliminar el producto.") };
    }
  }, []);

  const deleteProductImage = useCallback(
    async (imageId: string): Promise<Result> => {
      try {
        await apiFetch(`/api/products/images/${imageId}`, {
          method: "DELETE",
          token: readToken(),
        });
        await refreshCatalog();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo quitar la foto.") };
      }
    },
    [],
  );

  const reorderImages = useCallback(
    async (productId: string, imageIds: string[]): Promise<Result> => {
      try {
        await apiFetch(`/api/products/${productId}/images/order`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageIds }),
          token: readToken(),
        });
        await refreshCatalog();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo cambiar la foto principal.") };
      }
    },
    [],
  );

  return {
    products: state.list,
    ready: state.loaded,
    error: state.error,
    reload: () => loadProducts(true),
    createProduct,
    updateProduct,
    deleteProduct,
    deleteProductImage,
    reorderImages,
  };
}

// ===========================================================================
// Store de pedidos (solo panel admin)
// ===========================================================================

export type OrderStatus =
  | "PENDIENTE_VERIFICACION"
  | "PAGO_VERIFICADO"
  | "RECHAZADO"
  | "ENVIADO"
  | "ENTREGADO";

export type AdminOrderItem = {
  id: string;
  name: string;
  /** null en pedidos anteriores a esta versión */
  sku: string | null;
  price: string;
  /** costo al vender: solo llega para el rol ADMIN */
  costPrice?: string | null;
  qty: number;
};

export type AdminOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  address: string;
  district: string | null;
  paymentMethod: "YAPE" | "PLIN";
  receiptUrl: string;
  status: OrderStatus;
  total: string;
  items: AdminOrderItem[];
  createdAt: string;
  /** cuándo salió el aviso por correo, o por qué falló */
  notifiedAt: string | null;
  notifyError: string | null;
  /** nota del equipo: agencia, código de envío, observaciones */
  internalNote: string | null;
};

export type OrderStatusChange = {
  id: string;
  status: OrderStatus;
  userName: string | null;
  createdAt: string;
};

/** Detalle con el historial de estados (se pide al abrir el pedido). */
export function fetchOrderHistory(id: string) {
  return apiFetch<AdminOrder & { statusChanges: OrderStatusChange[] }>(`/api/orders/${id}`, {
    token: readToken(),
  }).then((o) => o.statusChanges);
}

export type OrderStats = {
  pending: number;
  latest: { id: string; orderNumber: string; customerName: string; total: string } | null;
};

/** Consulta liviana: pendientes y último pedido (la usa el aviso del panel). */
export const fetchOrderStats = () =>
  apiFetch<OrderStats>("/api/orders/stats", { token: readToken() });

/** Recarga la lista solo si alguna pantalla ya la está usando. */
export const refreshOrdersIfLoaded = () =>
  ordState.loaded ? loadOrders(true) : Promise.resolve();

type OrdState ={ list: AdminOrder[]; loaded: boolean; error: string | null };

let ordState: OrdState = { list: [], loaded: false, error: null };
const ORD_SERVER: OrdState = { list: [], loaded: false, error: null };
const ordListeners = new Set<() => void>();
let ordLoading: Promise<void> | null = null;

async function loadOrders(force = false): Promise<void> {
  if (ordLoading) return ordLoading;
  if (ordState.loaded && !force) return;
  ordLoading = (async () => {
    try {
      const raw = await apiFetch<AdminOrder[]>("/api/orders", {
        token: readToken(),
      });
      ordState = { list: raw, loaded: true, error: null };
    } catch (e) {
      ordState = {
        list: ordState.list,
        loaded: true,
        error: errMsg(e, "No se pudieron cargar los pedidos."),
      };
    } finally {
      ordLoading = null;
      ordListeners.forEach((l) => l());
    }
  })();
  return ordLoading;
}

function subscribeOrders(cb: () => void) {
  ordListeners.add(cb);
  if (!ordState.loaded) void loadOrders();
  return () => {
    ordListeners.delete(cb);
  };
}

function useOrdState(): OrdState {
  return useSyncExternalStore(
    subscribeOrders,
    () => ordState,
    () => ORD_SERVER,
  );
}

/** Descarga la boleta PDF de un pedido (endpoint admin, respuesta binaria). */
async function downloadOrderReceiptPdf(
  id: string,
  orderNumber: string,
): Promise<Result> {
  try {
    // `apiFetch` parsea texto/JSON; para el PDF hace falta `fetch` directo.
    const res = await fetch(`${API_URL}/api/orders/${id}/receipt-pdf`, {
      headers: { Authorization: `Bearer ${readToken() ?? ""}` },
    });
    if (res.status === 401) clearSession();
    if (!res.ok) {
      let msg = `Error ${res.status}`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) msg = body.error;
      } catch {
        /* respuesta no-JSON */
      }
      return { ok: false, error: msg };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `boleta-${orderNumber}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo descargar la boleta." };
  }
}

/** Vuelve a pedir los pedidos (el panel lo usa para ver los que van llegando). */
export const reloadOrders = () => loadOrders(true);

/** Lista de pedidos + cambio de estado (panel admin). */
export function useAdminOrders() {
  const state = useOrdState();

  const setStatus = useCallback(
    async (id: string, status: OrderStatus): Promise<Result> => {
      try {
        await apiFetch(`/api/orders/${id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
          token: readToken(),
        });
        // Rechazar o reactivar mueve el stock
        await Promise.all([loadOrders(true), inventoryStore.reloadIfLoaded()]);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo actualizar el estado.") };
      }
    },
    [],
  );

  const saveNote = useCallback(async (id: string, internalNote: string): Promise<Result> => {
    try {
      const saved = await apiFetch<{ id: string; internalNote: string | null }>(
        `/api/orders/${id}/note`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ internalNote }),
          token: readToken(),
        },
      );
      // Cambio local: no hace falta volver a descargar todos los pedidos
      ordState = {
        ...ordState,
        list: ordState.list.map((o) =>
          o.id === id ? { ...o, internalNote: saved.internalNote } : o,
        ),
      };
      ordListeners.forEach((l) => l());
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errMsg(e, "No se pudo guardar la nota.") };
    }
  }, []);

  const deleteOrder = useCallback(async (id: string): Promise<Result> => {
    try {
      await apiFetch(`/api/orders/${id}`, {
        method: "DELETE",
        token: readToken(),
      });
      await Promise.all([loadOrders(true), inventoryStore.reloadIfLoaded()]);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errMsg(e, "No se pudo eliminar el pedido.") };
    }
  }, []);

  const resendNotification = useCallback(async (id: string): Promise<Result> => {
    try {
      await apiFetch(`/api/orders/${id}/notify`, { method: "POST", token: readToken() });
      await loadOrders(true);
      return { ok: true };
    } catch (e) {
      await loadOrders(true);
      return { ok: false, error: errMsg(e, "No se pudo enviar el correo.") };
    }
  }, []);

  return {
    orders: state.list,
    ready: state.loaded,
    error: state.error,
    reload: reloadOrders,
    resendNotification,
    setStatus,
    saveNote,
    deleteOrder,
    // función estable a nivel de módulo, no necesita useCallback
    downloadReceiptPdf: downloadOrderReceiptPdf,
  };
}

// ===========================================================================
// Inventario (panel): cantidades, mínimos, costo y proveedor de cada producto
// ===========================================================================

/**
 * Store compartido mínimo: carga una vez, todas las pantallas leen la misma
 * copia y `reload` la refresca. (Las stores de arriba siguen el mismo patrón.)
 */
function createStore<T>(empty: T, fetcher: () => Promise<T>, failMsg: string) {
  type S = { data: T; loaded: boolean; error: string | null };
  const SERVER: S = { data: empty, loaded: false, error: null };
  let state: S = SERVER;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  function load(force = false): Promise<void> {
    if (loading) return loading;
    if (state.loaded && !force) return Promise.resolve();
    loading = (async () => {
      try {
        state = { data: await fetcher(), loaded: true, error: null };
      } catch (e) {
        state = { ...state, loaded: true, error: errMsg(e, failMsg) };
      } finally {
        loading = null;
        listeners.forEach((l) => l());
      }
    })();
    return loading;
  }

  function subscribe(cb: () => void) {
    listeners.add(cb);
    if (!state.loaded) void load();
    return () => {
      listeners.delete(cb);
    };
  }

  return {
    use: () => useSyncExternalStore(subscribe, () => state, () => SERVER),
    reload: () => load(true),
    reloadIfLoaded: () => (state.loaded ? load(true) : Promise.resolve()),
    clear: () => {
      state = SERVER;
    },
  };
}

export type InventoryItem = {
  id: string;
  name: string;
  sku: string;
  slug: string;
  price: string;
  compareAtPrice: string | null;
  offerEndsAt: string | null;
  /** solo llega para el rol ADMIN */
  costPrice?: string | null;
  stock: "EN_STOCK" | "AGOTADO" | "BAJO_PEDIDO";
  /** null = sin control de cantidad */
  stockQty: number | null;
  /** null = usa el mínimo general */
  minStock: number | null;
  supplierId: string | null;
  supplier: { name: string } | null;
  category: { name: string; slug: string };
  subcategory: { slug: string };
  images: { url: string }[];
  createdAt: string;
};

type Inventory = { defaultMinStock: number; items: InventoryItem[] };

const inventoryStore = createStore<Inventory>(
  { defaultMinStock: 5, items: [] },
  () => apiFetch<Inventory>("/api/inventory", { token: readToken() }),
  "No se pudo cargar el inventario.",
);

export function useInventory() {
  const s = inventoryStore.use();
  return { ...s.data, ready: s.loaded, error: s.error, reload: inventoryStore.reload };
}

/** Recarga productos (tienda) e inventario (panel) tras un cambio. */
export async function refreshCatalog() {
  await Promise.all([loadProducts(true), inventoryStore.reloadIfLoaded()]);
}

export type StockLevel = "agotado" | "bajo" | "ok" | "sin-control";

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = {
  agotado: "Agotado",
  bajo: "Stock bajo",
  ok: "Con stock",
  "sin-control": "Sin stock registrado",
};

export function stockLevel(
  item: Pick<InventoryItem, "stock" | "stockQty" | "minStock">,
  defaultMin: number,
): StockLevel {
  if (item.stock === "AGOTADO" || item.stockQty === 0) return "agotado";
  if (item.stockQty === null) return "sin-control";
  return item.stockQty <= (item.minStock ?? defaultMin) ? "bajo" : "ok";
}

/** Registra una entrada (suma) o un conteo físico (deja la cantidad indicada). */
export async function addStockMovement(
  productId: string,
  type: "ENTRADA" | "AJUSTE",
  quantity: number,
  note: string,
): Promise<Result> {
  try {
    await apiFetch(`/api/inventory/${productId}/movements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, quantity, note: note.trim() || undefined }),
      token: readToken(),
    });
    await refreshCatalog();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e, "No se pudo registrar el movimiento.") };
  }
}

// ===========================================================================
// Ajustes de la tienda (datos de pago) — lectura pública + escritura admin
// ===========================================================================

const EMPTY_SETTINGS: StoreSettings = {
  businessName: null,
  yapeNumber: null,
  yapeQrUrl: null,
  plinNumber: null,
  plinQrUrl: null,
};

type SetState = { data: StoreSettings; loaded: boolean; error: string | null };

let setState_: SetState = { data: EMPTY_SETTINGS, loaded: false, error: null };
const SET_SERVER: SetState = { data: EMPTY_SETTINGS, loaded: false, error: null };
const setListeners = new Set<() => void>();
let setLoading: Promise<void> | null = null;

async function loadSettings(force = false): Promise<void> {
  if (setLoading) return setLoading;
  if (setState_.loaded && !force) return;
  setLoading = (async () => {
    try {
      const raw = await apiFetch<StoreSettings>("/api/settings");
      setState_ = { data: { ...EMPTY_SETTINGS, ...raw }, loaded: true, error: null };
    } catch (e) {
      setState_ = {
        data: setState_.data,
        loaded: true,
        error: errMsg(e, "No se pudieron cargar los ajustes."),
      };
    } finally {
      setLoading = null;
      setListeners.forEach((l) => l());
    }
  })();
  return setLoading;
}

function subscribeSettings(cb: () => void) {
  setListeners.add(cb);
  if (!setState_.loaded || setState_.error) void loadSettings(true);
  return () => {
    setListeners.delete(cb);
  };
}

function useSetState(): SetState {
  return useSyncExternalStore(
    subscribeSettings,
    () => setState_,
    () => SET_SERVER,
  );
}

/** Pide de nuevo los datos de pago (el checkout no debe usar datos viejos). */
export const reloadStoreSettings = () => loadSettings(true);

/** Datos de pago para el checkout (lectura pública). */
export function useStoreSettings() {
  const s = useSetState();
  return { settings: s.data, ready: s.loaded, error: s.error };
}

/** Ajustes + guardado (panel admin). `FormData` porque los QR son imágenes. */
export function useAdminSettings() {
  const s = useSetState();

  const save = useCallback(async (formData: FormData): Promise<Result> => {
    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        body: formData,
        token: readToken(),
      });
      await loadSettings(true);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errMsg(e, "No se pudo guardar.") };
    }
  }, []);

  return {
    settings: s.data,
    ready: s.loaded,
    error: s.error,
    reload: () => loadSettings(true),
    save,
  };
}

// ===========================================================================
// Auth admin (JWT real)
// ===========================================================================

export type AdminRole = "ADMIN" | "STAFF";
export type AdminUser = { id: string; email: string; name: string; role: AdminRole };

export const ROLE_LABEL: Record<AdminRole, string> = {
  ADMIN: "Administrador",
  STAFF: "Personal",
};

type AuthState = { token: string | null; user: AdminUser | null; checked: boolean };

let authState: AuthState = {
  token: readToken(),
  user: null,
  checked: false,
};
const AUTH_SERVER: AuthState = { token: null, user: null, checked: false };
const authListeners = new Set<() => void>();
let authInit = false;

function emitAuth() {
  authListeners.forEach((l) => l());
}

function clearSession() {
  if (typeof window !== "undefined") window.localStorage.removeItem(TOKEN_KEY);
  authState = { token: null, user: null, checked: true };
  // No dejar pedidos ni costos en memoria para la siguiente cuenta
  ordState = ORD_SERVER;
  inventoryStore.clear();
  emitAuth();
}

setSessionExpiredHandler(clearSession);

function subscribeAuth(cb: () => void) {
  authListeners.add(cb);
  if (!authInit) {
    authInit = true;
    const token = authState.token;
    if (!token) {
      authState = { ...authState, checked: true };
      emitAuth();
    } else {
      // Optimista: se considera autenticado ya; validamos en segundo plano.
      authState = { ...authState, checked: true };
      emitAuth();
      apiFetch<AdminUser>("/api/auth/me", { token })
        .then((user) => {
          authState = { ...authState, user };
          emitAuth();
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 401) clearSession();
        });
    }
  }
  return () => {
    authListeners.delete(cb);
  };
}

export function useAdminAuth() {
  const state = useSyncExternalStore(
    subscribeAuth,
    () => authState,
    () => AUTH_SERVER,
  );

  const isAuthenticated: boolean | null = !state.checked
    ? null
    : Boolean(state.token);

  const login = useCallback(
    async (email: string, password: string): Promise<Result> => {
      try {
        const { token, user } = await apiFetch<{ token: string; user: AdminUser }>(
          "/api/auth/login",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
          },
        );
        if (typeof window !== "undefined")
          window.localStorage.setItem(TOKEN_KEY, token);
        authState = { token, user, checked: true };
        emitAuth();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo iniciar sesión.") };
      }
    },
    [],
  );

  const logout = useCallback(() => clearSession(), []);

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
    ): Promise<Result> => {
      try {
        // Las demás sesiones se cierran; esta recibe un token nuevo.
        const { token } = await apiFetch<{ token?: string }>("/api/auth/password", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword, newPassword }),
          token: readToken(),
        });
        if (token) {
          window.localStorage.setItem(TOKEN_KEY, token);
          authState = { ...authState, token };
          emitAuth();
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudo cambiar la contraseña.") };
      }
    },
    [],
  );

  const updateProfile = useCallback(
    async (data: {
      name: string;
      email: string;
      currentPassword?: string;
    }): Promise<Result> => {
      try {
        const user = await apiFetch<AdminUser>("/api/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
          token: readToken(),
        });
        authState = { ...authState, user };
        emitAuth();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errMsg(e, "No se pudieron guardar tus datos.") };
      }
    },
    [],
  );

  return {
    isAuthenticated,
    user: state.user,
    token: state.token,
    login,
    logout,
    changePassword,
    updateProfile,
  };
}
