-- ============================================================================
--  AMYTRONICS  ·  Esquema de base de datos (estado actual, en español)
--  Motor: PostgreSQL   ·   ORM: Prisma 6   ·   Hosting: Neon
--  Generado desde backend/prisma/schema.prisma el 2026-11-08
--  Actualizado el 2026-11-27 (usuarios del equipo y avisos por correo)
--  Actualizado el 2026-11-30 (inventario, proveedores, ofertas, reportes)
--
--  Convención de nombres: español en snake_case (tablas en plural).
--  El código usa nombres en inglés (modelos de Prisma); el schema.prisma los
--  conecta con estos nombres vía @map, por eso el backend no cambia.
--
--  Equivalencias  (código -> base de datos):
--    Tablas:   users -> usuarios · categories -> categorias ·
--              subcategories -> subcategorias · products -> productos ·
--              product_images -> imagenes_producto · orders -> pedidos ·
--              order_items -> detalle_pedido ·
--              store_settings -> configuracion_tienda · suppliers -> proveedores ·
--              inventory_movements -> movimientos_inventario ·
--              order_status_changes -> historial_estado_pedido
--    Enums:    Role -> rol · StockStatus -> estado_stock ·
--              PaymentMethod -> metodo_pago · OrderStatus -> estado_pedido ·
--              MovementType -> tipo_movimiento
--
--  Cómo verlo en Lucidchart:
--    Archivo  ->  Importar diagrama  ->  Base de datos  ->  "Importar desde SQL"
--    Elige PostgreSQL, pega/sube este archivo y Lucidchart dibuja el ERD solo
--    (tablas, columnas, PK/FK y las relaciones 1:N con pata de gallo).
--
--  Si el importador se queja de las 5 líneas "CREATE TYPE ... AS ENUM",
--  bórralas: las columnas de tipo enum quedarán como texto, sin afectar el ERD.
-- ============================================================================

-- CreateEnum
CREATE TYPE "rol" AS ENUM ('ADMINISTRADOR', 'PERSONAL');

-- CreateEnum
CREATE TYPE "estado_stock" AS ENUM ('EN_STOCK', 'AGOTADO', 'BAJO_PEDIDO');

-- CreateEnum
CREATE TYPE "metodo_pago" AS ENUM ('YAPE', 'PLIN');

-- CreateEnum
CREATE TYPE "estado_pedido" AS ENUM ('PENDIENTE_VERIFICACION', 'PAGO_VERIFICADO', 'RECHAZADO', 'ENVIADO', 'ENTREGADO');

-- CreateEnum
CREATE TYPE "tipo_movimiento" AS ENUM ('ENTRADA', 'VENTA', 'DEVOLUCION', 'AJUSTE');

-- ----------------------------------------------------------------------------
--  configuracion_tienda — Ajustes editables de la tienda (una sola fila, id = 'main')
-- ----------------------------------------------------------------------------
CREATE TABLE "configuracion_tienda" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "nombre_negocio" TEXT,
    "numero_yape" TEXT,
    "url_qr_yape" TEXT,
    "numero_plin" TEXT,
    "url_qr_plin" TEXT,
    "avisos_activos" BOOLEAN NOT NULL DEFAULT true,
    "nombre_aviso" TEXT,
    "correos_aviso" TEXT,
    "stock_minimo_general" INTEGER NOT NULL DEFAULT 5,
    "alertas_stock" BOOLEAN NOT NULL DEFAULT true,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracion_tienda_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  usuarios — Usuarios del panel de administración (login con JWT)
