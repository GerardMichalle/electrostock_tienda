import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { slugify } from "../utils/slugify";
import { removeUpload, saveUploads } from "../middleware/upload";
import { toEmbedUrl } from "../utils/video";

const MAX_IMAGES = 8;
const MAX_PRICE = 99_999_999; // cabe en Decimal(10,2)

const stockEnum = z.enum(["EN_STOCK", "AGOTADO", "BAJO_PEDIDO"]);

/**
 * Campo de dinero opcional que llega como string en el multipart.
 * "" / null / undefined → null (limpiar); un número > 0 → ese número.
 */
const optionalMoney = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? null : v),
  z.union([
    z.null(),
    z.coerce
      .number()
      .positive("El precio anterior debe ser mayor a 0.")
      .max(MAX_PRICE, "El precio anterior es demasiado alto."),
  ]),
);

/** Precio obligatorio: un texto vacío NO debe convertirse en 0. */
const requiredMoney = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.coerce
    .number({ invalid_type_error: "Ingresa un precio válido." })
    .positive("El precio debe ser mayor a 0.")
    .max(MAX_PRICE, "El precio es demasiado alto."),
);

// ---------- Ficha ampliada (columna Product.details, JSON opcional) ----------

const shortText = z.string().max(2000);

const productDetailsSchema = z.object({
  info: z.string().max(8000).optional(),
  advantages: z
    .array(z.object({ title: shortText, body: shortText }))
    .max(40)
    .optional(),
  benefits: z.array(shortText).max(40).optional(),
  applications: z.array(shortText).max(40).optional(),
  techSpecs: z
    .array(z.object({ label: shortText, value: shortText }))
    .max(60)
    .optional(),
});

type ProductDetails = z.infer<typeof productDetailsSchema>;

/**
 * `details` llega como string JSON dentro del multipart. Lo parsea; si no es
 * JSON válido devuelve el valor tal cual para que zod lo rechace con un 400.
 */
function parseDetailsField(val: unknown): unknown {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

/**
 * Limpia la ficha: recorta textos, descarta filas incompletas. Si al final no
 * queda nada, devuelve `Prisma.DbNull` para dejar la columna en NULL (así la
 * página del producto usa el diseño simple).
 */
function normalizeDetails(
  d: ProductDetails | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (d === undefined) return undefined;

  const info = d.info?.trim();
  const advantages = (d.advantages ?? [])
    .map((a) => ({ title: a.title.trim(), body: a.body.trim() }))
    .filter((a) => a.title && a.body);
  const benefits = (d.benefits ?? []).map((s) => s.trim()).filter(Boolean);
  const applications = (d.applications ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const techSpecs = (d.techSpecs ?? [])
    .map((t) => ({ label: t.label.trim(), value: t.value.trim() }))
    .filter((t) => t.label && t.value);

  const clean = {
    ...(info ? { info } : {}),
    ...(advantages.length ? { advantages } : {}),
    ...(benefits.length ? { benefits } : {}),
    ...(applications.length ? { applications } : {}),
    ...(techSpecs.length ? { techSpecs } : {}),
  };

  return Object.keys(clean).length
    ? (clean as Prisma.InputJsonValue)
    : Prisma.DbNull;
}

// ---------- Listado público con filtros ----------

/** La query puede llegar como texto, lista u objeto: solo aceptamos texto. */
const queryText = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value.slice(0, 4000) : undefined;

const queryInt = (value: unknown, fallback: number, max: number): number => {
  const n = Math.floor(Number(queryText(value)));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
};

export async function listProducts(req: Request, res: Response) {
  const category = queryText(req.query.category);
  const subcategory = queryText(req.query.subcategory);
  const search = queryText(req.query.search)?.slice(0, 100);
  // ?ids=a,b,c → lo usa el carrito para refrescar precios y stock
  const ids = queryText(req.query.ids)?.split(",").filter(Boolean).slice(0, 100);

  const where: Prisma.ProductWhereInput = {};
  if (ids) where.id = { in: ids };
  if (category) where.category = { slug: category };
  if (subcategory) where.subcategory = { slug: subcategory };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { sku: { contains: search, mode: "insensitive" } },
    ];
  }

  const page = queryInt(req.query.page, 1, 100_000);
  const take = ids ? 100 : queryInt(req.query.pageSize, 24, 100);
  const skip = (page - 1) * take;

  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { images: { orderBy: { order: "asc" } }, category: true, subcategory: true },
      // `id` desempata: sin él, la paginación puede repetir u omitir productos
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      skip,
    }),
    prisma.product.count({ where }),
  ]);

  res.json({ items, total, page, pageSize: take });
}

