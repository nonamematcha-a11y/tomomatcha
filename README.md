# TomoMatcha · sistema de operación

Sistema de operación para la cafetería **TomoMatcha**: punto de venta, comandas,
inventario por receta, reportes, lealtad con QR, corte de caja y configuración
del negocio.

No es una demostración. Los datos viven en una base de datos real, el acceso
requiere iniciar sesión y cada venta descuenta inventario y otorga puntos de
verdad.

> **Antes de usarlo por primera vez** hay que conectar tres servicios. El paso a
> paso está en **[INSTRUCCIONES.md](INSTRUCCIONES.md)**, y `npm run doctor`
> comprueba que todo quedó bien.

## Arquitectura

| Pieza | Servicio | Papel |
| --- | --- | --- |
| Aplicación | Next.js 15 (App Router) + React 19 | Interfaz y lógica de servidor |
| Base de datos | Supabase (PostgreSQL) | Productos, ventas, inventario, clientes, cortes |
| Autenticación | Clerk | Inicio de sesión y cuentas del equipo |
| Imágenes y media | Cloudflare R2 | Fotos de productos y logo |

### Cómo fluyen los datos

```
Navegador ──► Server Action de Next.js ──► Supabase (llave service_role)
             │                                    │
             │  1. Autoriza con la sesión de      │  RLS activa y sin
             │     Clerk + la tabla `staff`       │  políticas: las llaves
             │  2. Valida la entrada              │  públicas no leen nada
             │  3. Muta                           │
             └──► devuelve el estado completo recién leído de la base
```

Tres decisiones que vale la pena conocer antes de tocar el código:

- **La base de datos no se expone al navegador.** RLS está activa en todas las
  tablas y **sin ninguna política**, así que la llave pública de Supabase no
  puede leer ni escribir nada. El único camino es el servidor de Next.js, que
  usa la llave `service_role` y autoriza con la sesión de Clerk.
- **Los precios no se toman del cliente.** La función `create_order` de
  PostgreSQL relee precio, cargo de leche y precio de extras desde la base, así
  que un navegador manipulado no puede cambiar un total.
- **Cobrar es una sola transacción.** Crear el ticket, descontar insumos según la
  receta, registrar los movimientos y sumar puntos ocurren dentro de
  `create_order`: o queda todo, o no queda nada.

## Módulos

| Módulo | Ruta | Acceso |
| --- | --- | --- |
| Inicio (resumen del día, oculto: `SHOW_INICIO_UI`, redirige a /pos) | `/inicio` | Administrador |
| Punto de venta | `/pos` | Ambos perfiles |
| Comandas (tablero de barra) | `/comandas` | Ambos perfiles |
| Inventario de insumos | `/inventario` | Administrador · módulo |
| Productos preparados (caducidades) | `/preparados` | Administrador |
| Productos y recetas | `/productos` | Administrador |
| Reportes | `/reportes` | Administrador |
| Clientes y lealtad | `/clientes` | Administrador · módulo |
| Administración de pedidos | `/pedidos` | Administrador |
| Corte de caja | `/corte` | Administrador |
| Ajustes | `/ajustes` | Administrador |
| Tarjeta del cliente | `/tarjeta/<token>` | Público (por QR) |

**Instrucciones** (`/inicio`, arriba del todo) es el manual del sistema dentro de
la propia aplicación: lo ve cualquier perfil —también el empleado, que en Inicio
sólo vería el candado— y explica módulo por módulo cómo se opera, con índice,
buscador, secciones plegables y glosario. Está escrito completo a propósito:
quien lo abre busca una respuesta concreta y tiene que encontrarla ahí, sin
preguntarle al dueño. Arranca cerrado para no estorbar a quien ya sabe usarlo, y
se arma con los datos reales del negocio (zona horaria, moneda, categorías del
menú, módulos encendidos) en lugar de describir un sistema genérico. Lo que está
apagado no se explica: las secciones de clientes y lealtad sólo aparecen si
`SHOW_LEALTAD_UI` está encendido.

**Asistente de ayuda** (botón redondo abajo a la derecha, en todas las pantallas
con sesión): un chat con IA que le explica al equipo cómo usar el sistema. Lo ve
cualquier cuenta activa, administrador o empleado; una cuenta que sigue en
espera de activación no lo ve y el servidor tampoco le responde. Contesta con el
manual completo (`lib/assistant/manual.md`) más unos datos que el servidor lee en
cada pregunta —el perfil de quien pregunta, la pantalla en la que está, qué
módulos están encendidos, si la caja de hoy está cerrada—, y por eso puede decir
«eso es sólo de administradores» o «la caja ya está cerrada» sin adivinar. **No
ve ventas, inventario, clientes ni precios**: es una guía de uso, no un analista,
y darle acceso a los datos sólo agregaría cosas que proteger y que inventar. Va
por OpenRouter; el modelo y la llave se cambian desde las variables de entorno
sin tocar código. Es opcional: sin `OPENROUTER_API_KEY` el botón no aparece.
Detalles y costos en [INSTRUCCIONES.md](INSTRUCCIONES.md), paso 7.