-- ----------------------------------------------------------------------------
CREATE TABLE "usuarios" (
    "id" TEXT NOT NULL,
    "correo" TEXT NOT NULL,
    "contrasena_hash" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "rol" "rol" NOT NULL DEFAULT 'ADMINISTRADOR',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version_sesion" INTEGER NOT NULL DEFAULT 0,
    "ultimo_acceso" TIMESTAMP(3),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  categorias — Categorías del catálogo
-- ----------------------------------------------------------------------------
CREATE TABLE "categorias" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categorias_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  subcategorias — Subcategorías (cada una pertenece a una categoría)
-- ----------------------------------------------------------------------------
CREATE TABLE "subcategorias" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "categoria_id" TEXT NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subcategorias_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  productos — Productos del catálogo
-- ----------------------------------------------------------------------------
CREATE TABLE "productos" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "precio" DECIMAL(10,2) NOT NULL,
    "precio_anterior" DECIMAL(10,2),
    "oferta_hasta" TIMESTAMP(3),
    "estado_stock" "estado_stock" NOT NULL DEFAULT 'EN_STOCK',
    "cantidad_stock" INTEGER,
    "stock_minimo" INTEGER,
    "precio_costo" DECIMAL(10,2),
    "proveedor_id" TEXT,
    "especificacion" TEXT,
    "descripcion" TEXT,
    "detalles" JSONB,
    "url_video" TEXT,
    "categoria_id" TEXT NOT NULL,
    "subcategoria_id" TEXT NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  imagenes_producto — Fotos de cada producto (galería ordenada)
-- ----------------------------------------------------------------------------
CREATE TABLE "imagenes_producto" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "producto_id" TEXT NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imagenes_producto_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  pedidos — Pedidos recibidos (pago por Yape / Plin con comprobante)
-- ----------------------------------------------------------------------------
CREATE TABLE "pedidos" (
    "id" TEXT NOT NULL,
    "numero_pedido" TEXT NOT NULL,
    "nombre_cliente" TEXT NOT NULL,
    "telefono_cliente" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "distrito" TEXT,
    "metodo_pago" "metodo_pago" NOT NULL,
    "url_comprobante" TEXT NOT NULL,
    "estado" "estado_pedido" NOT NULL DEFAULT 'PENDIENTE_VERIFICACION',
    "total" DECIMAL(10,2) NOT NULL,
    "aviso_enviado_en" TIMESTAMP(3),
    "aviso_error" TEXT,
    "nota_interna" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pedidos_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  detalle_pedido — Líneas de cada pedido (guardan copia de nombre/precio)
-- ----------------------------------------------------------------------------
CREATE TABLE "detalle_pedido" (
    "id" TEXT NOT NULL,
    "pedido_id" TEXT NOT NULL,
    "producto_id" TEXT,
    "nombre" TEXT NOT NULL,
    "sku" TEXT,
    "precio" DECIMAL(10,2) NOT NULL,
    "precio_costo" DECIMAL(10,2),
    "cantidad" INTEGER NOT NULL,

    CONSTRAINT "detalle_pedido_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  proveedores — A quién se le compra cada producto
-- ----------------------------------------------------------------------------
CREATE TABLE "proveedores" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "contacto" TEXT,
    "telefono" TEXT,
    "correo" TEXT,
    "notas" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  movimientos_inventario — Historial de cada cambio de stock (+ entra, - sale)
-- ----------------------------------------------------------------------------
CREATE TABLE "movimientos_inventario" (
    "id" TEXT NOT NULL,
    "producto_id" TEXT NOT NULL,
    "tipo" "tipo_movimiento" NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "stock_resultante" INTEGER NOT NULL,
    "nota" TEXT,
    "pedido_id" TEXT,
    "numero_pedido" TEXT,
    "usuario" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- ----------------------------------------------------------------------------
--  historial_estado_pedido — Quién cambió el estado de un pedido y cuándo
-- ----------------------------------------------------------------------------
CREATE TABLE "historial_estado_pedido" (
    "id" TEXT NOT NULL,
    "pedido_id" TEXT NOT NULL,
    "estado" "estado_pedido" NOT NULL,
    "usuario" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_estado_pedido_pkey" PRIMARY KEY ("id")
);

-- ---------------------------------------------------------------------------
--  Índices y claves únicas
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "usuarios_correo_key" ON "usuarios"("correo");
CREATE UNIQUE INDEX "categorias_slug_key" ON "categorias"("slug");
CREATE UNIQUE INDEX "subcategorias_categoria_id_slug_key" ON "subcategorias"("categoria_id", "slug");
CREATE UNIQUE INDEX "productos_slug_key" ON "productos"("slug");
CREATE UNIQUE INDEX "productos_sku_key" ON "productos"("sku");
CREATE INDEX "productos_categoria_id_idx" ON "productos"("categoria_id");
CREATE INDEX "productos_subcategoria_id_idx" ON "productos"("subcategoria_id");
CREATE UNIQUE INDEX "pedidos_numero_pedido_key" ON "pedidos"("numero_pedido");
CREATE INDEX "productos_proveedor_id_idx" ON "productos"("proveedor_id");
CREATE INDEX "pedidos_creado_en_idx" ON "pedidos"("creado_en");
CREATE INDEX "detalle_pedido_producto_id_idx" ON "detalle_pedido"("producto_id");
CREATE INDEX "movimientos_inventario_producto_id_creado_en_idx" ON "movimientos_inventario"("producto_id", "creado_en");
CREATE INDEX "movimientos_inventario_pedido_id_idx" ON "movimientos_inventario"("pedido_id");
CREATE INDEX "movimientos_inventario_creado_en_idx" ON "movimientos_inventario"("creado_en");
CREATE INDEX "historial_estado_pedido_pedido_id_idx" ON "historial_estado_pedido"("pedido_id");

-- ---------------------------------------------------------------------------
--  Relaciones (claves foráneas)  ·  todas 1:N
-- ---------------------------------------------------------------------------

-- categorias 1 --- N subcategorias   (al borrar la categoría se borran sus subcategorías)
ALTER TABLE "subcategorias" ADD CONSTRAINT "subcategorias_categoria_id_fkey"
    FOREIGN KEY ("categoria_id") REFERENCES "categorias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- categorias 1 --- N productos       (no se puede borrar una categoría con productos)
ALTER TABLE "productos" ADD CONSTRAINT "productos_categoria_id_fkey"
    FOREIGN KEY ("categoria_id") REFERENCES "categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- subcategorias 1 --- N productos    (no se puede borrar una subcategoría con productos)
ALTER TABLE "productos" ADD CONSTRAINT "productos_subcategoria_id_fkey"
    FOREIGN KEY ("subcategoria_id") REFERENCES "subcategorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- productos 1 --- N imagenes_producto (al borrar el producto se borran sus fotos)
ALTER TABLE "imagenes_producto" ADD CONSTRAINT "imagenes_producto_producto_id_fkey"
    FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- pedidos 1 --- N detalle_pedido     (al borrar el pedido se borran sus líneas)
ALTER TABLE "detalle_pedido" ADD CONSTRAINT "detalle_pedido_pedido_id_fkey"
    FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- productos 1 --- N detalle_pedido   (si se borra el producto, la línea queda con producto_id = NULL)
ALTER TABLE "detalle_pedido" ADD CONSTRAINT "detalle_pedido_producto_id_fkey"
    FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- proveedores 1 --- N productos      (al borrar el proveedor, el producto queda sin proveedor)
ALTER TABLE "productos" ADD CONSTRAINT "productos_proveedor_id_fkey"
    FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- productos 1 --- N movimientos_inventario (al borrar el producto se borra su historial)
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_producto_id_fkey"
    FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- pedidos 1 --- N historial_estado_pedido (al borrar el pedido se borra su historial)
ALTER TABLE "historial_estado_pedido" ADD CONSTRAINT "historial_estado_pedido_pedido_id_fkey"
    FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
