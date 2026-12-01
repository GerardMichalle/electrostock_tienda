"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  stockLevel,
  useAdminProducts,
  useCategories,
  useInventory,
  type Result,
} from "@/lib/admin-store";
import { STOCK_TO_API } from "@/lib/adapters";
import type { Product } from "@/lib/data";
import ProductImage from "@/components/ProductImage";

const stockStyles: Record<string, string> = {
  "En stock": "bg-accent-cyan/10 text-sky-700",
  Agotado: "bg-surface text-text-muted",
  "Bajo pedido": "bg-amber-50 text-amber-700",
};

const STOCK_OPTIONS: Product["stock"][] = ["En stock", "Bajo pedido", "Agotado"];

const filterClass =
  "border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

export default function AdminProductsPage() {
  const { products, ready, error, deleteProduct, updateProduct } = useAdminProducts();
  const categories = useCategories();
  const { items, defaultMinStock } = useInventory();
  const inventoryById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [saveError, setSaveError] = useState("");

  const filtered = products.filter(
    (p) =>
      (!category || p.categorySlug === category) &&
      (!stockFilter || p.stock === stockFilter) &&
      (p.name.toLowerCase().includes(query.toLowerCase()) ||
        p.sku.toLowerCase().includes(query.toLowerCase())),
  );

  /** Edición rápida de un solo campo desde la tabla. */
  async function quickSave(p: Product, field: "price" | "stock", value: string): Promise<Result> {
    if (!p.id) return { ok: false, error: "Producto no encontrado." };
    const fd = new FormData();
    fd.append(field, value);
    setSaveError("");
    const res = await updateProduct(p.id, fd);
    if (!res.ok) setSaveError(`${p.name}: ${res.error}`);
    return res;
  }

  async function handleDelete(id: string | undefined, name: string) {
    if (!id) return;
    if (!confirm(`¿Eliminar "${name}"? Esta acción no se puede deshacer.`)) return;
    const res = await deleteProduct(id);
    if (!res.ok) alert(res.error);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Productos</h1>
          <p className="mt-1 text-sm text-text-muted">
            {ready ? `${products.length} productos publicados` : "Cargando…"}
          </p>
        </div>
        <Link
          href="/admin/productos/nuevo"
          className="border border-accent bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-dark"
        >
          + Nuevo producto
        </Link>
      </div>

      {error && (
        <p className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre o SKU…"
          className={`${filterClass} w-full max-w-sm`}
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filtrar por categoría"
          className={filterClass}
        >
          <option value="">Todas las categorías</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value)}
          aria-label="Filtrar por stock"
          className={filterClass}
        >
          <option value="">Todo el stock</option>
          {STOCK_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-2 font-mono text-[11px] text-text-muted">
        Puedes cambiar el precio y el stock directamente en la tabla: se guarda al
        salir del campo o con Enter.
      </p>
      {saveError && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {saveError}
        </p>
      )}

      <div className="mt-5 overflow-x-auto border border-border bg-bg">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <th className="px-4 py-3">Foto</th>
              <th className="px-4 py-3">Producto</th>
              <th className="px-4 py-3">SKU</th>
              <th className="px-4 py-3">Precio</th>
              <th className="px-4 py-3">Stock</th>
              <th className="px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {!ready && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-muted">
                  Cargando…
                </td>
              </tr>
            )}
            {ready && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-muted">
                  No se encontraron productos.
                </td>
              </tr>
            )}
            {filtered.map((p) => (
              <tr key={p.id ?? p.slug} className="border-b border-border last:border-0">
                <td className="px-4 py-3">
                  <div className="h-12 w-12 overflow-hidden border border-border bg-surface">
                    <ProductImage src={p.image} alt={p.name} />
                  </div>
                </td>
                <td className="select-text px-4 py-3 font-medium">{p.name}</td>
                <td className="select-text px-4 py-3 font-mono text-xs text-text-muted">
                  {p.sku}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-medium text-accent">
                  S/{" "}
                  {/* la key reinicia el campo cuando cambia el precio guardado */}
                  <PriceInput
                    key={`${p.id}-${p.price}`}
                    product={p}
                    onSave={(value) => quickSave(p, "price", value)}
                  />
                </td>
                <td className="px-4 py-3">
                  <select
                    value={p.stock}
                    onChange={(e) =>
                      void quickSave(p, "stock", STOCK_TO_API[e.target.value as Product["stock"]])
                    }
                    aria-label={`Stock de ${p.name}`}
                    className={`border border-border px-2 py-1 text-[11px] font-medium outline-none focus:border-accent ${stockStyles[p.stock]}`}
                  >
                    {STOCK_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <StockUnits item={p.id ? inventoryById.get(p.id) : undefined} defaultMin={defaultMinStock} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <Link
                      href={`/admin/productos/${p.slug}/editar`}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Editar
                    </Link>
                    <button
                      onClick={() => handleDelete(p.id, p.name)}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      Eliminar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Unidades del producto (si lleva control), en rojo/ámbar cuando falta stock. */
function StockUnits({
  item,
  defaultMin,
}: {
  item?: ReturnType<typeof useInventory>["items"][number];
  defaultMin: number;
}) {
  if (!item || item.stockQty === null) return null;
  const level = stockLevel(item, defaultMin);
  const color =
    level === "agotado" ? "text-red-700" : level === "bajo" ? "text-amber-700" : "text-text-muted";
  return (
    <span className={`mt-1 block font-mono text-[11px] ${color}`}>
      {item.stockQty} uds.{level === "bajo" && " · stock bajo"}
    </span>
  );
}

function PriceInput({
  product,
  onSave,
}: {
  product: Product;
  onSave: (value: string) => Promise<Result>;
}) {
  const [value, setValue] = useState(product.price.toFixed(2));
  const [busy, setBusy] = useState(false);

  async function commit() {
    const next = Number(value);
    if (next === product.price) return;
    if (!(next > 0)) {
      setValue(product.price.toFixed(2));
      return;
    }
    setBusy(true);
    const res = await onSave(value);
    setBusy(false);
    if (!res.ok) setValue(product.price.toFixed(2));
  }

  return (
    <input
      type="number"
      step="0.01"
      min="0.01"
      value={value}
      disabled={busy}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setValue(product.price.toFixed(2));
      }}
      // la rueda del ratón no debe cambiar precios sin querer
      onWheel={(e) => e.currentTarget.blur()}
      aria-label={`Precio de ${product.name}`}
      className="w-24 border border-transparent bg-transparent px-1.5 py-1 outline-none hover:border-border focus:border-accent disabled:opacity-50"
    />
  );
}