Al **cobrar** se crea la comanda, se descuenta el inventario según la receta del
producto (incluida la leche elegida), se suman los puntos de lealtad y se
actualizan el panel, los reportes y el corte de caja.

Cada cobro se marca **para llevar** o **para aquí**. Los insumos señalados como
*empaque* (vasos, tapas, popotes, bolsas) sólo se descuentan cuando el pedido es
para llevar; en consumo en mesa no se tocan. La caja empieza siempre en «para
llevar»: si el cajero olvida cambiarlo, el sistema descuenta empaque de más y no
de menos, que es el error menos costoso de corregir en el conteo.

## Perfiles y acceso

Las cuentas se crean iniciando sesión con Clerk, pero **no tienen acceso hasta
que un administrador las active** en Ajustes → Equipo. Esto es a propósito:
registrarse no debe alcanzar para entrar a la caja.

- **Administrador**: acceso a todos los módulos y a la configuración.
- **Empleado**: Punto de venta, Comandas, Inventario y Productos. En Inventario
  cuenta, recibe y ajusta existencias, pero no da de alta, no borra insumos ni
  edita recetas. En Productos consulta la carta y puede quitar o devolver un
  producto al menú; precios, recetas, categorías, leches, extras, fotos y
  borrado siguen siendo de administración. No ve corte de caja, reportes ni
  ajustes.

El primer usuario que inicia sesión queda como administrador activo. También
puedes fijar administradores por correo con `BOOTSTRAP_ADMIN_EMAILS`.

## Módulos que se pueden apagar

Desde Ajustes, y afectan el comportamiento real, no sólo la interfaz:

- **Inventario de insumos** — apagado, las ventas dejan de descontar stock.
- **Lealtad y clientes** — apagado, no se otorgan puntos ni se elige cliente al cobrar.
- **Reseñas de Google** — muestra el QR para dejar reseña y la calificación.
- **Pagos con Mercado Pago** — añade el método al cobro; el registro es manual
  (la aplicación no procesa el pago, lo contabiliza en el corte).

## Poner en marcha

```bash
npm install
cp .env.example .env.local     # y llenarlo — ver INSTRUCCIONES.md
npm run doctor                 # comprueba Supabase, Clerk y R2
npm run dev                    # http://localhost:3000
```

Validación antes de desplegar:

```bash
npm run lint
npm run build
```

## Base de datos

El esquema vive en `supabase/migrations/` y es la única fuente de verdad:

| Migración | Qué hace |
| --- | --- |
| `20260824000001_core_schema.sql` | Tablas, índices, enums y bloqueo de RLS |
| `20260824000002_rpc.sql` | `create_order`, `close_cash`, `adjust_stock`, `adjust_points`, `business_day` |
| `20260824000003_cancel_order.sql` | Anulación de tickets con devolución de insumos y puntos |
| `20260824000004_harden_function_grants.sql` | Quita `EXECUTE` a `PUBLIC` sobre las funciones |
| `20260824000007_propina.sql` | Propina en el ticket y en el corte de caja |
| `20260824000008_delete_order.sql` | `delete_order`: borrar una venta y sus efectos |
| `20260824000009_delete_order_item.sql` | `delete_order_item`: quitar un renglón y rehacer cuentas |
| `20260824000010_categorias.sql` | Categorías editables: tabla `categories` en lugar del enum |
| `20260824000011_historico_ventas.sql` | `sales_history`: el histórico completo, agrupado en la base |
| `20260824000012_inventario_exacto.sql` | Stock sin tope en cero y con 3 decimales; devoluciones sobre el consumo neto del ticket |

`lib/database.types.ts` es el espejo en TypeScript del esquema. **Al cambiar una
migración hay que actualizarlo**, o el tipado dejará de proteger.

### Catálogo inicial

La base arranca vacía a propósito: no hay datos de ejemplo. Para no capturar 26
insumos y 22 productos a mano el primer día, Ajustes ofrece **cargar el catálogo
sugerido** de TomoMatcha (`lib/catalog.ts`), que después se edita libremente. Las
existencias arrancan en cero porque el inventario real se captura contando la
barra, no adivinando.

## Estructura del código

