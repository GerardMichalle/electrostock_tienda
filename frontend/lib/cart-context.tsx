"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { apiFetch, assetUrl } from "@/lib/api";
import type { ApiProduct } from "@/lib/adapters";

export type CartItem = {
  /** id del producto en la base — necesario para enviar el pedido a la API. */
  productId: string;
  slug: string;
  name: string;
  price: number;
  image: string;
  categorySlug: string;
  subcategorySlug: string;
  qty: number;
  /** se marca al sincronizar con el catálogo */
  soldOut?: boolean;
};

type CartContextValue = {
  items: CartItem[];
  ready: boolean;
  addItem: (item: Omit<CartItem, "qty">, qty?: number) => void;
  removeItem: (slug: string) => void;
  updateQty: (slug: string, qty: number) => void;
  clearCart: () => void;
  /** Actualiza precios y stock con el catálogo; devuelve avisos para el cliente. */
  syncWithCatalog: () => Promise<string[]>;
  totalItems: number;
  totalPrice: number;
};

const CartContext = createContext<CartContextValue | null>(null);

const STORAGE_KEY = "electro_cart";

/**
 * Tope de unidades por producto. No hay stock numérico en el modelo (solo el
 * enum EN_STOCK/AGOTADO), así que es un límite fijo y razonable: quien quiera
 * comprar más cantidad coordina por WhatsApp. También frena que se infle el
 * carrito a fuerza de clics en "+".
 */
export const CART_MAX_QTY = 99;

const clampQty = (n: number) =>
  Math.min(CART_MAX_QTY, Math.max(1, Math.floor(n) || 1));

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  // Hidratamos el carrito desde localStorage una sola vez tras el montaje
  // (no en el initializer de useState para evitar desajustes de hidratación).
  useEffect(() => {
    let stored: CartItem[] = [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as CartItem[];
        // Descarta ítems de un carrito viejo sin productId (antes del backend)
        // y sanea la cantidad (carritos inflados de antes del tope).
        stored = Array.isArray(parsed)
          ? parsed
              .filter((i) => i && typeof i.productId === "string")
              .map((i) => ({ ...i, qty: clampQty(i.qty) }))
          : [];
      } catch {
        stored = [];
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial puntual
    setItems(stored);
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  }, [items, ready]);

  const addItem = useCallback((item: Omit<CartItem, "qty">, qty = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.slug === item.slug);
      if (existing) {
        return prev.map((i) =>
          i.slug === item.slug ? { ...i, qty: clampQty(i.qty + qty) } : i
        );
      }
      return [...prev, { ...item, qty: clampQty(qty) }];
    });
  }, []);

  const removeItem = useCallback((slug: string) => {
    setItems((prev) => prev.filter((i) => i.slug !== slug));
  }, []);

  const updateQty = useCallback((slug: string, qty: number) => {
    setItems((prev) =>
      prev.map((i) => (i.slug === slug ? { ...i, qty: clampQty(qty) } : i))
    );
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  // Layout effect: tiene que actualizarse ANTES de los useEffect de las páginas
  // hijas, que son las que llaman a syncWithCatalog al montarse.
  const itemsRef = useRef(items);
  useLayoutEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // El carrito guarda una copia del precio: sin esto el cliente podría ver (y
  // pagar) un precio que ya cambió en el panel.
  const syncWithCatalog = useCallback(async (): Promise<string[]> => {
    const current = itemsRef.current;
    if (current.length === 0) return [];
    const ids = current.map((i) => i.productId);
    let found: Map<string, ApiProduct>;
    try {
      const res = await apiFetch<{ items: ApiProduct[]; total: number }>(
        `/api/products?ids=${ids.map(encodeURIComponent).join(",")}`,
      );
      // Una API que no entiende ?ids devolvería todo el catálogo: no tocar nada
      if (res.total > ids.length) return [];
      found = new Map(res.items.map((p) => [p.id, p]));
    } catch {
      return []; // sin conexión: se valida igual al enviar el pedido
    }

    const notices: string[] = [];
    const updates = new Map<string, CartItem | null>();
    for (const item of current) {
      const product = found.get(item.productId);
      if (!product) {
        notices.push(`«${item.name}» ya no está disponible y se quitó del carrito.`);
        updates.set(item.productId, null);
        continue;
      }
      const price = Number(product.price);
      const soldOut = product.stock === "AGOTADO";
      if (price !== item.price) {
        notices.push(
          `El precio de «${product.name}» cambió: ahora es S/ ${price.toFixed(2)} (antes S/ ${item.price.toFixed(2)}).`,
        );
      }
      if (soldOut) notices.push(`«${product.name}» está agotado. Quítalo para continuar.`);
      updates.set(item.productId, {
        ...item,
        name: product.name,
        slug: product.slug,
        price,
        soldOut,
        image: product.images?.[0] ? assetUrl(product.images[0].url) : item.image,
      });
    }

    setItems((prev) =>
      prev.flatMap((i) => {
        const next = updates.get(i.productId);
        if (next === null) return [];
        return [next ? { ...next, qty: i.qty } : i];
      }),
    );
    return notices;
  }, []);

  const totalItems = items.reduce((sum, i) => sum + i.qty, 0);
  const totalPrice = items.reduce((sum, i) => sum + i.qty * i.price, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        ready,
        addItem,
        removeItem,
        updateQty,
        clearCart,
        syncWithCatalog,
        totalItems,
        totalPrice,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart debe usarse dentro de <CartProvider>");
  return ctx;
}

/** Sincroniza el carrito al entrar a la página (carrito y checkout). */
export function useCatalogSync() {
  const { ready, syncWithCatalog } = useCart();
  const [notices, setNotices] = useState<string[]>([]);

  const resync = useCallback(async () => {
    const next = await syncWithCatalog();
    if (next.length) setNotices(next);
  }, [syncWithCatalog]);

  useEffect(() => {
    if (!ready) return;
    void syncWithCatalog().then((next) => {
      if (next.length) setNotices(next);
    });
  }, [ready, syncWithCatalog]);

  return { notices, resync };
}
