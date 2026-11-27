-- Solo agrega columnas (todas con valor por defecto o opcionales): no borra ni
-- modifica datos existentes.

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "activo" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ultimo_acceso" TIMESTAMP(3),
ADD COLUMN     "version_sesion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "configuracion_tienda" ADD COLUMN     "avisos_activos" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "correos_aviso" TEXT,
ADD COLUMN     "nombre_aviso" TEXT;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "aviso_enviado_en" TIMESTAMP(3),
ADD COLUMN     "aviso_error" TEXT;

-- AlterTable
ALTER TABLE "detalle_pedido" ADD COLUMN     "sku" TEXT;