export async function getProductBySlug(req: Request, res: Response) {
  const product = await prisma.product.findUnique({
    where: { slug: req.params.slug },
    include: { images: { orderBy: { order: "asc" } }, category: true, subcategory: true },
  });
  if (!product) throw new HttpError(404, "Producto no encontrado.");
  res.json(product);
}

// ---------- Admin: crear / editar / eliminar ----------

const productInputSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(200),
  sku: z.string().trim().min(1, "El SKU es obligatorio.").max(60),
  price: requiredMoney,
  compareAtPrice: optionalMoney.optional(),
  categoryId: z.string().min(1),
  subcategoryId: z.string().min(1),
  stock: stockEnum,
  spec: z.string().max(300).optional(),
  description: z.string().max(8000).optional(),
  details: z.preprocess(parseDetailsField, productDetailsSchema.optional()),
  videoUrl: z.string().trim().max(500).optional(),
});

/** undefined = no se envió · "" = quitar el video · enlace = formato embed. */
function resolveVideo(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (!value) return null;
  const embed = toEmbedUrl(value);
  if (!embed) throw new HttpError(400, "El video debe ser un enlace de YouTube o Vimeo.");
  return embed;
}

/** Dos productos distintos pueden generar el mismo slug ("AB 1" y "AB-1"). */
async function uniqueSlug(text: string): Promise<string> {
  const base = slugify(text) || "producto";
  let slug = base;
  for (let n = 2; await prisma.product.findUnique({ where: { slug } }); n++) {
    slug = `${base}-${n}`;
  }
  return slug;
}

export async function createProduct(req: Request, res: Response) {
  const parsed = productInputSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const data = parsed.data;

  const subcategory = await prisma.subcategory.findUnique({
    where: { id: data.subcategoryId },
  });
  if (!subcategory || subcategory.categoryId !== data.categoryId) {
    throw new HttpError(400, "La subcategoría no pertenece a la categoría indicada.");
  }

  const skuTaken = await prisma.product.findUnique({ where: { sku: data.sku } });
  if (skuTaken) throw new HttpError(409, "Ya existe un producto con ese SKU.");

  if (data.compareAtPrice != null && data.compareAtPrice <= data.price) {
    throw new HttpError(
      400,
      "El precio anterior debe ser mayor que el precio actual (si no, no es una oferta).",
    );
  }

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) {
    throw new HttpError(400, "Sube al menos una foto del producto.");
  }

  const videoUrl = resolveVideo(data.videoUrl);
  const slug = await uniqueSlug(`${data.name}-${data.sku}`);
  const imageUrls = await saveUploads(files, "products");

  const product = await prisma.product.create({
    data: {
      name: data.name,
      sku: data.sku,
      slug,
      price: data.price,
      compareAtPrice: data.compareAtPrice ?? null,
      categoryId: data.categoryId,
      subcategoryId: data.subcategoryId,
      stock: data.stock,
      spec: data.spec,
      description: data.description,
      details: normalizeDetails(data.details),
      videoUrl,
      images: {
        create: imageUrls.map((url, index) => ({ url, order: index })),
      },
    },
    include: { images: true },
  });

  res.status(201).json(product);
}

