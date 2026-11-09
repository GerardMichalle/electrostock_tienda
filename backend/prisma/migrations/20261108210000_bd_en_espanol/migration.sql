-- ============================================================================
--  Base de datos en español (snake_case)
--
--  Solo RENOMBRA tablas, columnas, enums, índices y claves. No borra ni crea
--  datos: todo lo que ya existe se conserva tal cual.
--  El código (modelos/campos de Prisma) no cambia: el schema.prisma conecta
--  los nombres en inglés del código con estos nombres en español vía @map.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. Enums (tipo y valores)
-- ---------------------------------------------------------------------------
ALTER TYPE "Role" RENAME TO "rol";
ALTER TYPE "StockStatus" RENAME TO "estado_stock";
ALTER TYPE "PaymentMethod" RENAME TO "metodo_pago";
ALTER TYPE "OrderStatus" RENAME TO "estado_pedido";

ALTER TYPE "rol" RENAME VALUE 'ADMIN' TO 'ADMINISTRADOR';
ALTER TYPE "rol" RENAME VALUE 'STAFF' TO 'PERSONAL';

-- ---------------------------------------------------------------------------
--  2. Tablas
-- ---------------------------------------------------------------------------
ALTER TABLE "store_settings" RENAME TO "configuracion_tienda";
ALTER TABLE "users" RENAME TO "usuarios";
ALTER TABLE "categories" RENAME TO "categorias";
ALTER TABLE "subcategories" RENAME TO "subcategorias";
ALTER TABLE "products" RENAME TO "productos";
ALTER TABLE "product_images" RENAME TO "imagenes_producto";
ALTER TABLE "orders" RENAME TO "pedidos";
ALTER TABLE "order_items" RENAME TO "detalle_pedido";

-- ---------------------------------------------------------------------------
--  3. Columnas
-- ---------------------------------------------------------------------------

-- configuracion_tienda
ALTER TABLE "configuracion_tienda" RENAME COLUMN "businessName" TO "nombre_negocio";
ALTER TABLE "configuracion_tienda" RENAME COLUMN "yapeNumber" TO "numero_yape";
ALTER TABLE "configuracion_tienda" RENAME COLUMN "yapeQrUrl" TO "url_qr_yape";
ALTER TABLE "configuracion_tienda" RENAME COLUMN "plinNumber" TO "numero_plin";
ALTER TABLE "configuracion_tienda" RENAME COLUMN "plinQrUrl" TO "url_qr_plin";
ALTER TABLE "configuracion_tienda" RENAME COLUMN "updatedAt" TO "actualizado_en";

-- usuarios
ALTER TABLE "usuarios" RENAME COLUMN "email" TO "correo";
ALTER TABLE "usuarios" RENAME COLUMN "passwordHash" TO "contrasena_hash";
ALTER TABLE "usuarios" RENAME COLUMN "name" TO "nombre";
ALTER TABLE "usuarios" RENAME COLUMN "role" TO "rol";
ALTER TABLE "usuarios" RENAME COLUMN "createdAt" TO "creado_en";
ALTER TABLE "usuarios" RENAME COLUMN "updatedAt" TO "actualizado_en";

-- categorias
ALTER TABLE "categorias" RENAME COLUMN "name" TO "nombre";
ALTER TABLE "categorias" RENAME COLUMN "description" TO "descripcion";
ALTER TABLE "categorias" RENAME COLUMN "order" TO "orden";
ALTER TABLE "categorias" RENAME COLUMN "createdAt" TO "creado_en";
ALTER TABLE "categorias" RENAME COLUMN "updatedAt" TO "actualizado_en";

-- subcategorias
ALTER TABLE "subcategorias" RENAME COLUMN "name" TO "nombre";
ALTER TABLE "subcategorias" RENAME COLUMN "order" TO "orden";
ALTER TABLE "subcategorias" RENAME COLUMN "categoryId" TO "categoria_id";
ALTER TABLE "subcategorias" RENAME COLUMN "createdAt" TO "creado_en";
ALTER TABLE "subcategorias" RENAME COLUMN "updatedAt" TO "actualizado_en";

-- productos
ALTER TABLE "productos" RENAME COLUMN "name" TO "nombre";
ALTER TABLE "productos" RENAME COLUMN "price" TO "precio";
ALTER TABLE "productos" RENAME COLUMN "compareAtPrice" TO "precio_anterior";
ALTER TABLE "productos" RENAME COLUMN "stock" TO "estado_stock";
ALTER TABLE "productos" RENAME COLUMN "spec" TO "especificacion";
ALTER TABLE "productos" RENAME COLUMN "description" TO "descripcion";
ALTER TABLE "productos" RENAME COLUMN "details" TO "detalles";
ALTER TABLE "productos" RENAME COLUMN "videoUrl" TO "url_video";
ALTER TABLE "productos" RENAME COLUMN "categoryId" TO "categoria_id";
ALTER TABLE "productos" RENAME COLUMN "subcategoryId" TO "subcategoria_id";
ALTER TABLE "productos" RENAME COLUMN "createdAt" TO "creado_en";
ALTER TABLE "productos" RENAME COLUMN "updatedAt" TO "actualizado_en";

