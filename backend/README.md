# Backend — AMYTRONICS

API REST en Node.js + TypeScript + Express, con PostgreSQL vía Prisma.

## Stack

- Node.js + TypeScript + Express
- PostgreSQL + Prisma ORM
- Autenticación con JWT (bcrypt para contraseñas)
- Subida de archivos con Multer (fotos de producto y comprobantes de pago
  Yape/Plin), guardados en `uploads/` y servidos como estáticos

## 1. Requisitos previos

- Node.js 18+
- Una base de datos PostgreSQL. Opciones rápidas y gratuitas para
  arrancar sin instalar nada localmente:
  - [Neon](https://neon.tech) (recomendado, tiene capa gratuita generosa)
  - [Supabase](https://supabase.com)
  - o Postgres local si ya lo tienes instalado

## 2. Instalación

```bash
cd backend
npm install
```

## 3. Variables de entorno

Copia `.env.example` a `.env` y completa los valores:

```bash
cp .env.example .env
```

- `DATABASE_URL`: la cadena de conexión de tu base de datos Postgres (Neon
  o Supabase te la dan lista para copiar en su panel).
- `JWT_SECRET`: cualquier cadena larga y aleatoria. Puedes generar una con:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `CORS_ORIGIN`: la URL de tu frontend (`http://localhost:3000` en
  desarrollo; agrega también tu dominio de Vercel en producción, separado
  por coma).

## 4. Generar el cliente de Prisma y crear las tablas

```bash
npx prisma generate
npx prisma migrate dev --name init
```

Esto crea todas las tablas (`categorias`, `subcategorias`, `productos`,
`imagenes_producto`, `usuarios`, `pedidos`, `detalle_pedido`,
`configuracion_tienda`) en tu base de datos.

> Las tablas y columnas están en español (snake_case) al abrir la base con SQL.
> El código sigue usando los nombres en inglés de los modelos de Prisma
> (`Product`, `Order`…): `prisma/schema.prisma` los conecta con `@map`/`@@map`.
> Las equivalencias están en el encabezado de `amytronics-db.sql`.

## 5. Cargar datos iniciales (seed)

```bash
npx prisma db seed
# si eso falla con un error de "rootDir", usa:
npm run seed
```

Esto crea:
- Las categorías y subcategorías (Sensores, Actuadores, Controladores,
  con sus mismas subcategorías del frontend).
- Un usuario admin. **Con una base en tu PC** y sin `ADMIN_PASSWORD`, es
  `admin@electrostock.pe / admin1234` (solo para desarrollo). Con una base
  remota hay que definir `ADMIN_EMAIL` y `ADMIN_PASSWORD`.
- El seed **nunca cambia la contraseña de un usuario que ya existe**. Para
  recuperar el acceso: `RESET_ADMIN_PASSWORD=true` junto con `ADMIN_EMAIL` y
  `ADMIN_PASSWORD`.
- El seed completo (con productos de ejemplo) se niega a correr en una base
  remota, salvo con `SEED_ALLOW_REMOTE=true`.
- **14 productos de ejemplo** (los mismos del frontend). Si la carpeta
  `frontend/` está al lado, el seed copia sus fotos de demo a
  `uploads/products/`; si no, usa un placeholder.

## 6. Correr en desarrollo

```bash
npm run dev
```

La API queda en `http://localhost:4000`. Pruebas rápidas:
```bash
curl http://localhost:4000/health
curl http://localhost:4000/api/categories
curl http://localhost:4000/api/products

# login (devuelve un token) — usuario de desarrollo local
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@electrostock.pe","password":"admin1234"}'
```

## Roles del panel

| | Administrador (`ADMIN`) | Personal (`STAFF`) |
|---|---|---|
| Productos, categorías, inventario, ofertas | ✅ | ✅ |
| Proveedores (crear y editar) | ✅ | ✅ |
| Eliminar proveedores | ✅ | — |
| Ver pedidos y clientes, cambiar estado, notas, reenviar aviso | ✅ | ✅ |
| Borrar pedidos | ✅ | — |
| Costo de los productos y Reportes (ganancias) | ✅ | — |
| Datos de pago (Yape / Plin) | ✅ | — |
| Alertas (correo y stock mínimo) | ✅ | — |
| Usuarios del panel | ✅ | — |

La API consulta el usuario en cada petición: al desactivarlo, eliminarlo,
cambiarle el rol o la contraseña, sus sesiones dejan de servir al instante.
Siempre queda al menos un administrador activo.

## Inventario (stock por cantidad)

- Un producto **sin cantidad** (`stockQty` vacío) funciona como antes: solo con
  el estado En stock / Agotado / Bajo pedido.
- Con cantidad, cada pedido la descuenta al crearse (en la misma transacción:
  nunca se venden más unidades de las que hay) y en 0 pasa a Agotado.
- Rechazar un pedido devuelve sus unidades; sacarlo de Rechazado las vuelve a
  descontar. Eliminar un pedido pendiente o con pago verificado las devuelve;
  uno enviado o entregado, no.
- Todo cambio queda en `movimientos_inventario` (entrada, venta, devolución,
  ajuste) con el usuario.
- Stock bajo: cantidad igual o menor al mínimo del producto o, si no tiene, al
  mínimo general (sección Alertas). El correo del pedido avisa si alguno quedó así.
- El costo (`precio_costo`) y la cantidad nunca salen en la API pública. El
  costo se copia en cada venta para calcular la ganancia.
- Ofertas con fecha de fin: el servidor revisa cada 5 minutos y devuelve el
  precio normal a las vencidas (una sola instancia).

## Avisos de pedidos por correo (Resend)

1. Crea una cuenta en [resend.com](https://resend.com) y una API key.
2. Configura `RESEND_API_KEY` en las variables del backend (nunca en git).
3. **Sin dominio verificado**, Resend solo entrega al correo con el que se
   creó la cuenta. Para ese caso, la cuenta debe crearse con el correo que
   recibirá los avisos y `EMAIL_FROM` queda en `onboarding@resend.dev`.
   Para enviar a otros correos hay que verificar un dominio y usarlo en
   `EMAIL_FROM`.
4. En el panel, sección **Alertas**: nombre para el saludo, correos de destino y
   botón de prueba.

El correo sale en segundo plano: si falla, el pedido se guarda igual, el error
queda visible en el pedido y se puede reenviar.

## 7. Verificar que TypeScript compila

Antes de desplegar (y después de cualquier cambio):
```bash
npm run build
```
Debe terminar sin errores y crear la carpeta `dist/`.

## Endpoints principales

### Públicos (sin login)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/categories` | Lista categorías con sus subcategorías |
| GET | `/api/products` | Lista productos (filtros: `?category=`, `?subcategory=`, `?search=`, `?page=`, `?pageSize=`) |
| GET | `/api/products/:slug` | Detalle de un producto |
| POST | `/api/orders` | Crear un pedido (multipart/form-data, con `receipt` = imagen del comprobante e `items` = JSON string). Máximo 10 por IP cada 15 min |
| GET | `/api/orders/public/:id/pdf?t=` | Boleta del cliente, con el enlace firmado que devuelve la creación del pedido |
| GET | `/api/settings` | Datos de pago visibles en el checkout |
| POST | `/api/auth/login` | Login (`{ email, password }`) → devuelve `{ token, user }` |

### Admin (requieren header `Authorization: Bearer <token>`)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/categories` | Crear categoría |
| PATCH | `/api/categories/:id` | Renombrar categoría (el slug nunca cambia) |
| DELETE | `/api/categories/:id` | Eliminar (bloqueado si tiene productos) |
| PATCH | `/api/categories/:id/move` | Reordenar (`{ direction: "up" \| "down" }`) |
| POST | `/api/categories/:id/subcategories` | Crear subcategoría |
| PATCH/DELETE | `/api/categories/:id/subcategories/:subId` | Editar/eliminar subcategoría |
| PATCH | `/api/categories/:id/subcategories/:subId/move` | Reordenar subcategoría |
| POST | `/api/products` | Crear producto (multipart/form-data, campo `images` con hasta 8 fotos) |
| PATCH | `/api/products/:id` | Editar producto |
| DELETE | `/api/products/:id` | Eliminar producto |
| DELETE | `/api/products/images/:imageId` | Quitar una foto puntual |
| GET | `/api/orders` | Listar pedidos (filtro `?status=`) |
| PATCH | `/api/orders/:id/status` | Cambiar estado del pedido |
| POST | `/api/orders/:id/notify` | Reenviar el correo de aviso |
| PATCH | `/api/products/:id/images/order` | Ordenar fotos (`{ imageIds }`, la primera es la principal) |
| PATCH | `/api/auth/me`, `/api/auth/password` | Mi cuenta |
| GET/POST/PATCH/DELETE | `/api/users` | Usuarios del panel (solo `ADMIN`) |
| GET/PATCH | `/api/notifications` | Alertas: correo de avisos y stock mínimo (solo `ADMIN`) |
| POST | `/api/notifications/test` | Correo de prueba (solo `ADMIN`) |
| GET | `/api/orders/stats` | Pendientes y último pedido (consulta liviana para el aviso del panel) |
| PATCH | `/api/orders/:id/note` | Nota interna del pedido |
| GET | `/api/inventory` | Stock, mínimos, proveedor y costo (costo solo `ADMIN`) |
| POST | `/api/inventory/:id/movements` | Entrada (`{ type: "ENTRADA", quantity }`) o conteo (`{ type: "AJUSTE", quantity }`) |
| GET | `/api/inventory/movements` | Historial (`?productId=`, `?limit=`) |
| GET/POST/PATCH/DELETE | `/api/suppliers` | Proveedores (eliminar: solo `ADMIN`) |
| POST | `/api/offers/apply`, `/api/offers/end` | Descuento en lote (`{ productIds, percent, endsAt? }`) y terminar ofertas |
| GET | `/api/reports/sales`, `/api/reports/products` | Reportes por periodo (`?from=&to=` días de Perú; solo `ADMIN`) |

## Seguridad — antes de mostrárselo al cliente

1. **Si existe la cuenta `admin@electrostock.pe / admin1234` fuera de tu PC,
   cambia su contraseña y su correo** desde el panel, sección **Mi cuenta**.
2. Nunca subas tu archivo `.env` real a GitHub (ya está en `.gitignore`).
3. En producción, `CORS_ORIGIN` debe apuntar solo a tu dominio real, no
   quedar abierto a cualquier origen. Y `NODE_ENV=production`.
4. `JWT_SECRET`: larga, aleatoria y distinta en local y en producción.
5. Configura las variables `CLOUDINARY_*`: sin ellas las imágenes se guardan en
   el disco del servidor, que en muchas plataformas se borra en cada despliegue.
6. Usa una base de datos distinta para desarrollo y para producción.
7. Límites activos: 10 intentos fallidos de login y 10 pedidos por IP cada
   15 min. Viven en memoria (una sola instancia).

## Notas importantes para conectar el frontend

El frontend hoy usa `localStorage` para productos, categorías y carrito
(`frontend/lib/admin-store.ts`, `frontend/lib/cart-context.tsx`,
`frontend/lib/data.ts`). El siguiente paso — con su propio prompt para
Claude Code — es reemplazar esas fuentes por llamadas `fetch` a esta API,
con `NEXT_PUBLIC_API_URL` apuntando a `http://localhost:4000` en dev y a la
URL real del backend en producción.

Al hacer esa conexión, tener en cuenta:

1. **Las URLs de imágenes se guardan RELATIVAS** (`/uploads/products/x.jpg`).
   El frontend debe anteponer `NEXT_PUBLIC_API_URL` al mostrarlas
   (`${apiUrl}${img.url}`). Así, si el backend cambia de dominio, las
   imágenes viejas no se rompen.
2. **Enum de stock:** la API devuelve `EN_STOCK` / `AGOTADO` / `BAJO_PEDIDO`;
   el frontend muestra `"En stock"` / `"Agotado"` / `"Bajo pedido"`. Hay que
   mapear en un adaptador.
3. **Pedidos:** `POST /api/orders` es `multipart/form-data` — `receipt` es el
   archivo del comprobante e `items` va como **string JSON**
   (`JSON.stringify([{ productId, qty }])`). El total NO se envía: lo calcula
   el servidor con los precios reales de la BD.
4. **El panel `/admin/categorias` y `/admin/productos`** ya tienen la misma
   lógica de negocio que la API (bloqueo de borrado, reordenar, slug fijo al
   renombrar), así que la migración es sobre todo cambiar de dónde salen los
   datos, no reescribir la lógica.

## Cambios aplicados en la revisión (Claude Code, 2026-08-31)

- **URLs de subida relativas** (`uploadUrl` en `middleware/upload.ts`) en vez
  de absolutas con host — evita romper imágenes al cambiar de dominio.
- **Limpieza de archivos huérfanos:** al borrar un producto o una foto,
  también se borra el `.jpg` del disco (`removeUpload`).
- **`DELETE /api/products/:id`** ahora responde 409 con mensaje claro si el
  producto está en algún pedido (antes daba 500).
- **`PATCH /api/products/:id`** valida que la subcategoría pertenezca a la
  categoría (igual que el `create`).
- **Errores de Multer** (archivo muy pesado / no es imagen) → 400 con
  mensaje entendible, no 500.
- **Rate-limit** en `/api/auth/login`: 10 intentos por IP cada 15 min
  (`middleware/rate-limit.ts`, sin dependencias nuevas).
- **`app.set("trust proxy", 1)`** para leer bien la IP y el protocolo
  detrás del proxy de Railway/Render.
- **`GET /api/orders?status=`** valida el estado (antes `?status=basura`
  → 500).
- **Seed** ampliado a 14 productos (los del frontend), copia sus fotos de
  demo, y `prisma db seed` usa `--transpile-only` para no fallar por
  `rootDir`.
- `listProducts` tipa el `where` como `Prisma.ProductWhereInput`.

> Estos cambios se hicieron sin poder compilar aquí (falta `npm install` +
> `prisma generate`). Corre `npm run build` después del setup y avísame si
> algo no compila.

## Despliegue

`npm start` aplica las migraciones pendientes (`prisma migrate deploy`) y luego
arranca la API. Si en tu plataforma el comando de arranque es otro (por
ejemplo `node dist/server.js`), cámbialo a `npm start`. Si la migración falla,
la API no arranca; revisa que `DATABASE_URL` sea la conexión directa.

Esta API es un servidor persistente (usa Express escuchando en un puerto),
así que **no se despliega como funciones serverless de Vercel** igual que
el frontend. Opciones recomendadas: [Railway](https://railway.app),
[Render](https://render.com), o una base de datos Neon/Supabase + el
backend en Railway/Render. En cualquiera de estas, configura las mismas
variables de entorno de `.env.example` en su panel, y corre
`npx prisma migrate deploy` (no `migrate dev`) antes del primer arranque
en producción.