export async function updateProduct(req: Request, res: Response) {
  const { id } = req.params;
  const parsed = productInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const data = parsed.data;

  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) throw new HttpError(404, "Producto no encontrado.");

  if (data.sku && data.sku !== product.sku) {
    const skuTaken = await prisma.product.findUnique({ where: { sku: data.sku } });
    if (skuTaken) throw new HttpError(409, "Ya existe un producto con ese SKU.");
  }

  if (data.compareAtPrice != null) {
    const effectivePrice = data.price ?? Number(product.price);
    if (data.compareAtPrice <= effectivePrice) {
      throw new HttpError(
        400,
        "El precio anterior debe ser mayor que el precio actual (si no, no es una oferta).",
      );
    }
  }

  // Si cambia la categoría y/o la subcategoría, verifica que sigan siendo
  // coherentes entre sí (misma regla que en createProduct).
  if (data.categoryId || data.subcategoryId) {
    const nextCategoryId = data.categoryId ?? product.categoryId;
    const nextSubcategoryId = data.subcategoryId ?? product.subcategoryId;
    const sub = await prisma.subcategory.findUnique({ where: { id: nextSubcategoryId } });
    if (!sub || sub.categoryId !== nextCategoryId) {
      throw new HttpError(400, "La subcategoría no pertenece a la categoría indicada.");
    }
  }

  const videoUrl = resolveVideo(data.videoUrl);

  // Si sube el precio por encima del "precio anterior", la oferta deja de existir.
  let compareAtPrice = data.compareAtPrice;
  if (
    compareAtPrice === undefined &&
    data.price !== undefined &&
    product.compareAtPrice &&
    Number(product.compareAtPrice) <= data.price
  ) {
    compareAtPrice = null;
  }

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  let nextOrder = 0;
  if (files.length > 0) {
    const current = await prisma.productImage.aggregate({
      where: { productId: id },
      _count: true,
      _max: { order: true },
    });
    if (current._count + files.length > MAX_IMAGES) {
      throw new HttpError(400, `Máximo ${MAX_IMAGES} fotos por producto.`);
    }
    nextOrder = (current._max.order ?? -1) + 1;
  }
  const newImageUrls = files.length > 0 ? await saveUploads(files, "products") : [];

  const updated = await prisma.product.update({
    where: { id },
    data: {
      name: data.name,
      sku: data.sku,
      price: data.price,
      // undefined = no se envió; null = limpiar; número = fijar
      compareAtPrice,
      categoryId: data.categoryId,
      subcategoryId: data.subcategoryId,
      stock: data.stock,
      spec: data.spec,
      description: data.description,
      details: normalizeDetails(data.details),
      videoUrl,
      ...(newImageUrls.length > 0
        ? {
            images: {
              create: newImageUrls.map((url, index) => ({ url, order: nextOrder + index })),
            },
          }
        : {}),
    },
    include: { images: { orderBy: { order: "asc" } } },
  });

  res.json(updated);
}

export async function deleteProduct(req: Request, res: Response) {
  const { id } = req.params;
  const product = await prisma.product.findUnique({
    where: { id },
    include: { images: true },
  });
  if (!product) throw new HttpError(404, "Producto no encontrado.");

  // Los ítems de pedidos que referencian este producto conservan su copia de
  // nombre/precio/cantidad; al borrarlo su `productId` queda en null
  // (onDelete: SetNull en el schema), así el historial de pedidos no se rompe.
  await prisma.product.delete({ where: { id } });

  // Limpia las fotos de Cloudinary (las filas se borran en cascada). Si algo
  // falla acá el producto ya se borró: no rompemos la respuesta por eso.
  await Promise.allSettled(product.images.map((img) => removeUpload(img.url)));
  res.status(204).send();
}

export async function deleteProductImage(req: Request, res: Response) {
  const { imageId } = req.params;
  const image = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!image) throw new HttpError(404, "Imagen no encontrada.");
  const total = await prisma.productImage.count({ where: { productId: image.productId } });
  if (total <= 1) {
    throw new HttpError(
      409,
      "Es la única foto. Sube otra, guarda los cambios y luego quita esta.",
    );
  }
  await prisma.productImage.delete({ where: { id: imageId } });
  await removeUpload(image.url);
  res.status(204).send();
}

const imageOrderSchema = z.object({
  imageIds: z.array(z.string().min(1)).min(1).max(40),
});

/** Reordena las fotos; la primera de la lista es la foto principal. */
export async function reorderProductImages(req: Request, res: Response) {
  const parsed = imageOrderSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Orden de fotos inválido.");
  const { imageIds } = parsed.data;

  const images = await prisma.productImage.findMany({ where: { productId: req.params.id } });
  const own = new Set(images.map((i) => i.id));
  if (
    imageIds.length !== own.size ||
    new Set(imageIds).size !== own.size ||
    !imageIds.every((id) => own.has(id))
  ) {
    throw new HttpError(400, "La lista no coincide con las fotos del producto.");
  }

  await prisma.$transaction(
    imageIds.map((id, order) => prisma.productImage.update({ where: { id }, data: { order } })),
  );
  res.status(204).send();
}