-- imagenes_producto
ALTER TABLE "imagenes_producto" RENAME COLUMN "order" TO "orden";
ALTER TABLE "imagenes_producto" RENAME COLUMN "productId" TO "producto_id";
ALTER TABLE "imagenes_producto" RENAME COLUMN "createdAt" TO "creado_en";

-- pedidos
ALTER TABLE "pedidos" RENAME COLUMN "orderNumber" TO "numero_pedido";
ALTER TABLE "pedidos" RENAME COLUMN "customerName" TO "nombre_cliente";
ALTER TABLE "pedidos" RENAME COLUMN "customerPhone" TO "telefono_cliente";
ALTER TABLE "pedidos" RENAME COLUMN "address" TO "direccion";
ALTER TABLE "pedidos" RENAME COLUMN "district" TO "distrito";
ALTER TABLE "pedidos" RENAME COLUMN "paymentMethod" TO "metodo_pago";
ALTER TABLE "pedidos" RENAME COLUMN "receiptUrl" TO "url_comprobante";
ALTER TABLE "pedidos" RENAME COLUMN "status" TO "estado";
ALTER TABLE "pedidos" RENAME COLUMN "createdAt" TO "creado_en";
ALTER TABLE "pedidos" RENAME COLUMN "updatedAt" TO "actualizado_en";

-- detalle_pedido
ALTER TABLE "detalle_pedido" RENAME COLUMN "orderId" TO "pedido_id";
ALTER TABLE "detalle_pedido" RENAME COLUMN "productId" TO "producto_id";
ALTER TABLE "detalle_pedido" RENAME COLUMN "name" TO "nombre";
ALTER TABLE "detalle_pedido" RENAME COLUMN "price" TO "precio";
ALTER TABLE "detalle_pedido" RENAME COLUMN "qty" TO "cantidad";

-- ---------------------------------------------------------------------------
--  4. Claves primarias (renombrar la PK también renombra su índice)
-- ---------------------------------------------------------------------------
ALTER TABLE "configuracion_tienda" RENAME CONSTRAINT "store_settings_pkey" TO "configuracion_tienda_pkey";
ALTER TABLE "usuarios" RENAME CONSTRAINT "users_pkey" TO "usuarios_pkey";
ALTER TABLE "categorias" RENAME CONSTRAINT "categories_pkey" TO "categorias_pkey";
ALTER TABLE "subcategorias" RENAME CONSTRAINT "subcategories_pkey" TO "subcategorias_pkey";
ALTER TABLE "productos" RENAME CONSTRAINT "products_pkey" TO "productos_pkey";
ALTER TABLE "imagenes_producto" RENAME CONSTRAINT "product_images_pkey" TO "imagenes_producto_pkey";
ALTER TABLE "pedidos" RENAME CONSTRAINT "orders_pkey" TO "pedidos_pkey";
ALTER TABLE "detalle_pedido" RENAME CONSTRAINT "order_items_pkey" TO "detalle_pedido_pkey";

-- ---------------------------------------------------------------------------
--  5. Índices y claves únicas
-- ---------------------------------------------------------------------------
ALTER INDEX "users_email_key" RENAME TO "usuarios_correo_key";
ALTER INDEX "categories_slug_key" RENAME TO "categorias_slug_key";
ALTER INDEX "subcategories_categoryId_slug_key" RENAME TO "subcategorias_categoria_id_slug_key";
ALTER INDEX "products_slug_key" RENAME TO "productos_slug_key";
ALTER INDEX "products_sku_key" RENAME TO "productos_sku_key";
ALTER INDEX "products_categoryId_idx" RENAME TO "productos_categoria_id_idx";
ALTER INDEX "products_subcategoryId_idx" RENAME TO "productos_subcategoria_id_idx";
ALTER INDEX "orders_orderNumber_key" RENAME TO "pedidos_numero_pedido_key";

-- ---------------------------------------------------------------------------
--  6. Claves foráneas
-- ---------------------------------------------------------------------------
ALTER TABLE "subcategorias" RENAME CONSTRAINT "subcategories_categoryId_fkey" TO "subcategorias_categoria_id_fkey";
ALTER TABLE "productos" RENAME CONSTRAINT "products_categoryId_fkey" TO "productos_categoria_id_fkey";
ALTER TABLE "productos" RENAME CONSTRAINT "products_subcategoryId_fkey" TO "productos_subcategoria_id_fkey";
ALTER TABLE "imagenes_producto" RENAME CONSTRAINT "product_images_productId_fkey" TO "imagenes_producto_producto_id_fkey";
ALTER TABLE "detalle_pedido" RENAME CONSTRAINT "order_items_orderId_fkey" TO "detalle_pedido_pedido_id_fkey";
ALTER TABLE "detalle_pedido" RENAME CONSTRAINT "order_items_productId_fkey" TO "detalle_pedido_producto_id_fkey";