```
app/
  (app)/            Módulos con sesión (layout carga el estado y lo inyecta)
  sign-in, sign-up  Pantallas de Clerk
  tarjeta/[token]   Tarjeta pública de lealtad (destino del QR)
  api/health        Estado de las conexiones (usado por `npm run doctor`)
  api/chat          Asistente de ayuda: autoriza, valida y entrega la respuesta por partes
  api/media/[...]   Sirve archivos de R2 cuando no hay dominio público
  api/qr            Genera códigos QR reales en SVG
components/
  app-shell.tsx     Navegación, sesión y avisos
  instructions.tsx  Manual del sistema dentro de la aplicación (Inicio)
  assistant.tsx     Botón y panel del chat de ayuda
  ui.tsx            Sistema de componentes
  modules/          Un archivo por módulo
lib/
  types.ts          Tipos de dominio
  database.types.ts Espejo del esquema de Supabase
  env.ts            Lectura de variables y estado de cada servicio
  supabase.ts       Cliente de servidor (service_role) · server-only
  auth.ts           Clerk + tabla `staff` → quién puede hacer qué
  data.ts           `loadAppState`: todo lo que necesita la interfaz
  actions.ts        Operación diaria (cobrar, comandas, inventario, caja)
  actions-admin.ts  Carta, ajustes, equipo y media
  action-utils.ts   Validación y envoltura común de las acciones
  r2.ts             Cloudflare R2 (URLs firmadas)
  store.tsx         Estado en el navegador y sincronización con el servidor
  catalog.ts        Catálogo inicial sugerido (opcional)
  assistant.ts      Asistente: reglas, contexto en vivo y llamada al modelo · server-only
  assistant-stream.ts  Asistente: validación, límite de uso y lectura de la respuesta (pura, con pruebas)
  assistant/manual.md  Lo que sabe el asistente: el manual completo, en un documento editable
scripts/doctor.mjs  Revisión de conexiones
```

## Detalles de operación

- **Día operativo y zona horaria.** El corte de caja y las métricas del día usan
  la zona horaria configurada en Ajustes, no la del navegador. Un panel abierto
  desde otro huso horario ve exactamente el mismo día que la barra.
- **Sincronización entre dispositivos.** La caja y el tablero de comandas se
  refrescan solos cada 15 segundos mientras la pestaña está visible, y cada
  mutación devuelve el estado recién leído de la base.
- **Ventana de datos del panel.** Se cargan las ventas de los últimos días (más
  todas las comandas abiertas), no el histórico completo, para que la aplicación
  siga siendo rápida con los años. El histórico completo está en la base.
- **Auditoría.** Cada movimiento de inventario y cada movimiento de puntos queda
  registrado en `inventory_movements` y `loyalty_transactions`, con quién y por
  qué.
- **Propina.** Se elige al cobrar y siempre es un porcentaje: tres sugeridos
  (10, 15, 20 %) o el que se escriba a mano. Por omisión no hay propina («Sin
  propina», 0 %), porque dejarla tiene que ser una elección y no algo que se
  cuela por descuido. Se calcula sobre el consumo ya con descuento, para que
  una promoción no le recorte al equipo lo que el cliente quiso dejarle, y nunca
  puede pasar del 100 % de la cuenta: una propina mayor que el consumo es
  siempre un dedazo en la caja. Se guarda en su propia columna, así que el corte
  puede decir qué parte del efectivo del cajón es venta y qué parte se reparte.
- **Eliminar un producto** se puede siempre, tenga ventas o no. El histórico no
  se rompe porque cada renglón del ticket guardó su propia copia del producto
  (nombre, precio, imagen) al momento de la venta; los reportes lo siguen
  contando y lo marcan como «fuera del menú». Lo que se pierde es la receta.
- **Anular un ticket** devuelve los insumos y retira los puntos, y sólo se puede
  antes de cerrar el corte de ese día.
- **Administración de pedidos** (`/pedidos`) reúne lo anterior en un solo lugar:
  desde ahí se quita un producto suelto de un ticket o se borra el ticket
  entero. Quitar un renglón devuelve sus insumos y rehace las cuentas del
  ticket (subtotal, total y puntos); la propina se conserva tal como la dejó el
  cliente, y sólo se recorta si el consumo baja por debajo de ella. El último
  renglón no se puede quitar: un ticket vacío no significa nada, y para eso
  está borrar el ticket.
- **Borrar un ticket** es otra cosa distinta de anularlo, y sólo lo puede hacer
  un administrador. Anular conserva la venta porque ocurrió y el histórico tiene
  que poder explicarla; borrar la elimina de la base. Existe para limpiar datos
  de prueba: hasta que la venta no se va, no se puede borrar el producto que la
  generó, y hasta que el producto no se va, no se puede borrar el insumo de su
  receta. Antes de borrar se devuelven los insumos y se retiran los puntos, en
  ese orden, porque después ya no habría forma de saber cuánto devolver. Tampoco
  se puede si el día de ese ticket ya tiene el corte cerrado.
