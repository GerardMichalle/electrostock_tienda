-- Solo agrega tablas, columnas e indices (opcionales o con valor por defecto):
-- no borra ni modifica datos existentes.

-- CreateEnum
CREATE TYPE "tipo_movimiento" AS ENUM ('ENTRADA', 'VENTA', 'DEVOLUCION', 'AJUSTE');

-- AlterTable
ALTER TABLE "configuracion_tienda" ADD COLUMN     "alertas_stock" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "stock_minimo_general" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "detalle_pedido" ADD COLUMN     "precio_costo" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "nota_interna" TEXT;

-- AlterTable
ALTER TABLE "productos" ADD COLUMN     "cantidad_stock" INTEGER,
ADD COLUMN     "oferta_hasta" TIMESTAMP(3),
ADD COLUMN     "precio_costo" DECIMAL(10,2),
ADD COLUMN     "proveedor_id" TEXT,
ADD COLUMN     "stock_minimo" INTEGER;

-- CreateTable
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

-- CreateTable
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

-- CreateTable
CREATE TABLE "historial_estado_pedido" (
    "id" TEXT NOT NULL,
    "pedido_id" TEXT NOT NULL,
    "estado" "estado_pedido" NOT NULL,
    "usuario" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_estado_pedido_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "movimientos_inventario_producto_id_creado_en_idx" ON "movimientos_inventario"("producto_id", "creado_en");

-- CreateIndex
CREATE INDEX "movimientos_inventario_pedido_id_idx" ON "movimientos_inventario"("pedido_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_creado_en_idx" ON "movimientos_inventario"("creado_en");

-- CreateIndex
CREATE INDEX "historial_estado_pedido_pedido_id_idx" ON "historial_estado_pedido"("pedido_id");

-- CreateIndex
CREATE INDEX "detalle_pedido_producto_id_idx" ON "detalle_pedido"("producto_id");

-- CreateIndex
CREATE INDEX "pedidos_creado_en_idx" ON "pedidos"("creado_en");

-- CreateIndex
CREATE INDEX "productos_proveedor_id_idx" ON "productos"("proveedor_id");

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historial_estado_pedido" ADD CONSTRAINT "historial_estado_pedido_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
