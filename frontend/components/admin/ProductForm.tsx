"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { type Product, type ProductDetails } from "@/lib/data";
import {
  useAdminAuth,
  useCategories,
  type InventoryItem,
  type Result,
} from "@/lib/admin-store";
import { listSuppliers, type Supplier } from "@/lib/admin-team";
import { STOCK_TO_API } from "@/lib/adapters";
import ProductImage from "@/components/ProductImage";
import DetailsEditor from "@/components/admin/DetailsEditor";

type FormMode = "create" | "edit";

const fieldLabel = "mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted";
const fieldInput =
  "w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

/** Fecha ISO → día de Perú "YYYY-MM-DD" (para el campo de fecha). */
const limaDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date(iso));

/** Entero ≥ 0, o vacío. */
const isCount = (v: string) => v.trim() === "" || /^\d+$/.test(v.trim());

/** Recorta textos y descarta filas incompletas antes de enviar la ficha. */
function cleanDetails(d: ProductDetails): ProductDetails {
  const out: ProductDetails = {};
  if (d.info?.trim()) out.info = d.info.trim();
  const advantages = (d.advantages ?? [])
    .map((a) => ({ title: a.title.trim(), body: a.body.trim() }))
    .filter((a) => a.title && a.body);
  if (advantages.length) out.advantages = advantages;
  const benefits = (d.benefits ?? []).map((s) => s.trim()).filter(Boolean);
  if (benefits.length) out.benefits = benefits;
  const applications = (d.applications ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  if (applications.length) out.applications = applications;
  const techSpecs = (d.techSpecs ?? [])
    .map((t) => ({ label: t.label.trim(), value: t.value.trim() }))
    .filter((t) => t.label && t.value);
  if (techSpecs.length) out.techSpecs = techSpecs;
  return out;
}

export default function ProductForm({
  mode,
  initialProduct,
  inventory,
  onSubmit,
  onDelete,
  onDeleteImage,
  onReorderImages,
}: {
  mode: FormMode;
  initialProduct?: Product;
  /** datos internos del producto (cantidad, costo, proveedor) al editar */
  inventory?: InventoryItem;
  onSubmit: (formData: FormData) => Promise<Result>;
  onDelete?: () => void;
  onDeleteImage?: (imageId: string) => Promise<Result>;
  onReorderImages?: (imageIds: string[]) => Promise<Result>;
}) {
  const router = useRouter();
  const categories = useCategories();
  const isAdmin = useAdminAuth().user?.role === "ADMIN";

  const [stockQty, setStockQty] = useState(inventory?.stockQty?.toString() ?? "");
  const [minStock, setMinStock] = useState(inventory?.minStock?.toString() ?? "");
  const [costPrice, setCostPrice] = useState(
    inventory?.costPrice ? Number(inventory.costPrice).toString() : "",
  );
  const [supplierId, setSupplierId] = useState(inventory?.supplierId ?? "");
  const [offerEnd, setOfferEnd] = useState(
    inventory?.offerEndsAt ? limaDay(inventory.offerEndsAt) : "",
  );
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  useEffect(() => {
    listSuppliers().then(setSuppliers, () => {});
  }, []);

  const [name, setName] = useState(initialProduct?.name ?? "");
  const [sku, setSku] = useState(initialProduct?.sku ?? "");
  const [price, setPrice] = useState(initialProduct?.price?.toString() ?? "");
  const [compareAtPrice, setCompareAtPrice] = useState(
    initialProduct?.compareAtPrice?.toString() ?? "",
  );
  const [categoryId, setCategoryId] = useState(
    initialProduct?.categoryId ?? categories[0]?.id ?? "",
  );
  const [subcategoryId, setSubcategoryId] = useState(
    initialProduct?.subcategoryId ?? categories[0]?.subcategories[0]?.id ?? "",
  );
  const [stock, setStock] = useState<Product["stock"]>(
    initialProduct?.stock ?? "En stock",
  );
  const [spec, setSpec] = useState(initialProduct?.spec ?? "");
  const [description, setDescription] = useState(initialProduct?.description ?? "");
  const [details, setDetails] = useState<ProductDetails>(
    initialProduct?.details ?? {},
  );
  const [videoUrl, setVideoUrl] = useState(initialProduct?.videoUrl ?? "");
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [existingImages, setExistingImages] = useState(
    initialProduct?.images ?? [],
  );
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const activeCategory =
    categories.find((c) => c.id === categoryId) ?? categories[0];
  // Si las categorías llegan después de abrir el formulario, el estado sigue
  // vacío: se usa la que se está mostrando en pantalla.
  const selectedSubcategoryId =
    activeCategory?.subcategories.find((s) => s.id === subcategoryId)?.id ??
    activeCategory?.subcategories[0]?.id ??
    "";

  async function makeMainImage(imageId: string) {
    if (!onReorderImages) return;
    const next = [
      ...existingImages.filter((img) => img.id === imageId),
      ...existingImages.filter((img) => img.id !== imageId),
    ];
    setError("");
    const res = await onReorderImages(next.map((img) => img.id));
    if (res.ok) setExistingImages(next);
    else setError(res.error ?? "No se pudo cambiar la foto principal.");
  }

  function handleCategoryChange(id: string) {
    setCategoryId(id);
    const cat = categories.find((c) => c.id === id);
    setSubcategoryId(cat?.subcategories[0]?.id ?? "");
  }

  function addFiles(files: FileList | null) {
    if (!files) return;
    // Copiar YA: justo después se vacía el input y la FileList queda sin nada,
    // y React puede ejecutar el actualizador más tarde.
    const picked = Array.from(files);
    setNewFiles((prev) => [...prev, ...picked]);
  }

  function removeNewFile(index: number) {
    setNewFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function removeExistingImage(imageId: string) {
    if (!onDeleteImage) return;
    if (!confirm("¿Quitar esta foto? No se puede deshacer.")) return;
    const res = await onDeleteImage(imageId);
    if (res.ok) {
      setExistingImages((prev) => prev.filter((img) => img.id !== imageId));
    } else {
      setError(res.error ?? "No se pudo quitar la foto.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!name.trim() || !sku.trim() || !price) {
      setError("Completa al menos nombre, SKU y precio.");
      return;
    }
    const priceNum = Number(price);
    if (Number.isNaN(priceNum) || priceNum <= 0) {
      setError("El precio debe ser mayor a 0.");
      return;
    }
    if (compareAtPrice.trim()) {
      const capNum = Number(compareAtPrice);
      if (Number.isNaN(capNum) || capNum <= priceNum) {
        setError(
          "El precio anterior debe ser un número mayor que el precio actual.",
        );
        return;
      }
    }
    if (!selectedSubcategoryId) {
      setError(
        "Esta categoría no tiene subcategorías. Crea una en la sección Categorías antes de publicar aquí.",
      );
      return;
    }
    if (!isCount(stockQty) || !isCount(minStock)) {
      setError("La cantidad en stock y el stock mínimo deben ser números enteros (0 o más).");
      return;
    }
    if (costPrice.trim() && !(Number(costPrice) >= 0)) {
      setError("El costo debe ser un número válido.");
      return;
    }
    const totalPhotos = existingImages.length + newFiles.length;
    if (mode === "create" && newFiles.length === 0) {
      setError("Sube al menos una foto del producto.");
      return;
    }
    if (mode === "edit" && totalPhotos === 0) {
      setError("El producto debe tener al menos una foto.");
      return;
    }
    if (totalPhotos > 8) {
      setError("Máximo 8 fotos por producto. Quita algunas.");
      return;
    }

    const fd = new FormData();
    fd.append("name", name.trim());
    fd.append("sku", sku.trim());
    fd.append("price", price);
    // Siempre se envía (aunque vaya vacío) para poder quitar la oferta al editar.
    fd.append("compareAtPrice", compareAtPrice.trim());
    fd.append("categoryId", activeCategory?.id ?? "");
    fd.append("subcategoryId", selectedSubcategoryId);
    fd.append("stock", STOCK_TO_API[stock]);
    fd.append("spec", spec.trim());
    fd.append("description", description.trim());
    // La ficha ampliada siempre se envía (aunque vaya vacía) para que al
    // borrar todos los bloques en edición el backend la deje en NULL.
    fd.append("details", JSON.stringify(cleanDetails(details)));
    // Siempre se envía: vacío significa "quitar el video"
    fd.append("videoUrl", videoUrl.trim());
    // Inventario: vacío = sin control de cantidad / mínimo general / sin proveedor.
    // Al editar sin esos datos no se envían (el servidor los deja como están).
    if (mode === "create" || inventory) {
      fd.append("stockQty", stockQty.trim());
      fd.append("minStock", minStock.trim());
      fd.append("supplierId", supplierId);
      if (isAdmin) fd.append("costPrice", costPrice.trim());
    }
    // La oferta termina al final de ese día (hora de Perú)
    fd.append(
      "offerEndsAt",
      compareAtPrice.trim() && offerEnd ? `${offerEnd}T23:59:59-05:00` : "",
    );
    newFiles.forEach((file) => fd.append("images", file));

    setSubmitting(true);
    const res = await onSubmit(fd);
    if (!res.ok) {
      setError(res.error ?? "No se pudo guardar.");
      setSubmitting(false);
    }
    // en éxito, la página padre navega a /admin/productos
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Nombre del producto
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sensor Ultrasónico HC-SR04"
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            SKU
          </label>
          <input
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="SEN-0104"
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Precio (S/)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="12.00"
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Precio anterior (S/) — opcional
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={compareAtPrice}
            onChange={(e) => setCompareAtPrice(e.target.value)}
            placeholder="Ej: 24.00"
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
          <p className="mt-1 font-mono text-[11px] text-text-muted">
            Si lo llenas (mayor que el precio actual), el producto sale con el
            precio tachado y entra en la sección <strong>Ofertas</strong> de la
            tienda. Déjalo vacío para quitar la oferta.
          </p>
          {compareAtPrice.trim() && (
            <div className="mt-3">
              <label className={fieldLabel} htmlFor="offer-end">
                La oferta termina el (opcional)
              </label>
              <input
                id="offer-end"
                type="date"
                value={offerEnd}
                onChange={(e) => setOfferEnd(e.target.value)}
                className={`${fieldInput} max-w-48`}
              />
              <p className="mt-1 font-mono text-[11px] text-text-muted">
                Al terminar ese día, el precio vuelve solo al precio anterior.
              </p>
            </div>
          )}
        </div>

        <fieldset className="grid gap-4 border border-border p-4 sm:col-span-2 sm:grid-cols-2">
          <legend className="px-1 font-display text-sm font-bold">Inventario y costo</legend>
          <div>
            <label className={fieldLabel} htmlFor="stock-qty">
              Unidades en stock
            </label>
            <input
              id="stock-qty"
              type="number"
              min="0"
              step="1"
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              placeholder="Vacío = sin control"
              className={fieldInput}
            />
            <p className="mt-1 font-mono text-[11px] text-text-muted">
              Cada venta descuenta sola y en 0 se marca Agotado. Vacío: no se
              controla la cantidad (útil para «Bajo pedido»).
            </p>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="min-stock">
              Stock mínimo (alerta)
            </label>
            <input
              id="min-stock"
              type="number"
              min="0"
              step="1"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              placeholder="Vacío = el general"
              className={fieldInput}
            />
            <p className="mt-1 font-mono text-[11px] text-text-muted">
              Con esta cantidad o menos, aparece en «Por reponer».
            </p>
          </div>
          <div>
            <label className={fieldLabel} htmlFor="supplier">
              Proveedor
            </label>
            <select
              id="supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className={fieldInput}
            >
              <option value="">Sin proveedor</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {isAdmin && (
            <div>
              <label className={fieldLabel} htmlFor="cost">
                Costo unitario (S/) — privado
              </label>
              <input
                id="cost"
                type="number"
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="Lo que te cuesta a ti"
                className={fieldInput}
              />
              <p className="mt-1 font-mono text-[11px] text-text-muted">
                {costPrice.trim() && Number(price) > 0 && Number(costPrice) >= 0
                  ? `Ganas S/ ${(Number(price) - Number(costPrice)).toFixed(2)} por unidad (${Math.round(((Number(price) - Number(costPrice)) / Number(price)) * 100)}% de margen).`
                  : "Solo lo ven los administradores. Sirve para el reporte de ganancias."}
              </p>
            </div>
          )}
        </fieldset>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Categoría
          </label>
          <select
            value={categoryId}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Subcategoría
          </label>
          <select
            value={selectedSubcategoryId}
            onChange={(e) => setSubcategoryId(e.target.value)}
            disabled={!activeCategory?.subcategories.length}
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent disabled:cursor-not-allowed disabled:text-text-muted"
          >
            {activeCategory?.subcategories.length ? (
              activeCategory.subcategories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))
            ) : (
              <option value="">Sin subcategorías — créalas primero</option>
            )}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Estado de stock
          </label>
          <div className="flex gap-2">
            {(["En stock", "Bajo pedido", "Agotado"] as const).map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setStock(s)}
                className={`border px-3 py-1.5 text-sm transition ${
                  stock === s
                    ? "border-accent bg-accent text-white"
                    : "border-border text-text-muted hover:border-accent hover:text-accent"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          {stockQty.trim() !== "" && (
            <p className="mt-1 font-mono text-[11px] text-text-muted">
              Con unidades registradas, «Agotado» y «En stock» se actualizan solos.
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Especificaciones (línea corta, ej: 2cm–400cm · 5V · Trigger/Echo)
          </label>
          <input
            value={spec}
            onChange={(e) => setSpec(e.target.value)}
            placeholder="2cm–400cm · 5V · Trigger/Echo"
            className="w-full border border-border bg-bg px-3 py-2 font-mono text-sm outline-none focus:border-accent"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Descripción
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            placeholder="Describe el producto, sus usos y datos importantes para el cliente."
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <DetailsEditor value={details} onChange={setDetails} />

        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Fotos del producto
          </label>
          <div className="flex flex-wrap gap-3">
            {existingImages.map((img, i) => (
              <div
                key={img.id}
                className="relative h-20 w-20 overflow-hidden border border-border bg-surface"
              >
                <ProductImage src={img.url} alt="Foto del producto" />
                {i === 0 ? (
                  <span className="absolute inset-x-0 bottom-0 bg-accent py-0.5 text-center text-[10px] font-medium text-white">
                    Principal
                  </span>
                ) : (
                  onReorderImages && (
                    <button
                      type="button"
                      onClick={() => void makeMainImage(img.id)}
                      className="absolute inset-x-0 bottom-0 bg-bg/95 py-0.5 text-center text-[10px] font-medium text-accent"
                    >
                      Hacer principal
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => removeExistingImage(img.id)}
                  aria-label="Quitar foto"
                  className="absolute right-0 top-0 flex h-5 w-5 items-center justify-center bg-bg/90 text-xs text-red-600"
                >
                  ×
                </button>
              </div>
            ))}
            {newFiles.map((file, i) => (
              <div
                key={`new-${i}`}
                className="relative h-20 w-20 overflow-hidden border border-accent bg-surface"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={URL.createObjectURL(file)}
                  alt={`Nueva foto ${i + 1}`}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removeNewFile(i)}
                  aria-label={`Quitar nueva foto ${i + 1}`}
                  className="absolute right-0 top-0 flex h-5 w-5 items-center justify-center bg-bg/90 text-xs text-red-600"
                >
                  ×
                </button>
              </div>
            ))}
            <label className="flex h-20 w-20 cursor-pointer items-center justify-center border border-dashed border-border text-center font-mono text-[10px] text-text-muted transition hover:border-accent hover:text-accent">
              + Subir
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <p className="mt-1 font-mono text-[11px] text-text-muted">
            La primera foto se usa como imagen principal. Máximo 8 fotos, 8&nbsp;MB
            cada una (JPG, PNG, WebP, GIF o HEIC).
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-text-muted">
            Video (URL de YouTube o Vimeo, opcional)
          </label>
          <input
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
          />
          <p className="mt-1 font-mono text-[11px] text-text-muted">
            Pega el enlace tal como lo copias de YouTube o Vimeo. Déjalo vacío para
            quitar el video.
          </p>
        </div>
      </div>

      {error && (
        <p className="mt-4 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-dark disabled:opacity-60"
        >
          {submitting
            ? "Guardando…"
            : mode === "create"
              ? "Publicar producto"
              : "Guardar cambios"}
        </button>
        <button
          type="button"
          onClick={() => router.push("/admin/productos")}
          className="border border-border px-5 py-2.5 text-sm font-medium text-text-muted transition hover:border-accent hover:text-accent"
        >
          Cancelar
        </button>

        {mode === "edit" && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="ml-auto border border-red-200 px-5 py-2.5 text-sm font-medium text-red-600 transition hover:border-red-400"
          >
            Eliminar producto
          </button>
        )}
      </div>
    </form>
  );
}