- **El histórico completo se suma en la base, no en el navegador.** La
  aplicación sólo carga las ventas de los últimos días —esa ventana es lo que
  la mantiene ligera cuando la cafetería lleve años vendiendo—, pero Reportes
  necesita poder mirar el mes pasado o el año entero. Esa sección consulta
  `sales_history` en Postgres, que agrupa por día, semana, mes o año en la zona
  horaria del negocio (la misma que decide el día operativo del corte) y
  devuelve los periodos ya totalizados más una página de tickets. Al navegador
  nunca le llegan años de ventas para que los sume él, y por eso cada cambio de
  filtro es una consulta nueva. Los tickets anulados se cuentan siempre pero no
  suman dinero: una anulación explica un hueco en los folios, y esconderla haría
  que el histórico mintiera. Desde ahí también se descarga el CSV de los tickets
  del rango, hasta 5 000 por archivo.
- **Las categorías son datos, no código.** Eran un enum de Postgres, así que
  vender mercancía o matcha en polvo pedía una migración. Ahora viven en la
  tabla `categories` y se crean, renombran, ordenan y borran desde Productos. El
  identificador se calcula del nombre la primera vez y ya no cambia — las filas
  de `products` lo tienen escrito —, así que renombrar «Bakery» a «Panadería»
  cambia lo que se lee, no a qué apunta. Una categoría *oculta* deja de
  ofrecerse (no sale como filtro en la caja ni como opción al crear un producto)
  pero sus productos se siguen vendiendo: apagar una sección no puede tumbar la
  carta en silencio. Y no se puede borrar una categoría con productos dentro sin
  decir a cuál se mudan; la llave foránea (`on delete restrict`) es la última
  red, el aviso claro lo da la acción.
- **Cuánto gasta cada producto.** La receta se edita desde Productos, y también
  al revés: en Inventario, cada insumo abre un panel de *consumo* que lista todos
  los productos que lo usan y con cuánto. Cambiar ahí «180 ml» actualiza la
  receta del producto, y desde el mismo panel se puede sumar el insumo a la
  receta de otro producto. Las dos vistas escriben en la misma tabla.
  - Las leches aparecen en el panel de su propio insumo, aunque la receta las
    lleve como «leche elegida por el cliente». Esa cantidad es la misma para
    cualquier leche que pida el cliente, así que cambiarla vale para todas; el
    panel lo advierte.
- **Cuándo avisar que falta un insumo.** Cada insumo tiene un mínimo y, si se
  define un *nivel objetivo* (lo que cabe lleno), el aviso se puede fijar como
  porcentaje: «avisar al 25 %» calcula el mínimo solo. Por debajo del mínimo el
  insumo se marca «resurtir»; a la mitad del mínimo, «crítico».
- **Recibir pedido.** Al llegar mercancía se escribe la cantidad que entró y se
  suma a lo que había; contar el inventario físico reemplaza el total. Son dos
  botones distintos justo porque se confunden: recibir 200 vasos no es lo mismo
  que quedarse con 200.
- **Productos preparados.** Los lotes hechos en casa (jarabes, mermeladas,
  pasteles) se registran con fecha de elaboración y de caducidad. El módulo
  ordena por lo que vence primero y el aviso del último día **no desaparece
  solo**: sigue en rojo hasta que alguien pulsa «Ya lo revisé». Mover la
  caducidad reinicia el aviso.
- **Modo barra a pantalla completa.** El tablero de comandas se puede poner a
  pantalla completa para dejarlo en una pantalla fija. Los pedidos que llevan
  más de 6 minutos se marcan, y pasados los 10 se resaltan en rojo.

## Despliegue

Pensado para Vercel, pero funciona en cualquier hosting con Node.

1. Importar el repositorio (framework: **Next.js**, detección automática).
2. Cargar las variables de entorno de `.env.example`.
3. Desplegar.
4. Abrir `/api/health` para confirmar que los servicios responden.

Si `NEXT_PUBLIC_APP_URL` no está definida, en Vercel se deduce del dominio del
despliegue.

## Alcance actual

- Los pagos con tarjeta y Mercado Pago se **registran**, no se procesan: no hay
  integración con terminal ni con la API de Mercado Pago. El corte los separa
  para conciliarlos contra el estado de cuenta.
- La calificación de Google se captura a mano en Ajustes; el QR de reseñas sí es
  real y escaneable. Sincronizar reseñas automáticamente requeriría la API de
  Google Business Profile.
- La aplicación está pensada para una sucursal. El esquema soportaría varias,
  pero la interfaz todavía no las distingue.
