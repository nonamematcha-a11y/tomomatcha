# MANUAL DE TOMOMATCHA · SISTEMA DE OPERACIÓN

Este documento es todo lo que el asistente sabe del sistema. Describe la aplicación tal como está hoy. Si algo no está aquí, el asistente no lo sabe y debe decirlo.

Convenciones:
- El texto entre «comillas angulares» es el texto exacto que aparece en la pantalla (botones, títulos, avisos).
- **[Todos]** = pueden usarlo administradores y empleados. **[Solo administradores]** = únicamente perfil Administrador.
- Cada sucursal tiene su propia dirección, con su propio equipo, ventas e inventario. Las que llevan nombre lo muestran junto a TomoMatcha (por ejemplo «TomoMatcha Centro») en la pantalla de acceso, la pestaña del navegador, el encabezado del celular, «Iniciar día», el cierre del día y la lista de compras. En computadora y tablet el nombre de la sucursal sale siempre debajo de TomoMatcha en el menú.
- «Hoy» siempre significa el día operativo del negocio, calculado con la zona horaria configurada en Ajustes, no con la del dispositivo.
- Los precios, productos y nombres que aparecen como ejemplo son del catálogo sugerido de TomoMatcha; el negocio real puede tener otros. Lo que manda es el CONTEXTO EN VIVO y lo que la persona ve en su pantalla.

---

## ÍNDICE
1. Lo esencial · 2. Cómo es la pantalla · 3. Perfiles y permisos · 4. Inicio (oculta) · 5. Punto de venta · 6. ¿Por qué no me deja cobrar? · 7. Corte de caja · 8. Reportes · 9. Ajustes · 10. Comandas · 11. Administración de pedidos (cancelar, quitar, borrar) · 12. Inventario · 13. Productos preparados · 14. Productos, categorías, leches y extras · 15. Clientes y lealtad (oculto hoy) · 16. Cómo funciona por dentro · 17. Lo que el sistema NO hace · 18. Situaciones frecuentes (incluye «se me olvidó registrar un día») · 19. Preguntas rápidas · 20. Mensajes de error · 21. Glosario · 22. Cuándo avisar a quien instaló el sistema

---

## 1. LO ESENCIAL EN UN VISTAZO

**Qué es.** Una aplicación web con la que se opera la cafetería: se cobra (Punto de venta), se preparan los pedidos (Comandas), se controla el inventario de insumos, se registran productos preparados en casa con caducidad, se ven reportes y se cierra la caja al terminar el día. No es una demostración: todo lo que se registra es real y lo ven de inmediato todos los dispositivos.

**Cómo se usa en un turno normal:**
1. Iniciar sesión con el correo.
2. Punto de venta: armar el ticket, elegir «Para aquí» o «Para llevar», elegir el pago y pulsar «Cobrar».
3. Comandas: marcar el pedido como entregado (Por hacer → Entregado).
4. Al terminar el día, un administrador hace el Corte de caja.

**Dos perfiles:**
- **Empleado**: Punto de venta, Comandas, Inventario y Productos (en Inventario y Productos con limitaciones, ver sección 3).
- **Administrador**: todo, incluidos Preparados, Reportes, Administración de pedidos, Corte de caja y Ajustes.

**Cuatro cosas que el sistema hace solo cada vez que se cobra:** crea la comanda con su folio, descuenta los insumos según la receta del producto (si Inventario está encendido), separa la propina del consumo y actualiza el resumen, los reportes y el corte de caja.

**Lo que más se pregunta y su respuesta corta:**
- «No me deja cobrar»: casi siempre es una de estas cuatro cosas: (1) la caja del día ya está cerrada (corte hecho), (2) el pago es en efectivo y falta escribir «¿Con cuánto paga?», (3) el ticket está vacío, (4) la propina escrita pasa del 100 %. Ver sección 6 (lista de revisión).
- «No puedo entrar a un módulo»: sale un candado 🔒 porque ese módulo es solo para administradores. Un administrador puede cambiar el rol en Ajustes → Equipo.
- «Cobré mal»: un administrador cancela el ticket (Comandas o Administración de pedidos) mientras el corte de ese día no esté hecho.
- «Se me olvidó registrar un día»: el sistema no permite registrar ventas ni cortes de fechas pasadas. Ver sección 18.1.

---

## 2. CÓMO ES LA PANTALLA

### Computadora y tablet en horizontal
- Menú lateral a la izquierda (oscuro; en la sucursal Centro es amarillo con letras oscuras), agrupado para que no se vea cargado. Arriba, sueltos, los de todos los días: **Punto de venta**, **Comandas** y **Corte de caja**. Después dos submenús que se abren y cierran tocando su nombre (▶): **Almacén** (Inventario, Preparados, Productos) y **Administración** (Reportes, Pedidos). Al pie, separado, **Ajustes**. Un submenú se abre solo cuando estás en una de sus pantallas, y el navegador recuerda cuáles dejaste abiertos. Si un submenú está cerrado y algo adentro pide atención, el número sale junto a su nombre. Solo ves los módulos a los que tu perfil tiene acceso (el empleado no ve Administración). El módulo abierto va resaltado en verde (en Centro, en oscuro). Abajo del menú se lee tu nombre y «Administrador · turno abierto» o «Empleado · caja cerrada» (según el estado de la caja de hoy).
- Arriba: la fecha del negocio, una insignia con tu perfil («Admin» o «Empleado») y tu foto de perfil, desde donde se cierra la sesión.
- Junto a algunos módulos aparece un número verde: significa que algo pide atención (comandas en curso, insumos por resurtir, lotes por vencer o cuentas nuevas pendientes de activar en Ajustes). El de insumos por resurtir solo sale los lunes, que es el día de compras.

### Celular (pantalla chica)
- Barra inferior con lo más usado: Venta, Comandas y Corte, y el botón «Más», que abre el menú completo agrupado en «Día a día», «Almacén», «Administración» y «Sistema».
- **El perfil Empleado en celular ve únicamente «Venta» y «Comandas» en la barra inferior y no tiene el botón «Más».** Para entrar a Inventario o Productos, el empleado debe usar una pantalla grande (computadora o tablet horizontal), donde sí aparece el menú lateral.
- En el punto de venta, cuando hay productos en el ticket, aparece una barra oscura «🧾 Ticket · N artículos» con el total; al tocarla se abre el ticket completo con el botón de cobrar.

### Avisos que aparecen
- «Guardando» con un punto que late (arriba): se está enviando una acción al servidor. Espera a que desaparezca.
- Franja ámbar arriba: «La caja de hoy está cerrada: el cobro está pausado.» El administrador ve el enlace «Reabrir en Corte de caja»; el empleado ve «Pídele a un administrador que reabra el turno.»
- Mensajes emergentes abajo (por ejemplo «Venta #12 registrada»): confirman lo que pasó o avisan de un problema, y se van solos.
- Pantalla «Falta conectar un servicio»: falta configurar la base de datos o el inicio de sesión. No es algo que el equipo pueda arreglar; se avisa a quien instaló el sistema.
- Pantalla «Hubo un problema con la base de datos»: suele ser una actualización pendiente o llaves de otro proyecto. Se avisa a quien instaló el sistema; el botón «Volver a intentar» puede resolverlo si fue un fallo momentáneo.

### Actualización automática y sin conexión
- La información se refresca sola cada 15 segundos mientras la pestaña está a la vista, y después de cada acción. No hace falta recargar para ver lo que cobró la otra caja.
- **No existe modo sin conexión.** Todo lo que se hace viaja al servidor. Si el internet se cae, no se puede cobrar hasta que regrese. Nada queda guardado a medias en el dispositivo.
- Dos cajas pueden vender al mismo tiempo: ambas ven las mismas comandas y el mismo inventario.

---

## 3. PERFILES Y PERMISOS

### 3.1 Qué puede hacer cada perfil

| Módulo o acción | Empleado | Administrador |
| --- | --- | --- |
| Punto de venta (cobrar) | Sí | Sí |
| Comandas: ver y mover pedidos por los estados | Sí | Sí |
| Comandas: cancelar o borrar un ticket | No | Sí |
| Inventario: ver existencias, contar, recibir pedido, ajustar (+/−) | Sí | Sí |
| Inventario: crear insumos, borrarlos, editar sus datos y recetas | No | Sí |
| Productos: ver la carta, pausar o reactivar un producto | Sí | Sí |
| Productos: precios, recetas, categorías, leches, extras, fotos, crear y borrar | No | Sí |
| Productos preparados (caducidades) | No | Sí |
| Reportes e histórico de ventas, descargar CSV | No | Sí |
| Administración de pedidos: consultar tickets de los últimos días | Sí | Sí |
| Administración de pedidos: agregar, cambiar cantidades, quitar renglones, borrar tickets | No | Sí |
| Clientes frecuentes | Sí | Sí |
| Corte de caja: hacer el corte del día | Sí | Sí |
| Corte de caja: reabrir el turno y ver cortes anteriores | No | Sí |
| Ajustes (negocio, módulos, equipo, logo) | No | Sí |
| Leer este manual (en Ajustes) | Sí | Sí |

Notas:
- Un empleado que abre por su cuenta una pantalla de administración ve un candado 🔒 con el título «[Módulo] es solo para administración», el recordatorio de que su perfil es empleado con acceso a Punto de venta, Comandas, Inventario y Productos, y el botón «Ir al punto de venta». No es un error del sistema: es su perfil.
- Al entrar, la aplicación abre siempre en el **Punto de venta** (administradores y empleados). Inicio ya no existe en el menú. Para trabajar van a Punto de venta o Comandas. En el menú tienen **Ajustes**, pero ahí solo ven el **Manual del sistema** y los **Videos guía**; la configuración sigue siendo de administración.
- Este rol lo cambia un administrador en **Ajustes → Equipo** (sección 9.6).

### 3.2 Cómo se obtiene el acceso
1. La persona inicia sesión con su correo desde la pantalla de acceso (o crea su cuenta con «Registrarse»).
2. La cuenta se registra sola, pero entra como **Empleado sin activar**.
3. Mientras no esté activada ve la pantalla «Un administrador debe autorizarte» (etiqueta «Cuenta en espera»): «Tu cuenta quedó registrada como [nombre], pero todavía no tiene acceso a la operación. Pídele a un administrador de TomoMatcha que te active desde Ajustes → Equipo.» Con los botones «Volver a intentar» y «Entrar con otra cuenta».
4. Un administrador entra a Ajustes → Equipo y pulsa «Activar» en esa cuenta (y, si hace falta, cambia el rol a Administrador).
5. La persona recarga la página y ya puede trabajar.

Esto es a propósito: crear una cuenta no debe alcanzar para entrar a la caja. Quien inicia sesión dice quién es; lo que puede hacer lo decide la lista del equipo.

El primer usuario que entró al sistema y los correos que quien instaló el sistema designó como administradores entran directo como administradores activos. Todos los demás quedan en espera.

### 3.3 Cerrar sesión
Se cierra desde la foto de perfil, arriba a la derecha.

---

## 4. PANTALLA «INICIO» (oculta)

La pantalla Inicio (resumen del día) **ya no aparece en el menú** desde el 7 de diciembre de 2026. La aplicación abre en el **Punto de venta** y, si alguien escribe la dirección /inicio, lo lleva al Punto de venta.

Dónde quedó lo que mostraba:
- **Venta del día, tickets, formas de pago y propinas**: en **Corte de caja** y en **Reportes**.
- **Pedidos en curso**: en **Comandas**.
- **Insumos en el mínimo**: en **Inventario** (número junto al nombre en el menú).
- **Preparados por vencer**: en **Productos preparados** (número junto al nombre en el menú).
- **Últimos 7 días, top productos y cortes anteriores**: en **Reportes** y en **Corte de caja**.
- **QR de reseñas de Google**: en **Ajustes → Datos del negocio → Reseñas de Google**, debajo del enlace (sección 9).

---

## 5. PUNTO DE VENTA — cobrar [Todos]

### 5.1 Pantalla
- Cabecera: «Caja abierta» o «Caja cerrada» y el título «Punto de venta».
- A la izquierda el catálogo: buscador «Buscar producto…» (busca en el nombre y en la descripción) y chips de categoría: «Todos» y las categorías del menú (solo aparecen las categorías activas que tienen algún producto activo).
- **Iniciar día**: mientras el día no se haya abierto (ni cerrado), al entrar a la aplicación, en cualquier pantalla, aparece encima de todo el aviso «Iniciar día», que no deja usar la aplicación hasta capturar **quién abre** (viene el nombre de quien inició sesión; se puede escribir otro) y el **fondo de caja** (cuánto efectivo hay en el cajón; viene sugerido el fondo de Ajustes, y si abre vacía se deja en $0). Cualquier persona activa puede iniciar el día.
  - Antes del aviso corre una **animación de apertura** de unos 4 segundos: se bate un matcha, la pantalla se llena de amarillo con el logo TM y el saludo («Buenos días / Buenas tardes / Buenas noches, [nombre] · fecha»). Se salta con un toque en cualquier parte («Toca para continuar»). Sale cada vez que aparece «Iniciar día». En equipos con «reducir movimiento» activado no aparece.
  - El aviso se ve sobre fondo amarillo con el logo arriba: el saludo en negro, «Iniciar día» en verde, y los campos «¿Quién abre?» y «Fondo de caja · ¿cuánto hay?». El botón dice «Iniciar día con $X».
- **Quién atiende y cambio de turno**: arriba a la derecha hay una píldora con el nombre de quien atiende y desde qué hora, con el botón **«Cambiar»**. Sirve para los relevos (por ejemplo, la dueña de 7 a 12 y después la barista) sin cerrar el día: muestra los tickets, el efectivo y la tarjeta cobrados en ese turno, con cuánto recibió el cajón y **cuánto debe haber**; se escribe lo contado (dice si cuadra, faltan o sobran) y **«¿Quién recibe?»**, y «Entregar turno» cierra ese turno y abre el siguiente con el efectivo contado como fondo. Cualquier persona activa puede entregar.
- **Cerrar día** (botón discreto a la derecha, 🌙): muestra tickets de hoy, efectivo de ventas, tarjeta y otros, propinas, el fondo de apertura del primer turno y cuánto **debe haber en el cajón** (fondo + efectivo de ventas del día). Se escribe cuánto efectivo hay (con fondo incluido), dice si cuadra, y «Cerrar día y ver resultados» registra el corte. Cualquier persona del equipo puede cerrar el día; reabrirlo es solo de administradores. Al cerrar aparecen los **Resultados del día**: venta total, tickets, efectivo, tarjeta, propinas, fondo, esperado, contado, la diferencia y, si hubo relevos, la lista de turnos con su horario y si cuadró cada entrega. Después el botón cambia a «Resultados del día». El corte queda igual que en Corte de caja (ahí se ve el efectivo de ventas sin el fondo).
- **Ocultar el menú**: en computadora o tablet horizontal, el botón «» arriba del menú lateral lo esconde para dar todo el ancho (el catálogo del Punto de venta pasa a **4 tarjetas por fila**, 5 en pantallas muy anchas); «☰ Menú» arriba a la izquierda lo vuelve a mostrar. Cada equipo recuerda su elección.
- El cobro va en **dos fases**, marcadas arriba: **1 Orden** y **2 Ticket final y pago**. Se puede volver de la 2 a la 1 con «← Editar orden» o tocando «1 Orden».
- **La comanda no se pierde al cambiar de pantalla.** Si a media orden te vas a Comandas, Inventario o cualquier otra sección y regresas al Punto de venta, la orden sigue ahí con sus productos y opciones, el nombre, el cliente, para aquí o para llevar, el descuento y la propina. También sobrevive a recargar la página. Se guarda solo en esa pestaña de ese aparato: otra caja no la ve, y se borra al cobrar, al pulsar «Vaciar» o al cerrar la pestaña. Si un producto de la orden se sacó del menú mientras tanto, al regresar ya no aparece. Los precios se vuelven a leer del menú al cobrar.
- En la fase 1 la **Orden** está fija a la derecha (computadora y tablet) con cada producto, su precio y el subtotal; si es larga se desplaza dentro de su recuadro. Arriba de la orden está «Vaciar» (pide confirmar con «Sí, vaciar») y cuántos artículos lleva. En el catálogo, los productos que ya están en la orden se marcan con un borde verde y un número con las piezas. En celular la orden se abre desde la barra inferior «🧾 Orden · N artículos».
- Solo se muestran los productos activos. Si la carta está vacía aparece «La carta está vacía»: el administrador debe crear productos en Productos o cargar el catálogo sugerido desde Ajustes; el empleado debe pedírselo a un administrador.
- Si el corte de hoy ya se hizo aparece «Ventas en pausa: el corte de hoy ya se registró» (con «Ir a Corte de caja» para el administrador) y el botón de cobrar queda bloqueado.

### 5.2 Cobrar paso a paso
**Fase 1 · Orden**
1. **Busca o filtra** el producto y **tócalo**.
   - Si el producto se puede personalizar (lleva un **punto naranja** en la esquina de arriba de la foto), se abre su ventana para elegir leche, dulzor, temperatura, extras y notas.
   - Si no se personaliza, entra directo a la orden.
   - El botón **+** junto al precio hace lo mismo que tocar la tarjeta: en un producto personalizable (punto naranja) abre su ventana de opciones; en uno sin opciones lo agrega al momento y, si ya hay un renglón igual, sube su cantidad.
2. En la ventana de personalización (debajo del nombre va el precio), cada grupo va en su propia tarjeta blanca con su título y, a la derecha, lo que está elegido («Leche · Deslactosada»). Según lo que permita ese producto (solo aparece lo personalizable), en este orden:
   - **Cantidad**: «¿Cuántos?» con − y + (de 1 a 99).
   - **Leche**: un botón por leche disponible; las que tienen cargo lo muestran («Oatly avena +$15»). Sale elegida la que el producto tenga en Productos («Leche que sale elegida»); si no tiene, la primera de la lista. La elegida se pinta verde con ✓.
   - **Dulzor**: «Sin azúcar», 25 %, 50 %, 75 % o 100 %. Por omisión 50 %.
   - **Temperatura**: «Caliente 🔥» o «Frío 🧊». Sale elegida la que el producto tenga en Productos; si no tiene, caliente.
   - **Extras**: lista con casilla, nombre y «+$X»; arriba dice cuántos van elegidos o «Opcional». Al marcar un extra aparecen − y + a su derecha para poner más de uno en la misma bebida (hasta 9): por ejemplo, «Hikari Matcha 1g» con 2 son 2 g, se cobra dos veces y descuenta 2 g. Con − en 1 se quita. El − y + solo sale en extras que descuentan algún insumo; uno sin insumos (por ejemplo un cambio de matcha) solo se marca o se quita. La cantidad es **por bebida**: 2 bebidas con 2 g cada una llevan 4 g.
   - **Notas para barra**: texto libre de hasta 200 caracteres («Ej. sin popote, nombre para el vaso…»). Se ve en la comanda.
3. El botón **«Agregar · $X»** queda fijo abajo aunque bajes (si la cantidad es mayor a 1 dice «Agregar 2 · $X»). El renglón entra a la orden.
4. Repite con los demás productos. Cada renglón de la orden muestra su cantidad en un círculo negro (sin botones + ni −). Para **cambiar la cantidad** o cualquier otra cosa, tócalo en la orden: se abre su ventana con la cantidad (− y +) y el botón «Guardar · $X». En productos sin opciones, tocar otra vez su **+** en el catálogo también sube la cantidad. Para **quitarlo**, la ✕ a su derecha. Cada renglón muestra su precio y, debajo, el desglose: el producto con su precio, la leche («sin costo» o «+$X») y cada extra con «+$X» (si lleva más de uno, «2× Hikari Matcha 1g +$20»); si la cantidad es mayor a 1 añade «$precio × N». Dulzor y temperatura van en otra línea. Abajo va el subtotal.
5. **¿A nombre de?** (opcional, hasta 40 letras): el nombre del cliente. Sale grande en la comanda para llamarlo en barra. Si el ticket va ligado a un cliente de lealtad, se usa el nombre de ese cliente.
6. Pulsa **«Continuar al cobro →»**.
- **Repetir última venta**: con la orden vacía, el botón «↺ Repetir última venta · N artículos» vuelve a cargar lo último que se cobró desde ese equipo (mismos productos y personalizaciones; los que ya no están en el menú se omiten). Se olvida al recargar la página.

**Fase 2 · Ticket final y pago**
- A la izquierda queda el ticket final (solo lectura; para cambiarlo, «← Editar orden») con subtotal, descuento, propina y total. A la derecha, el cobro: arriba el **total a cobrar en grande** y debajo:
1. **¿Dónde se consume?** Elige «Para aquí» o «Para llevar». Ver 5.4: no es un detalle estético.
2. **Método de pago**: dos botones grandes, «Efectivo» y «Tarjeta» (viene en Efectivo). Mercado Pago ya no se ofrece en la caja (las ventas viejas con ese método siguen en reportes y cortes).
3. **Descuento** (opcional): escribe el porcentaje en el campo «Descuento» (vacío = sin descuento). «Quitar» lo borra. Si pasa de 100 % se aplica 100 % y lo avisa. En el ticket queda como «Descuento N%». Ya no hay botones de promoción fijos.
4. **Propina**: «Sin propina» (viene así por omisión), 10 %, 15 %, 20 %, o escribe otro porcentaje en «Otro %».
5. **¿Con cuánto paga?** (solo si es Efectivo o pago dividido, al final, justo arriba de «Cobrar»): una sola casilla donde se escribe lo que entregó el cliente. En cuanto se escribe, debajo aparece **«Cambio $X»** en grande. Si es menos que el total, el recuadro se pone rojo con «Faltan $X» y **no deja cobrar**. Si el cliente paga justo, se escribe el mismo monto del total (el cambio sale $0). Ya no hay botón «Exacto» ni billetes rápidos, y el cambio ya no sale en el recuadro del total.
- **Dividir pago y Dividir cuenta** (arriba a la derecha, debajo de «Cambiar turno» y «Cerrar día»; solo aparecen en la fase «Ticket y pago» con productos en la orden):
  - **«💵💳 Dividir pago»**: para cuando el cliente paga una parte con tarjeta y el resto en efectivo. Se escribe solo la parte **con tarjeta**; el efectivo se calcula solo (total menos tarjeta). La tarjeta debe ser mayor a $0 y menor que el total (si todo es con tarjeta, se elige Tarjeta). «Aplicar» deja el método en **pago dividido**: los botones Efectivo y Tarjeta se desmarcan y aparece un recuadro verde «Pago dividido · Tarjeta $X · Efectivo $Y» con «Quitar». «¿Con cuánto paga? · efectivo $Y» queda lleno con la parte en efectivo justa, así que se puede cobrar de inmediato; si el cliente entrega más, se cambia el monto y sale el cambio de esa parte. En la terminal se cobra solo la parte con tarjeta.
  - **«👥 Dividir cuenta»**: reparte el total en partes iguales entre 2 y 20 personas (botones − y +; si sobran centavos van a la primera persona). Cada persona tiene «💵 Efectivo» o «💳 Tarjeta». Abajo se ve cuánto suma cada lado. «Aplicar» deja el ticket en Efectivo si todos pagan en efectivo, en Tarjeta si todos pagan con tarjeta, o en pago dividido con la suma de cada lado. La parte en efectivo queda capturada justa en «¿Con cuánto paga?». Sigue siendo **un solo ticket**; la división es del pago.
  - Si después del pago dividido se cambia el descuento o la propina y la parte con tarjeta ya no es menor que el total, aparece un aviso rojo y no deja cobrar hasta ajustarlo en «Dividir pago».
  - En el ticket el método sale como **«Mixto»** («Efectivo y tarjeta») y se ve cuánto fue de cada uno: en la comanda («💳 Tarjeta $X · 💵 Efectivo $Y»), en Administración de pedidos («Mixto (💳 $X · 💵 $Y)») y en el histórico de Reportes. En el corte, en el cambio de turno, en Inicio y en Reportes cada parte se suma a su método: la parte en efectivo al efectivo esperado del cajón y la parte con tarjeta a tarjeta. Por eso un ticket mixto cuenta en las dos columnas. La propina de un ticket mixto se reparte en proporción para saber cuánta quedó en el cajón. En el filtro del histórico, un ticket mixto aparece tanto en Efectivo como en Tarjeta.
6. Pulsa **«Cobrar $X»**. Aparece «Cobro completado» con «Venta #N registrada», el total y, si pagaron en efectivo, **«Entrega de cambio»** en grande con cuánto dar y con cuánto pagaron (o «Pago justo, sin cambio»). Se queda en pantalla hasta tocar uno de los botones «Nueva venta» y «Ver comanda». La caja vuelve sola a la fase 1.

### 5.3 Cómo se calcula el total
- **Precio de una línea** = precio del producto + cargo de la leche elegida + precio de cada extra (por las veces que se puso), por la cantidad.
- **Subtotal** = suma de las líneas.
- **Descuento** = el porcentaje de la promoción (el escrito en el campo «Descuento») aplicado sobre el subtotal. Da el **consumo**.
- **Propina** = el porcentaje elegido aplicado sobre el **consumo ya con descuento**. La promoción nunca le quita nada a la propina.
- **Total** = consumo + propina. Es lo que se cobra.
- La propina no puede pasar del 100 % del consumo. Si se escribe más, el sistema muestra «La propina no puede pasar del 100% del consumo.» y no deja cobrar.
- Los precios no se pueden editar en la caja. El servidor los vuelve a leer del menú al cobrar (precio del producto, cargo de la leche, precio de los extras). Para cambiar un precio hay que hacerlo en Productos (administrador).

### 5.4 Para aquí, aquí en plástico o para llevar (importa para el inventario)
«¿Dónde se consume?» tiene tres opciones, con etiqueta corta en la caja («Aquí», «Aquí plástico», «Llevar»; viene en «Llevar»):
- **🍽️ Para aquí**: se descuenta lo que cada producto tiene marcado «🍽️ Aquí». Debajo dice «Se descuenta solo lo marcado para comer aquí en cada producto.»
- **🥤 Aquí en plástico**: se descuenta lo marcado «🥤 Aquí en plástico» (normalmente vaso y popote, sin tapa). Debajo dice «Se descuenta lo marcado para aquí en plástico en cada producto.»
- **🛍️ Para llevar**: se descuenta lo marcado «🛍️ Para llevar» (vaso, tapa, popote). Debajo dice «Se descuenta el empaque marcado para llevar en cada producto.»
Qué se descuenta en cada modo **se configura en el producto**, no en Inventario: en Productos → Editar producto, cada renglón de la receta tiene «Se descuenta en: 🍽️ Aquí · 🥤 Aquí en plástico · 🛍️ Para llevar» (ver 14.5). Al hacer el cambio, los renglones de empaque quedaron como estaban: vaso y popote en llevar y aquí en plástico; tapas y porta vasos solo para llevar; todo lo demás en los tres modos. En la comanda y en los tickets se ve «Aquí», «Aquí plástico» o «Llevar». Editar, quitar productos o cancelar respetan el modo con el que se cobró. Los **extras** siguen la regla vieja del insumo (si es empaque, no se descuenta para aquí).
- En bebidas con frío/caliente, se descuenta el empaque de la temperatura elegida (vaso frío o vaso caliente, según la receta del producto).
- La caja siempre arranca en «Para llevar» y **vuelve a «Para llevar» después de cada venta**. Es a propósito: si el cajero olvida cambiarlo, el sistema descuenta empaque de más y no de menos, que es el error más barato de corregir en el conteo.

### 5.5 Qué ocurre al cobrar (todo junto o nada)
1. Se crea el ticket con su folio consecutivo.
2. Aparece al instante como comanda «Nuevo» en el tablero de Comandas.
3. Con Inventario encendido, se descuentan los insumos según la receta de cada producto (incluida la leche elegida) y el empaque si es para llevar.
4. Se guarda la propina en su propio campo (no se mezcla con el consumo).
5. Se actualizan Reportes y el Corte de caja.
6. Si algo falla en cualquier punto, **no queda nada**: ni la venta ni el descuento a medias. El cajero verá un aviso.

### 5.6 Cosas que la caja NO permite
- Editar el precio de un producto al vender, o cobrar un monto distinto del calculado.
- Escribir un descuento libre (solo los tres de la lista).
- Propina en pesos (solo en porcentaje, de 0 a 100 %).
- Combinar más de dos formas de pago en un ticket: el pago dividido es solo tarjeta + efectivo.
- Dividir una cuenta en varios tickets separados: «Dividir cuenta» reparte el pago, pero sigue siendo un solo ticket y una sola comanda.
- Vender un producto pausado o inactivo (no aparece en el catálogo).
- Cobrar con el corte del día ya hecho.
- Guardar un ticket «para después»: el ticket en armado vive en la pantalla. **Si sales de Punto de venta a otro módulo o recargas la página, el ticket en armado se pierde.** Termina el cobro antes de irte.
- Asignar un cliente de lealtad, si el CONTEXTO EN VIVO dice que ese módulo está oculto (ver sección 15).
- Cobrar sin internet.

### 5.7 Errores y avisos frecuentes al cobrar
- «Se perdió la conexión» justo al pulsar «Cobrar»: **la venta pudo registrarse igual.** Antes de cobrar de nuevo, revisa en Comandas si el pedido ya existe; el sistema no protege contra cobros duplicados (ver 18.11).
- «No se pudo guardar» con un motivo: lee el motivo; casi siempre se explica solo.
- «El corte de caja de hoy ya está cerrado»: hay que reabrir el turno en Corte de caja (administrador).
- «Mercado Pago está desactivado en Ajustes»: el módulo se apagó; elige otro método.
- «El producto "X" ya no está en el menú»: alguien lo pausó o borró mientras armabas el ticket. Quítalo del ticket.
- «Producto no encontrado en el ticket»: el producto ya no existe. Quítalo y vuelve a intentar.
- «El ticket está vacío»: agrega al menos un producto.
- «Demasiados renglones en un solo ticket»: el máximo es 60 renglones por ticket.
- Cantidad: mínimo 1, máximo 99 por renglón.

---

## 6. ¿POR QUÉ NO ME DEJA COBRAR? — lista de revisión

Revisar en este orden:
1. **¿Hay una franja ámbar arriba que dice «La caja de hoy está cerrada»?** El corte de hoy ya se registró. Un administrador debe entrar a Corte de caja y pulsar «Reabrir turno». (Después habrá que hacer el corte otra vez.)
2. **¿El ticket tiene productos?** Sin renglones el botón «Cobrar» está desactivado.
3. **¿El pago es en efectivo?** El botón se activa hasta que «¿Con cuánto paga?» sea igual o mayor que el total. Si el cliente pagó justo, escribe el mismo monto del total. Si dice «Faltan $X» en rojo, falta dinero o falta capturar el monto.
4. **¿Escribiste un porcentaje de propina mayor a 100?** Corrige el porcentaje: el máximo es 100 %.
5. **¿Aparece «Guardando…» / «Cobrando…»?** Hay otra acción en proceso; espera a que termine.
6. **¿La lista de productos está vacía?** Faltan productos activos: administrador → Productos.
7. **¿Falló con un aviso?** Lee el aviso: normalmente dice el motivo (producto que ya no está en el menú, método de pago apagado…).
8. **¿No carga nada / se quedó cargando?** Puede no haber internet: sin conexión no se puede cobrar.

---

## 7. CORTE DE CAJA [Todos; reabrir y el historial solo administradores]

Cualquier persona activa del equipo puede hacer el corte del día (quien cierra suele ser la barista). Un empleado no ve el botón «Reabrir turno» ni la lista «Cortes anteriores»; si hay que corregir algo después del corte, un administrador reabre el turno.

Cierra el día: separa lo cobrado en efectivo de lo cobrado con tarjeta o pagos digitales y concilia el efectivo contra lo que hay físicamente. Mientras el corte esté cerrado, el punto de venta no cobra.

### 7.1 La pantalla
Cabecera: «Corte de caja». Cuatro tarjetas de resumen:
- **Venta total del día**: suma de todos los tickets del día no cancelados, con propina (dice cuánta propina incluye).
- **Ventas en efectivo**: lo cobrado en efectivo (incluye la propina en efectivo y la parte en efectivo de los pagos divididos).
- **Ventas con tarjeta**: lo cobrado con tarjeta, incluida la parte con tarjeta de los pagos divididos. Un ticket con pago dividido cuenta en los dos renglones. Si algún ticket viejo quedó como «Mercado Pago», se suma aquí, porque la terminal de Mercado Pago cobra con tarjeta.
- **Gastos en efectivo** (recuadro «🧾 Gastos en efectivo», en Corte de caja y en la ventana «Cerrar día»): si durante el día salió dinero del cajón para pagar algo (hielo, garrafón, un proveedor), se toca **«+ Registrar gasto»**, se escribe en qué se gastó y el monto, y **«Guardar»**. Cualquier persona activa puede registrarlo. Cada gasto se lista con hora y quién lo anotó, y tiene «Quitar» por si se capturó mal. Si el monto es mayor a lo que debería haber en el cajón, sale un aviso rojo y hay que tocar **«Sí, guardar»** para confirmarlo. Con el día cerrado ya no se puede agregar ni quitar. Los gastos **restan** del efectivo esperado; en la conciliación aparece «Gastos en efectivo −$X». En el cambio de turno se restan los gastos registrados durante ese turno. El corte guarda el total de gastos aparte.
- **Efectivo esperado en caja**: fondo de apertura + ventas en efectivo − gastos en efectivo. Debajo dice «Fondo $X + ventas en efectivo» o «Sin fondo de apertura registrado».

En «Cierre de hoy», **«Conciliación de efectivo»**: Fondo de apertura (el del primer turno del día), Ventas en efectivo, Propina en efectivo (si hubo) y **Efectivo esperado en caja**. A la derecha, «Ventas del día por forma de pago» con Efectivo y Tarjeta.

### 7.2 Cómo se hace el corte
1. Cuenta **todo** el dinero de la caja, con el fondo incluido.
2. Escribe la cifra en **«Efectivo contado en caja (incluye el fondo)»**. El sistema dice al instante «El efectivo coincide ✓», «Sobrante de $X» o «Faltante de $X».
3. Opcional: escribe una explicación en «Notas del corte (opcional)» (hasta 400 caracteres).
4. Pulsa **«Confirmar corte del día»**.
5. Aparece el aviso «Corte registrado» con «La caja cuadró exacta.», «Sobraron $X en el cajón.» o «Faltaron $X en el cajón.»
6. **Animación de cierre**: baja una cortina metálica oscura con el logo TM en amarillo, «Día cerrado», «Buenas noches, [nombre]. Hasta mañana.» y tres etiquetas: lo vendido, los tickets y «Caja cuadrada ✓» o la diferencia. Se levanta con un toque o sola a los pocos segundos. Sale igual al cerrar con «🌙 Cerrar día» desde el Punto de venta. Con «reducir movimiento» aparece sin moverse.

Después del corte no se pueden registrar más ventas del día; solo un administrador puede reabrirlo.

### 7.3 Qué significa cada número (importante para contar bien)
- **Efectivo esperado en caja** = fondo de apertura del primer turno + tickets del día pagados en efectivo y no cancelados, **con propina incluida**. Es lo mismo que calcula «🌙 Cerrar día» en el Punto de venta.
- El corte guarda el **efectivo de ventas**: lo contado menos el fondo. La **diferencia** = efectivo contado − efectivo esperado en caja (es igual con o sin el fondo). Si se contó menos que el fondo, la nota del corte lo dice.
- Si no se inició el día, el fondo es $0 y se compara solo contra las ventas en efectivo.
- **Tarjeta** se registra, pero no se cuenta contra la caja: se compara con el reporte de la terminal.
- **La propina** se guarda separada. Después del corte, el registro dice cuánta propina hubo en total y cuánta de esa fue en efectivo (la que se reparte de la caja).
- Los tickets cancelados no cuentan.

### 7.4 Corte ya hecho
La tarjeta cambia a «La caja ya está cerrada» con la insignia «Turno cerrado», quién lo cerró y a qué hora, y el resumen: efectivo de ventas esperado, efectivo de ventas contado, tarjeta, propina del día (con la parte en efectivo) y la diferencia («Exacto ✓», «+$X» o «−$X»), más las notas.

### 7.5 Reabrir el turno
- Botón **«Reabrir turno»** → confirma con **«Sí, reabrir»** (advierte «Se eliminará el corte de hoy.»; la confirmación se cancela sola a los 6 segundos).
- Efecto: se **elimina el registro del corte de hoy** y el punto de venta vuelve a cobrar. Aviso: «Turno reabierto — El punto de venta puede volver a cobrar.»
- Cuando termines hay que **hacer el corte de nuevo**. El corte anterior no se conserva.
- Úsalo si el corte se hizo por error o si hay que cobrar algo más ese mismo día.

### 7.6 Historial
Abajo, «Cortes anteriores» lista los 12 más recientes: día, número de tickets, quién cerró, propina, esperado, contado y diferencia con sus notas. Si aún no hay: «Aún no hay cortes registrados.»

### 7.7 Reglas y límites del corte
- **El corte siempre es del día de hoy** (día operativo del negocio). No hay forma de hacer o registrar el corte de un día anterior.
- Solo puede haber un corte por día: si intentas cerrar otra vez el mismo día el sistema dice «El corte de hoy ya fue registrado».
- Un día en el que nunca se hizo el corte se queda sin corte; no se puede completar después.
- Un ticket solo se puede cancelar, borrar o corregir mientras el corte de **su** día no exista. Con el corte hecho, esa venta queda cerrada (salvo que se reabra el turno de hoy, y eso solo aplica al día actual).
- El día se calcula con la zona horaria de Ajustes y es el **día calendario** (de las 00:00 a las 24:00 de esa zona). **No hay una hora de cierre configurable**: una venta hecha a las 00:30 cuenta para el día siguiente y no entra en el corte del día anterior. Si el corte «no cuadra con el día», revisa primero la zona horaria en Ajustes.
- Un día en el que nunca se hizo el corte no genera ningún aviso: el sistema no avisa de cortes pendientes.

---

## 8. REPORTES [Solo administradores]

Una sola pantalla que responde «¿cómo me fue en…?». Todo lo que se ve responde al periodo elegido arriba. Los días se cuentan en la zona horaria del negocio, igual que el corte de caja, así que las cifras cuadran con el corte.

### 8.1 Elegir el periodo
- Botones: **Hoy** (viene seleccionado), **Ayer**, **7 días**, **Este mes**, **Mes pasado**, **Este año** y **📅 Otras fechas**.
- «Otras fechas» abre **Desde** y **Hasta** para cualquier rango, desde la primera venta. Debajo dice cuántos días abarca.
- Rangos de más de 62 días se muestran por mes; los demás, por día.

### 8.2 Lo vendido (tarjeta oscura de arriba)
- «Vendiste [periodo]» y el total grande: lo cobrado, ya con descuentos y con propina.
- Comparación con el periodo anterior del mismo tamaño: «▲ N% más que…» (verde) o «▼ N% menos que…» (naranja). Hoy se compara con ayer, 7 días con los 7 anteriores, Este mes con el mes pasado a la misma fecha, Mes pasado con el mes anterior, Este año con el año pasado a la misma fecha, y Otras fechas con el mismo número de días justo antes.
- Tres cifras: **ventas** (tickets cobrados, sin cancelados), **por venta, en promedio** (total ÷ ventas) y **productos** (piezas).
- Línea chica, solo si aplica: cuánta propina incluye, cuánto se dejó de cobrar en descuentos y cuántos tickets se cancelaron. Los cancelados nunca suman dinero.

### 8.3 ¿Qué día se vendió más? / ¿A qué hora se vendió?
- Con un solo día (Hoy, Ayer o una fecha suelta) se ven barras por hora, de 7 am a 10 pm, y la hora más fuerte.
- Con varios días se ven barras por día (o por mes en rangos largos) y «El mejor fue…». **Tocar una barra** abre ese día (o ese mes).
- Si el rango cae en los últimos 9 días, abajo sale además «¿A qué hora se vende más?». Para fechas más viejas las horas no se muestran.

### 8.4 ¿Cómo te pagaron?
Barra con el reparto y, por método, el monto y el % de lo vendido. Efectivo y Tarjeta siempre; Mercado Pago solo si hubo. Tarjeta y Mercado Pago se registran, no se cobran desde la app.

### 8.5 ¿Qué se vendió más?
Los 5 primeros por unidades, con cuánto vendieron y su % de las piezas; «Ver los N» muestra hasta 15. Botones por categoría para filtrar. «(fuera del menú)» marca productos que ya se borraron, y sus ventas siguen contando. El importe es a precio de lista, sin descuentos ni propina, por eso no siempre suma igual al total.

### 8.6 Ver cada venta
Tarjeta «🧾 Ver cada venta» con cuántos tickets hubo; «Abrir» la despliega. Filtros: Todos, Efectivo, Tarjeta y la casilla «Mostrar cancelados» (marcada de inicio). Cada fila trae folio, fecha y hora, método y qué se llevó; los cancelados llevan la etiqueta «Cancelado» y el monto tachado. Al tocar una venta se ven sus renglones, método, para aquí o para llevar, descuento, propina y quién cobró. 50 por página con «← Más recientes» y «Más antiguas →». No muestra leche, dulzor, extras ni notas.

### 8.7 Descargar para Excel
Botón arriba a la derecha (dice «Preparando…» mientras trabaja). Descarga todos los tickets del periodo, incluidos los cancelados, hasta 5 000 (los más recientes si hay más; el aviso lo dice). El archivo se llama `ventas-[desde]-a-[hasta].csv`, abre bien en Excel y trae: Folio, Fecha, Hora, Estado, Pago, Servicio, Piezas, Subtotal, Descuento, Propina, Total, Cliente, Cobró y Productos.

### 8.8 Errores
- «No se pudieron leer las ventas. Revisa la conexión.»: internet.
- «La fecha inicial es posterior a la final. Revisa el rango.»: corrige las fechas.
- «El histórico de ventas todavía no está disponible: falta una actualización de la base de datos…»: es técnico.

### 8.9 Lo que Reportes no hace
No modifica ni cancela tickets (eso es Administración de pedidos), no exporta a PDF, no filtra por producto o cajero y no separa las propinas por método de pago.

---

## 9. AJUSTES [Solo administradores; el manual y los videos los ven todos]

Arriba de todo está el **Manual del sistema** («Instrucciones», se abre con «Abrir manual»). Un empleado que entra a Ajustes solo ve el manual y los videos, con el título «Manual y videos»; el resto de la pantalla es de administración. Las pantallas ya no traen un texto explicativo bajo el título: esas explicaciones están en el manual.

Debajo del manual están los **Videos guía** («Aprende viendo»): un video por tarea, de menos de un minuto, con voz y subtítulos. Están en pestañas y numerados en el orden en que se usan. Toca uno y se abre ahí mismo; el botón «Siguiente» abre el que sigue de esa pestaña.
- **Turno en caja** (todos): 1 Iniciar el día; 2 Cobrar una venta; 3 Aquí, aquí en plástico o para llevar; 4 Dividir pago y dividir cuenta; 5 Registrar un gasto; 6 Cambiar turno y cerrar el día.
- **Inventario** (todos): 1 Lista de compras; 2 Registrar una compra; 3 Registrar merma; 4 Conteo físico.
- **Menú y administración** (administrador): 1 Dar de alta un insumo; 2 Agregar un producto nuevo; 3 Cambiar una receta; 4 Cambiar un precio o sacar algo del menú; 5 Registrar un lote; 6 Corregir o cancelar un ticket. El empleado ve esta pestaña como **Menú** y solo con «Cambiar un precio o sacar algo del menú».
Si alguien pregunta cómo hacer una de esas tareas, además de explicarla puedes decirle que hay un video en Ajustes.

Botones y secciones, de arriba abajo. Si hay cuentas esperando, arriba aparece «N cuenta(s) esperando autorización»: se activan en «Equipo».

### 9.1 Datos del negocio / Identidad y operación
- **Sucursal**: nombre de la sucursal (hasta 120 caracteres, obligatorio).
- **Zona horaria**: define el día operativo, de lo que depende el corte de caja. Opciones: America/Mexico_City, America/Tijuana, America/Monterrey, America/Cancun, America/Hermosillo, America/Bogota, America/Lima, America/Santiago, America/Argentina/Buenos_Aires y Europe/Madrid.
- **Fondo de caja**: informativo en el corte (de 0 a 1 000 000). Vacío se guarda como 0.
- **Reseñas de Google**: «Enlace para dejar reseña» (debe empezar con http:// o https://), «Calificación actual» (de 0 a 5, opcional) y «Número de reseñas» (opcional). Se capturan a mano. El enlace sale del Perfil de empresa de Google → «Pedir reseñas», o con el identificador del lugar: `https://search.google.com/local/writereview?placeid=…`. Al guardarlo, el QR para dejar reseña aparece ahí mismo, debajo del enlace, con el botón «Abrir página de reseñas».
- Botón **«Guardar ajustes»**: valida todos los campos a la vez; si uno falla no se guarda ninguno. Aviso «Ajustes guardados».

Lo que **no** se puede cambiar desde la pantalla: el nombre del negocio y la moneda.

Detalle: el formulario de Ajustes se carga una vez al abrir la pantalla. Si otro administrador cambia ajustes mientras lo tienes abierto, no se actualiza solo; recarga la página antes de guardar para no pisar sus cambios.

### 9.2 Logo del negocio
Botón «Subir logo» / «Cambiar logo» y «Quitar» (sin confirmación). Máximo 25 MB por imagen. El logo solo se muestra en esta tarjeta de Ajustes. Si el servicio de imágenes no está configurado, en lugar del botón dice «La carga de imágenes está desactivada en este ambiente.» (pasa en el ambiente de pruebas); en el formulario de producto dice «La carga de fotos está desactivada en este ambiente. Se muestra el emoji del producto.». En producción lo resuelve quien instaló el sistema.

### 9.3 Módulos (interruptores)
Se aplican al instante al tocarlos (no hay botón de guardar) y **cambian el comportamiento real** del sistema, no solo lo que se ve. Aviso: «Módulo actualizado».
- **Inventario de insumos**: apagado, las ventas dejan de descontar existencias; el módulo Inventario muestra «Inventario está desactivado»; el POS deja de recordar el empaque.
- **Reseñas de Google**: muestra u oculta el QR de reseñas en Ajustes.
- **Pagos con Mercado Pago**: hoy no cambia la caja, que solo ofrece Efectivo y Tarjeta. Se conserva para las ventas viejas registradas con ese método.
- «Lealtad y clientes»: la tarjeta de sellos; solo aparece si el módulo está visible (ver sección 15).

Ojo: apagar Inventario no borra nada; las ventas hechas con el módulo apagado simplemente no descontaron insumos, y al encenderlo de nuevo no se recalculan. Piénsalo antes de mover un interruptor a media operación.

### 9.4 Catálogo inicial sugerido
Solo aparece cuando la carta está **vacía**. Botón **«Cargar catálogo inicial»**: carga la carta base de TomoMatcha (22 productos, 26 insumos con sus recetas, 5 leches, 5 extras y 4 categorías: Matcha, Café, Té e infusiones y Bakery). Todo queda editable; las existencias arrancan en **cero** porque el inventario real se cuenta, no se adivina. Después, la tarjeta «Catálogo» solo muestra el resumen (cuántos productos e insumos hay y la fecha en que se cargó). Si ya hay productos, no se puede volver a cargar («Ya hay productos en la carta. El catálogo inicial sólo se puede cargar cuando está vacía.»).

### 9.5 Conexiones
Tarjeta «Servicios del sistema» con Base de datos, Inicio de sesión e Imágenes, cada uno con «Conectado». Si el servicio de imágenes no está configurado (pasa en el ambiente de pruebas), dice «Desactivado» con la nota «La carga de fotos de productos y del logotipo está desactivada en este ambiente. El resto del sistema funciona con normalidad.»

### 9.6 Equipo — quién puede entrar
Lista con las cuentas: primero las pendientes, luego las activas. En cada fila: nombre, insignias («Tú», «Pendiente»), correo, selector de rol (Administrador / Empleado) y botones.
- **Activar**: da acceso a una cuenta pendiente. Aviso «Cuenta activada».
- **Desactivar** (con confirmación «Sí»): la persona deja de entrar; su historial de ventas se conserva. Aviso «Cuenta desactivada».
- **Rol**: cambia entre Administrador y Empleado.
- **Quitar** (confirmación «Sí, quitar»): elimina a la persona de la lista del equipo y **no se puede deshacer**. Sus ventas y cortes se conservan con su nombre. Si esa persona vuelve a iniciar sesión, queda de nuevo como empleado en espera de activación.
- Reglas: **no puedes cambiar tu propio rol, ni desactivarte, ni quitarte**. Si necesitas cambiar tu rol, otro administrador debe hacerlo («No puedes cambiar tu propio rol. Pídele a otro administrador que lo haga.»). El sistema exige que quede al menos un administrador activo.
- No se pueden invitar ni crear personas desde la aplicación: cada quien crea su cuenta iniciando sesión, y luego se activa aquí. El nombre y el correo vienen de la cuenta de inicio de sesión y no se editan en la aplicación.

---

## 10. COMANDAS — el tablero de la barra [Todos]

Cada venta cobrada llega aquí como una tarjeta. El tablero tiene **tres columnas** y el pedido avanza de izquierda a derecha con un toque por paso.

### 10.1 Pantalla
- Cabecera: «Barra · flujo de pedidos» y el título «Comandas». No tiene botones: para cobrar se va al Punto de venta desde el menú. Ya no hay «Pantalla completa» ni «+ Nueva venta».
- Si no hay pedidos activos aparece «La barra está al día» con el botón «Abrir punto de venta».
- Cada columna lleva en su encabezado un punto y el contador de su color, y una línea de color debajo; las columnas se separan con una línea vertical. Son **dos columnas** (pedido de TomoMatcha, 04/12; antes había una de «Listo»): **Por hacer** («Nada por hacer. Al cobrar, el pedido aparece aquí.») y **Entregado** («Aún no hay entregas hoy.»). Cada una lleva un contador. Los tickets viejos que hubieran quedado en «Listo» aparecen en Por hacer.
- Ya no existe la columna «En preparación». Un ticket viejo que se quedó en ese estado aparece en «Por hacer» y avanza igual.
- **Por hacer** pone la más nueva arriba (lo recién cobrado se ve sin bajar; las atrasadas se reconocen por el borde rojo). **Entregado** también va de la más reciente a la más antigua y muestra las últimas 6; si hay más aparece el botón «Ver todas (+N entregadas hoy)», y «Ver sólo las últimas» las vuelve a ocultar.
- Desde tablet se ven las tres columnas juntas. Solo en celular se desliza de lado.

### 10.2 La tarjeta de un pedido
- Arriba: el folio (#12) y la hora en que se cobró.
- A la derecha: «hace N min» mientras no esté entregado (después de una hora dice «3 h» y después de un día «2 días»). **Menos de 10 minutos** se ve normal, **desde 10** en naranja y **desde 20** cambia a una etiqueta roja «⚠ N min» y el borde de la tarjeta se vuelve rojo y más grueso. Al entregarse muestra «✔ HH:MM».
- **Colores tipo semáforo**: cada tarjeta lleva el borde del color de su columna, el fondo de la página no cambia. **Por hacer** en naranja y **Entregado** en verde tenue (la tarjeta se ve un poco más apagada porque ya no pide atención). El rojo solo aparece en pedidos de 20 minutos o más.
- El contador corre desde que se cobró; **no se reinicia** al cambiar de estado. Se recalcula con cada actualización de pantalla (cada ~15 segundos), no cada segundo.
- Si se cobró con nombre («¿A nombre de?») o con cliente de lealtad, el nombre sale primero, **grande, en mayúsculas y resaltado en amarillo**, para llamarlo al entregar.
- Debajo, la etiqueta de servicio: «🍽️ Para aquí» o «🥤 Para llevar».
- Renglones: cantidad × producto con su importe a la derecha y, debajo, el desglose con los precios del momento del cobro (producto, leche «sin costo» o «+$X», cada extra «+$X», con «2×» adelante si la bebida lleva más de uno, y «$precio × N» si hay más de un producto igual). Luego «Sin azúcar» o «N% dulzor» y «Caliente» o «Frío». Las notas del cajero salen en cursiva con 📝.
- Pie: total; si hubo propina, «incluye $X de propina»; si hubo descuento, «· descuento N% (−$X)»; el método de pago. Si el pago fue dividido, debajo sale un recuadro verde «💳 Tarjeta $X · 💵 Efectivo $Y» con cuánto fue de cada uno.

### 10.3 Cómo avanza un pedido
1. **Por hacer** → botón **«Marcar entregado»**.
2. **Entregado**: termina el flujo.

- Si te adelantaste, en la tarjeta entregada está el botón **«↩ Regresar a por hacer»**.
- Cualquier cuenta activa (empleado o administrador) puede mover pedidos. No pide confirmación ni muestra aviso.
- Mover un pedido **no cambia dinero ni inventario**: los estados son de la barra, no de la caja.
- Se puede seguir moviendo comandas aunque el corte del día ya esté hecho.
- Cuidado con dos dispositivos a la vez: el sistema recibe «avanzar» o «regresar», no «pasar a tal estado». Si dos personas pulsan al mismo tiempo, el pedido puede pasar de «Por hacer» a «Entregado» de un jalón.
- Lo que se quede sin marcar **se cierra solo**: al hacer el corte, los pedidos pendientes de ese día o de días anteriores pasan a «Entregado»; si un día no hubo corte, pasa al iniciar el siguiente día o turno. Solo ordena el tablero: no cambia ventas, inventario ni puntos.

### 10.4 Controles de administrador en la tarjeta
- **«Cancelar ticket»** → «Se devuelven insumos y sellos.» → **«Sí, cancelar»** (o «Cancelar» para arrepentirse). Ver sección 11.
- **«Más opciones»** → **«Borrar ticket»** → «Desaparece del histórico y de los reportes. No se puede deshacer.» → **«Sí, borrar»**.
- Las confirmaciones se desarman solas a los 6 segundos.
- Solo administradores ven estos botones.

### 10.5 Tickets cancelados
Debajo del tablero, si hay cancelados **de hoy**, aparece «N ticket(s) cancelado(s) hoy» que se despliega con el folio, la hora y el total tachado (y «Borrar» para administradores). Un cancelado de un día anterior ya no sale en Comandas; se ve en Administración de pedidos (etiqueta «Cancelado») y en Reportes (etiqueta «Anulado»).

### 10.6 Qué se ve de días anteriores
Comandas carga los últimos ~9 días de ventas más todos los pedidos abiertos de cualquier fecha. La columna Entregado solo muestra lo entregado de **hoy**.

---

## 11. ADMINISTRACIÓN DE PEDIDOS — corregir y borrar [Consultar: todos; corregir y borrar: solo administradores]

**Empleado**: entra a la misma ruta, pero la pantalla se llama «Tickets» con encabezado «Consulta». Ve la lista de tickets de los últimos días con el selector de día, los totales y el detalle de cada ticket (productos, precio, pago con los montos si fue mixto, descuento). **No** ve «Borrar ticket», «Quitar», los contadores de cantidad, «Agregar producto» ni la bitácora de «Tickets borrados». Para corregir algo debe pedírselo a quien tiene la cuenta de administrador.

Ruta «Administración de pedidos». Encabezado: «Solo administración». Sirve para corregir capturas: agregar un producto que faltó, cambiar cantidades, quitar un producto suelto o borrar el ticket completo.

### 11.1 Qué muestra
- Un selector de día: «Últimos días (todo lo cargado)», «Hoy» o cualquiera de los días con ventas dentro de lo cargado. Sin buscador. Para fechas más viejas, el histórico de Reportes.
- Lista de tickets de la ventana cargada (últimos ~9 días más abiertos de cualquier día), del más nuevo al más antiguo. **Un ticket de hace más de 9 días no se puede cancelar, borrar ni editar desde ninguna pantalla**; solo se puede ver en el histórico de Reportes.
- Tarjetas: «Tickets», «Productos» (suma unidades e incluye cancelados aunque diga «Renglones cobrados») e «Importe» (sin contar cancelados).
- Cada ticket: folio, hora y fecha, número de productos, método de pago y quién cobró; el estado («Por hacer», «Entregado» o «Cancelado»); y el botón «Borrar ticket». Al desplegarlo se ven sus renglones con botones − y + para la cantidad, «Quitar», y abajo la fila «Agregar» para sumar un producto.

### 11.2 Tres acciones que NO son lo mismo

| | Cancelar ticket | Quitar un renglón | Borrar ticket |
| --- | --- | --- | --- |
| Dónde | Comandas | Administración de pedidos | Comandas y Administración de pedidos |
| Qué pasa con la venta | Se **conserva** marcada como cancelada («Anulado» en Reportes) | Sigue existiendo sin ese producto | **Desaparece** de la base y de los reportes |
| Insumos | Se devuelven | Se devuelven los de ese producto | Se devuelven (si no estaba cancelado; uno cancelado ya los devolvió) |
| Dinero | Ya no suma en ninguna cifra | Se recalculan subtotal y total | Deja de existir |
| Folio | Se conserva (explica un hueco) | Igual | **Queda un hueco** en los folios; no se reutiliza |
| Se puede deshacer | No | No | No |
| Cuándo usarlo | El día a día: la venta ocurrió pero se cobró mal | Sobra un producto del ticket | Solo para limpiar datos de prueba |

**Regla de oro:** si dudas entre cancelar y borrar, **cancela**: conserva la información y devuelve los insumos igual.

### 11.3 Cancelar un ticket
- En Comandas: «Cancelar ticket» → «Sí, cancelar». Aviso: «Ticket #N cancelado — Se devolvieron los insumos y los sellos.»
- Devuelve al inventario los insumos que esa venta descontó y que todavía no se le habían devuelto: si antes se quitó un renglón, lo de ese renglón ya regresó y no vuelve a sumarse. Si el módulo Inventario estaba apagado cuando se vendió, no había nada que devolver.
- Si alguno de esos insumos **se contó o ajustó después de la venta**, el aviso dice «Hubo un conteo después de esta venta. Si no la vuelves a cobrar, cuenta de nuevo: …». El conteo ya reflejaba esa venta, así que lo devuelto queda de más. Si el ticket se vuelve a cobrar, el cobro nuevo descuenta otra vez y no hay que contar. Al borrar un ticket sale el mismo aviso.
- La venta se queda con su folio, sus renglones y su total, pero **ninguna suma la cuenta**: ni Reportes ni el corte.
- Funciona con tickets ya entregados.
- **No se puede deshacer** ni reactivar; un ticket cancelado ya no se mueve («Un ticket cancelado ya no se mueve.»).
- Errores: «El ticket #N ya estaba cancelado» y **«El corte del día de este ticket ya se cerró; cancelarlo descuadraría la caja»**.

### 11.4 Quitar un renglón
- En Administración de pedidos: despliega el ticket → «Quitar» junto al producto → «Se devuelven sus insumos y se recalcula el ticket.» → **«Sí, quitar»**. Aviso: «Producto quitado del ticket».
- Recalcula subtotal y total con el descuento del ticket. **La propina se conserva** tal como la dejó el cliente y solo se recorta si el consumo baja por debajo de ella. Si hay una nota «Incluye $X de propina, que se conserva al quitar productos.»
- Devuelve los insumos de ese producto según la receta actual, respetando si el pedido era para aquí (no devuelve empaque) y la leche elegida. **Nunca devuelve más de lo que el ticket descontó**: si la receta cambió después de la venta, se devuelve como máximo lo que salió; si la venta se hizo con Inventario apagado o el ticket ya estaba cancelado, no devuelve nada.
- **El último renglón no se puede quitar**: sale «Es el único producto del ticket; borra el ticket completo». Un renglón con cantidad 3 cuenta como un solo renglón.
- Si el ticket tiene un solo renglón, en lugar de «Quitar» dice «Único producto».

### 11.4b Agregar productos y cambiar cantidades
- Solo administradores, en tickets que **no estén cancelados** y cuyo día **no tenga corte**. Si no se puede, los botones no aparecen y la cantidad se ve fija («2× Latte»).
- **Cambiar cantidad**: despliega el ticket y usa − o + junto al producto. Cada toque guarda al momento. Aviso «Cantidad actualizada». El − llega hasta 1; para quitar el producto completo está «Quitar». Máximo 99.
- **Agregar**: en la fila «Agregar» elige el producto (aparece con su precio), la leche si el producto la lleva («Leche de la casa» por omisión), la cantidad con − y +, y pulsa **«Agregar»**. Aviso «Producto agregado». Desde aquí no se eligen extras, dulzor ni temperatura; si hacen falta, cobra el producto aparte en el Punto de venta.
- El **precio lo pone el sistema** (el del menú en ese momento, más el cargo de la leche). Subtotal, descuento del ticket y total se recalculan; la propina se conserva.
- **Inventario**: lo que se agrega o se sube descuenta su receta como una venta (sin empaque si era para aquí). Lo que se baja devuelve sus insumos, sin devolver nunca más de lo que el ticket descontó.
- Si el ticket ya estaba «Entregado» y se agregan productos o se sube una cantidad, **vuelve a «Nuevo»** en Comandas para que barra prepare lo que falta.
- Errores: «El ticket está cancelado; ya no se puede cambiar», «El corte del día de este ticket ya se cerró; cambiarlo descuadraría la caja», «El producto "X" ya no está en el menú».

### 11.5 Borrar un ticket
- «Borrar ticket» → «Desaparece del histórico. No se puede deshacer.» → **«Sí, borrar»**. Aviso «Ticket #N borrado».
- Antes de borrar se guarda una copia: al final de la pantalla, «Tickets borrados (N)» lista los últimos 50 borrados con folio, fecha de venta, importe, método, sus productos con precio, quién lo borró y cuándo. La copia es solo para consulta: el ticket no vuelve a contar en ventas, caja ni inventario.
- Primero devuelve insumos y retira el sello (si no estaba cancelado) y después elimina la venta con su bitácora. Un ticket ya cancelado también se puede borrar.
- El folio no se reutiliza.
- Solo administradores. Existe para limpiar pruebas.

### 11.6 Regla del corte cerrado (aplica a las tres acciones)
Cancelar, quitar renglones, agregar productos, cambiar cantidades y borrar están **bloqueados si el día de ese ticket ya tiene corte de caja**. Los errores dicen «El corte del día de este ticket ya se cerró; …». En la pantalla se ve el aviso rojo «El corte de este día ya se cerró: el ticket ya no se puede modificar.» (los botones no se desactivan; el servidor es el que rechaza).
- Para tocar un ticket de **hoy** después de cerrar: Corte de caja → «Reabrir turno», hacer la corrección y cerrar de nuevo.
- Para tocar un ticket de un día anterior con corte hecho: **no hay forma** en el sistema.
- Un día anterior en el que **nunca** se hizo el corte no está bloqueado: sus tickets se pueden cancelar (un administrador, y siempre que estén dentro de los últimos ~9 días).

### 11.7 Qué se puede corregir y qué no en un ticket ya cobrado
- **No se puede editar** en un ticket cobrado: el método de pago, la propina, «Para aquí/Para llevar», el descuento, el cliente, la fecha y hora, el folio, el efectivo recibido, ni la leche, el dulzor, la temperatura, los extras o las notas de un renglón ya cobrado.
- **Lo que sí se puede hacer**: mover el estado (cualquier cuenta), y (solo administradores, con el corte del día sin hacer) agregar productos, cambiar cantidades, cancelar, quitar un renglón o borrar.
- **Cómo se corrige un cobro equivocado** (método de pago, propina, modo de servicio, descuento): un administrador **cancela** el ticket y se **vuelve a cobrar** correctamente en el Punto de venta. La venta nueva tendrá otro folio y la hora actual. Solo funciona si el corte del día del ticket original no se ha hecho.
- **Si faltó un producto** en un ticket ya cobrado: agrégalo desde Administración de pedidos (sección 11.4b). Si necesita extras o notas, cóbralo aparte en un ticket nuevo.
- Los precios de los tickets viejos **no cambian** si después se cambia el precio, el nombre o se borra el producto: cada ticket guarda su propia copia (nombre, precio, foto, leche y extras con su precio).

---

## 12. INVENTARIO DE INSUMOS [Todos, con limitaciones para empleados]

Aquí viven las existencias: matcha, leches, jarabes, vasos, bakery. No se capturan a mano cada día: cada venta descuenta sola lo que dice la receta del producto (si el módulo está encendido). Lo que sí se registra a mano es lo que **llega** (compras), lo que se **tira** (merma) y el **conteo físico**. Desde el rediseño también guarda **cuánto cuesta** cada insumo y calcula **cuánto cuesta y cuánto deja** cada producto.

### 12.1 Quién puede qué
| Acción | Empleado | Administrador |
| --- | --- | --- |
| Ver lista, buscar, filtrar, abrir la ficha y su historial | Sí | Sí |
| «Conteo físico» y «Conteo» en la ficha | Sí | Sí |
| «Registrar compra» (también desde la ficha) | Sí | Sí |
| «Merma» | Sí | Sí |
| «Exportar a Excel» | Sí | Sí |
| Ver costos por insumo y la pestaña «Costos y margen» | No | Sí |
| «+ Nuevo insumo», «Editar insumo», «Eliminar insumo» | No | Sí |

Si Inventario está apagado en Ajustes, la pantalla dice «Inventario está desactivado» y las ventas dejan de descontar existencias.

### 12.2 Pantalla
- Título «Inventario» con «+ Nuevo insumo» (solo administrador).
- **Resumen** en un recuadro blanco con cuatro cifras:
  - **Valor del inventario**: existencia por costo de todos los insumos (los negativos no cuentan). Debajo dice cuántos insumos no tienen costo.
  - **Bajo mínimo**: cuántos están en el mínimo o por debajo. Al tocarlo filtra la lista «Bajo mínimo».
  - **Próximo a agotarse**: el insumo de Producción, Repostería o Insumo con menor duración estimada, con «Duración estimada: N días» (en rojo si son menos de 3). Sin historial de consumo dice «Sin datos · Requiere historial de consumo».
- Debajo del resumen, las tres acciones de todos los días: **«🧮 Conteo físico»**, **«📥 Registrar compra»** y **«Exportar a Excel»**.
- Administradores ven dos pestañas: **Existencias** y **Costos y margen**.
- En Existencias: buscador «Buscar insumo…» (distingue acentos: «cafe» no encuentra «café») y filtros **Todos**, **Bajo mínimo**, **Suficientes** y, si hay, **⚠ Por verificar** (cifras que se cargaron aproximadas).
- Debajo, botones con las **secciones**, cada una de un color de la marca (Materia prima naranja, Preparaciones verde, Postres ladrillo, Merch amarillo; «Todo» en negro) del inventario de TomoMatcha: **Todo**, **📦 Materia prima**, **🫙 Preparaciones**, **🍰 Postres** y **🧢 Merch**, cada una con cuántos insumos tiene. Solo salen las secciones que tienen algo.
- Debajo de las secciones, la fila **«Tipo»**: **Todos**, **Líquido**, **Insumo**, **Empaque**, **Producción**, **Repostería** y **Venta**, cada una con su color y cuántos hay en la sección elegida. Sirve para ver, por ejemplo, solo los líquidos de Materia prima. Solo salen los tipos que tienen algo.
- La **lista** va separada por sección, cada una con su franja del color de la sección («MATERIA PRIMA · 26»), igual que el Excel. Cada renglón: un punto de color del nivel, el nombre, la **etiqueta de categoría** con el color del Excel (Líquido lila, Insumo naranja, Empaque azul, Producción verde, Repostería rosa, Venta azul grisáceo), «Por verificar» si aplica, y debajo «Crítico / Reabastecer / Suficiente / Sin existencia · mínimo X · proveedor» (la lista ya no muestra el costo); al centro una barra de nivel con una rayita donde está el mínimo; la existencia; y la **duración estimada**, solo en insumos con etiqueta Producción, Repostería o Insumo (en Líquido, Empaque y Venta la columna va vacía). En celular la barra baja a su propio renglón y los días no se muestran.
- Orden dentro de cada sección: **agrupados por tipo**, siempre en este orden: Líquido, Insumo, Empaque, Producción, Repostería y Venta. Cada grupo empieza con una franja con la etiqueta del tipo y cuántos son. Dentro de cada tipo, primero los que están en alerta (los más urgentes arriba) y luego el resto por nombre. El «Conteo físico» usa el mismo orden.
- **Tocar un renglón abre la ficha del insumo** (12.3).
- **Duración estimada** (solo Producción, Repostería e Insumo): si el insumo tiene capturado «¿Cuánto dura una vez hecho?», muestra eso («Dura 3 semanas»). Si no, = cuántos días cubre la existencia actual al ritmo de consumo de los **últimos 14 días** (ventas y lotes preparados, menos lo devuelto). Ejemplo: 1,400 g de matcha con un consumo de 100 g al día = 14 días. Si todavía no hay consumo registrado dice «Sin consumo»; si hay «Consumo semanal estimado» capturado, usa ese dato y la ficha dice «Con base en el consumo semanal estimado». Sin recetas cargadas, las ventas no generan consumo y la columna seguirá en «Sin consumo».
- Etiquetas de nivel: **«Crítico»** (rojo): existencia a la mitad del mínimo o menos, o en negativo; **«Reabastecer»** (naranja): en el mínimo o por debajo; **«Suficiente»** (verde): lo demás.
- **Aviso de compras urgentes**: solo los lunes, que es el día de compras, sale arriba en la pantalla de Inventario una línea «Compras urgentes · N insumos por resurtir: …» con «Ver» (filtra la lista a «Bajo mínimo») y una ×. Los demás días no aparece, y el número verde junto a Inventario en el menú tampoco. El filtro «Bajo mínimo» se puede usar cualquier día para ver qué falta. El día se cuenta con la zona horaria del negocio. Al cerrar el aviso no vuelve a salir en esa pestaña hasta que entre otro insumo a la lista.
- **«Exportar a Excel»** baja `inventario-[fecha].xlsx`, un Excel con la **plantilla del inventario de TomoMatcha**: título INVENTARIO en amarillo, encabezado crema con CATEGORIA, PRODUCTO, CANTIDAD, PROVEEDOR, FECHA DE PREPARACION/ ENTREGA y FECHA DE SALIDA, una franja roja por sección (MATERIA PRIMA, PREPARACIONES, POSTRES, MERCH), la categoría con su color y, en amarillo, el producto y la cantidad de lo que está bajo mínimo. Las fechas salen del lote más reciente de Preparados que se llame igual. Las piezas van como número y los gramos y mililitros con su unidad. A la derecha, bajo «DATOS DEL SISTEMA» (en gris): MÍNIMO, ESTADO, POR VERIFICAR, COMPRAR (1 SEMANA), DURACIÓN ESTIMADA (DÍAS), COSTO POR UNIDAD y VALOR. Los dos primeros renglones quedan fijos al desplazarse y el encabezado trae **flechas de filtro** en cada columna (por ejemplo, ver solo lo de Costco o solo lo «Crítico»). **CATEGORIA** y **PROVEEDOR** tienen **lista desplegable**: la categoría solo acepta las de la lista (Líquido, Insumo, Empaque, Producción, Repostería, Venta); el proveedor sugiere los ya registrados y permite escribir uno nuevo. Las listas siguen 100 renglones abajo para agregar productos. «Comprar» es lo que falta para llegar al nivel objetivo o, si es mayor, para cubrir una semana de consumo más el mínimo.

### 12.3 Ficha del insumo
Se abre al tocar un insumo. De arriba abajo:
- Etiquetas de nivel y de categoría, la sección y «se compra en [proveedor]», «Empaque» si el insumo es empaque y, si la existencia es negativa, «Existencia negativa · realizar conteo».
- Si la cifra se cargó aproximada, un recuadro **«⚠ Cantidad por verificar»** con el dato original (por ejemplo «Dato original del Excel: «tupper lleno». Registrado como 1 tupper») y «Al registrar un conteo se elimina esta marca».
- Cuadros: **Existencia** (con el mínimo) y **Duración estimada** (días y consumo por día; solo en insumos de Producción, Repostería o Insumo). El sistema ya no muestra compra sugerida en ningún lado (ni en el resumen, ni en la ficha, ni al registrar compras). La ficha ya no muestra el costo; sigue guardado y se ve en «Costos y margen» y al registrar compras.
- Acciones rápidas:
  - **«📥 Registrar compra»**: abre «Registrar compra» con este insumo ya elegido y su proveedor (12.5).
  - **«🧮 Conteo»**: aparece «Existencia contada [cantidad] [unidad] · Guardar». **Reemplaza** la existencia por lo contado. Aviso «Conteo registrado».
  - **«🗑️ Merma»**: primero pregunta «¿Fue para llevar o para comer aquí?» con dos botones, «🥤 Para llevar» y «☕ Para comer aquí»; hay que escoger uno o «Guardar» no se activa. Luego «Cantidad de merma [cantidad] · Guardar». **Resta** esa cantidad y en el historial queda como «Merma · Para llevar» o «Merma · Para comer aquí». Se rechaza si dejaría la existencia por debajo de 0 («No hay tanta existencia registrada; si la cifra no cuadra con lo que hay, usa «Contar»»). Aviso «Merma registrada».
- «Se utiliza en N productos» (o «Sin productos asociados») con la nota «Cuánto descuenta cada producto se cambia en Productos.» Desde Inventario ya no se editan recetas.
- **Historial**: los últimos 80 movimientos, el más nuevo arriba. Cada uno con su tipo (🧾 Venta con el número de ticket, ↩️ Devuelto, 📥 Entrada o compra con el proveedor, 🧮 Ajuste o conteo, 🗑️ Merma, 🫙 Preparado), fecha y hora, quién lo hizo, el costo de la compra si lo hubo, cuánto entró o salió y cuánto quedó.
- Administradores: **«Editar insumo»** y **«Eliminar insumo»** (12.8).

### 12.4 Conteo físico (todo de una vez)
«🧮 Conteo físico» abre la lista de **todos** los insumos, separada por sección (franjas del color de cada sección) y en orden alfabético dentro de cada una. Los que están por verificar llevan «Por verificar» y el dato original. Arriba dice «Captura la existencia física de cada insumo. Si coincide con el sistema, selecciona «✓ Coincide».»
- **Peso del envase**: si el insumo tiene capturado «Peso del envase vacío» (en su ficha, al editarlo), su renglón muestra el botón **«⚖️ Peso con envase»** y un campo «envases» (viene en 1). Así se escribe lo que marca la báscula con todo y bolsa, bote o biberón, y el sistema resta el envase por cada uno pesado: aparece «= X netos». Si se toca el botón cambia a «Ya sin envase» y la cifra se guarda tal cual. «✓ Coincide» siempre usa la cifra del sistema, que ya es neta. Lo que se guarda es la cifra neta.
- Cada insumo muestra «En sistema: X» y un campo «Conteo» con la unidad.
- Si lo contado es igual a lo del sistema, **«✓ Coincide»** lo llena de un toque.
- Al escribir sale la diferencia: «Coincide» (borde verde), «+N» o «−N» (borde naranja).
- Lo que dejes **vacío no se toca**.
- **«Solo bajo mínimo o por verificar»** deja solo esos insumos.
- Contar un insumo marcado «Por verificar» le quita la marca, aunque la cifra sea la misma.
- Abajo: «N de M contados · K con diferencia». **«Guardar conteo»** guarda todo junto. Aviso «Conteo guardado» con «N insumos ajustados» o «Sin diferencias».
- Cada diferencia queda en el historial como «Ajuste · Conteo físico».

### 12.5 Registrar una compra
«📥 Registrar compra» (o el mismo botón en la ficha de un insumo) va en tres pasos numerados:
1. **Producto**: buscador «Buscar producto…» y botones con todos los insumos; los que están bajo mínimo salen primero con borde naranja. Un toque lo marca (✓, fondo oscuro) y otro lo desmarca. Arriba dice cuántos van seleccionados.
2. **Proveedor**: se llena solo con el **proveedor habitual del primer producto marcado** («Proveedor habitual de [producto]»). Se cambia con los botones de proveedores o escribiendo en «Otro proveedor (opcional)».
3. **Detalles**: una tabla con los productos marcados: **Producto** (debajo, la existencia actual y «bajo mínimo» si aplica), **Cantidad recibida** (con su unidad), **Importe** (lo pagado, opcional), **Costo unit.** (se calcula solo, por kilo, litro o pieza) y una × para quitarlo. Los renglones con cantidad se marcan en verde. **Los renglones sin cantidad no se registran.**
- Abajo, la franja de totales: **Productos recibidos** e **Importe total**, con «Cancelar» y **«Registrar compra»**. Aviso «Compra registrada».
- **Costo**: con importe, el costo por unidad del insumo se recalcula como **promedio ponderado**: lo que ya había vale lo que costó y lo que llega vale lo que se pagó. Sin importe, la existencia sube pero el costo no cambia.
- Una compra **suma**; un conteo **reemplaza**.

### 12.6 Costos y margen [Solo administradores]
Pestaña «Costos y margen»:
- Tres cifras: **Margen promedio** (de los productos con receta y todos sus costos), **Sin receta** (productos activos que no descuentan inventario ni tienen costo) e **Insumos sin costo**.
- Si falta el costo de algún insumo sale «Falta el costo de:» con botones que abren su ficha.
- Tabla de productos activos: **Producto**, **Precio**, **Cuesta** (suma de su receta por el costo de cada insumo), **Deja** (precio menos costo) y **Margen** (%, con barra; en naranja si es menor a 50%). Ordenada del margen más bajo al más alto; los productos sin receta van al final. Debajo del nombre avisa «Sin receta» o «Falta costo de …».
- Cómo se calcula: la leche elegida se cuenta con la **leche de la casa** (la primera leche disponible con insumo ligado), incluye el **empaque** (como un pedido para llevar; si hay empaque «Solo frío» y «Solo caliente», cuenta la versión más cara) y **no incluye extras**, que se cobran aparte. No descuenta descuentos ni propinas.
- El costo de un insumo se captura solo al registrar compras con lo pagado, o a mano en «Editar insumo».

### 12.7 Cuánto lleva cada producto
Se quitó de Inventario («Editar consumo») para que cada sección tenga un solo trabajo. Las recetas, el empaque y las opciones de cada producto se configuran **solo en Productos** (sección 14).

### 12.8 Crear, editar o eliminar un insumo [Solo administradores]
La ventana «Nuevo insumo» va en preguntas:
- **«Nombre»** (obligatorio, máx. 120).
- **«Sección»**: 📦 Materia prima, 🫙 Preparaciones, 🍰 Postres o 🧢 Merch.
- **«Categoría»**: Líquido, Insumo, Empaque, Producción, Repostería o Venta (las etiquetas de color del Excel).
- **«Proveedor habitual»**: el proveedor de siempre (opcional, sugiere los ya usados).
- **«Unidad de medida»**: tres botones grandes, ⚖️ Gramos, 🥛 Mililitros o 📦 Piezas.
- **«Existencia inicial»** (solo al crear; debe venir de un conteo).
- **«¿Cuánto dura una vez hecho?»** (solo en categoría Producción o Repostería): atajos **1 semana, 2 semanas, 3 semanas, 1 mes** o los días a mano. Es la vida útil de la preparación (jarabe de limón 1 mes, jarabe de vainilla 3 semanas, merengue suizo y pre merengue 2 semanas, mermelada de fresa 3 semanas). Si se captura, la columna **Duración estimada** de ese insumo dice «Dura 1 mes» en lugar del cálculo por consumo, la ficha lo muestra igual («Lo que dura en buen estado una vez hecho») y en Preparados, al elegir ese insumo en «¿A qué insumo se suma?», la **caducidad del lote se llena sola** (se puede cambiar). Vacío = se usa el cálculo de siempre.
- **«¿Cuánto trae cada pieza?»** (solo si la unidad es Pieza): el contenido de cada pieza con **ml** o **g**, por ejemplo una leche de 946 ml. Existencia, compras, conteo y merma se siguen capturando en **piezas**; la receta del producto se escribe en **ml o g** (Productos muestra el insumo con «(ml)») y al vender se convierte: un latte de 150 ml con leche de 946 ml resta 0.159 piezas. En la ficha sale la etiqueta «Cada pieza trae 946 ml». Vacío = no aplica. Ojo: si una receta ya estaba en piezas (por ejemplo «0.366» de agua mineral), al poner el contenido hay que cambiarla a ml (130 ml).
- **«Mínimo para alerta de reabastecimiento»**.
- **«Es empaque»** y, dentro, **«Solo para llevar»** (tapas, porta vasos): ya no deciden el descuento. Solo sirven para que, al agregar ese insumo a la receta de un producto, el renglón arranque marcado para llevar y aquí en plástico (o solo para llevar). Lo que vale es lo que diga la receta en Productos.
- **«Opciones avanzadas»** (cerrado): **Costo por kilo / litro / pieza** (se actualiza con cada compra), **«Nivel objetivo»** (escala de la barra de nivel) y **«Consumo semanal estimado»** (se usa mientras no haya historial de ventas).
- Avisos: «Insumo agregado» / «Insumo actualizado».
- Al **editar** no aparece «Existencia inicial»: la existencia cambia solo con compras, merma y conteos.
- Cambiar la **unidad** de un insumo ya en uso no convierte la existencia, el costo ni las recetas.
- No puede haber dos insumos con el mismo nombre (sin importar mayúsculas).
- **Eliminar** («Eliminar insumo» → «Sí, eliminar»): se rechaza si alguna receta lo usa («Este insumo se usa en N receta(s). Quítalo de ahí antes de eliminarlo.»). Si no, se borra **con todo su historial y no se puede deshacer**. Si una leche estaba ligada a ese insumo, pasa a «No descuenta inventario».

### 12.9 Cosas que hay que saber
- **Cada venta descuenta exactamente lo que dice la receta, aunque la existencia quede en negativo.** Una existencia negativa significa que se vendió más de lo capturado (casi siempre porque no se contó o no se registró una compra). Se arregla contando.
- **Una venta nunca se bloquea por falta de insumos.**
- **Lote preparado**: al registrar un lote en Productos preparados con sus insumos, esos insumos salen del inventario (motivo «preparado»). Si el lote se ligó a un insumo, la cantidad del lote entra a ese insumo (motivo «entrada»).
- Cancelar, borrar un ticket o quitar un renglón devuelven exactamente lo que ese ticket descontó y aún no se le había devuelto: nada se devuelve dos veces.
- La existencia guarda hasta 3 decimales; la pantalla muestra 2.
- Apagar Inventario en Ajustes hace que las ventas no descuenten y que las cancelaciones no devuelvan nada de esas ventas.
- Los movimientos no se pueden editar ni borrar; para corregir, se cuenta.
- El inventario se puede importar desde Excel con vista previa (12.11); no hay sincronización automática con un Excel o Google Sheets, ni órdenes de compra que se envíen a proveedores, ni catálogo de proveedores con datos de contacto (el proveedor es un texto).
- Cantidades que en el Excel venían en texto («1 bote y medio», «tupper lleno», «por terminarse», «Completos») se cargaron en piezas (botes, tuppers) con un número aproximado y la marca «Por verificar». Algunos insumos se cuentan en su presentación y lo dice el nombre: «Hielo (bolsas)», «Agua potable (garrafones)», «Servilletas (paquetes)». Oatly y Kirkland están en mililitros porque las recetas descuentan mililitros.
- **Empaque**: lo que se descuenta para aquí, aquí en plástico o para llevar lo dice cada renglón de la receta en Productos.
- **Leche**: el descuento sale de la leche que el cliente elige en la caja. Si esa leche no tiene insumo ligado, no descuenta nada.
- Postres y merch están como insumos por pieza. Para que se descuenten al venderse, el producto del menú necesita una receta de 1 pieza de ese insumo.

### 12.11 Importar desde Excel [Solo administradores]
Sirve para editar el inventario en Excel y pasar los cambios al sistema. El sistema sigue siendo el que manda (cada venta descuenta sola y el Excel no lo sabe), por eso no se sincroniza en automático: se sube el archivo, se revisa y se aplica.
1. Descarga el inventario con **«Exportar a Excel»**, edítalo en Excel y guárdalo como **.xlsx**. También sirve la plantilla original de Valeria si conserva las columnas PRODUCTO y CANTIDAD.
2. En Inventario pulsa **«📤 Importar desde Excel»** y elige el archivo.
3. Se abre **«Importar desde Excel»** con cuatro cifras (Productos leídos, Sin cambios, Con cambios, Nuevos) y la lista de cambios, cada uno con su casilla: «Cantidad: 1 pza → 3 pza», «Proveedor: Mr Ice → Sam's», «Mínimo…», «Categoría…», «Sección…». Los productos que no existen salen con la etiqueta **Nuevo** («Alta en gramos con 300 g · sección · categoría · proveedor»).
4. Desmarca lo que no quieras y pulsa **«Aplicar cambios»**. Aviso «Inventario actualizado desde Excel» con cuántas cantidades se ajustaron, cuántos insumos se actualizaron y cuántos se dieron de alta.
Qué se lee:
- **CANTIDAD** se toma como **conteo físico**: reemplaza la existencia del sistema, queda en el historial como «Ajuste · Conteo físico» y quita la marca «Por verificar». Se entienden números con unidad («1400 g», «2.5 kg», «4 litros», «1kg + 200g»). En piezas basta el número. **En gramos o mililitros la unidad es obligatoria** (un «5» solo podría ser 5 ml o 5 botellas). Lo que trae palabras («bote lleno», «1kg cerrado + 400g») no se adivina.
- **MÍNIMO**, **PROVEEDOR** y **CATEGORIA** se comparan solo si la columna existe. La **sección** sale de la franja (MATERIA PRIMA, PREPARACIONES, POSTRES, MERCH) bajo la que está el renglón; un producto nuevo escrito al final queda en la última sección.
- Los productos se emparejan por nombre (sin importar mayúsculas ni acentos). Cambiar el nombre en el Excel crea uno nuevo en vez de renombrar.
- Lo que ya no está en el archivo **no se elimina**. Las columnas del sistema (estado, comprar, duración, costo, valor) y las fechas se ignoran.
- **Avisos** (recuadro naranja): renglón y producto con el motivo: «No se entendió la cantidad; se conserva la del sistema», «Falta la unidad (g o kg)…», «Categoría no reconocida…», «Producto repetido en el archivo; se tomó el primero».
- Errores al subir: «No se pudo leer el archivo» con «No se encontró el encabezado con las columnas PRODUCTO y CANTIDAD» o «El archivo no es un Excel (.xlsx) válido». Un .csv o .xls no sirve: hay que guardarlo como .xlsx.
- Si entre que se descargó y se subió hubo ventas, la cantidad del Excel igual reemplaza la del sistema; por eso conviene escribir lo que se contó en ese momento y revisar la vista previa.

### 12.10 Lista de compras en PDF
El botón **«🛒 Lista de compras (PDF)»** (junto a «Exportar a Excel», lo ven administrador y empleado) descarga `lista-de-compras-[fecha].pdf`, una hoja carta para llevar a comprar: título «Lista de compras», la fecha y cuántos insumos faltan; luego un bloque por **proveedor** (Costco, MM, Multi E… y al final «Sin proveedor») y en cada renglón una casilla para palomear, el insumo, **Hay** (existencia), **Mínimo** y una línea **Compré** para anotar a mano. Incluye solo los insumos activos con mínimo capturado que están en su mínimo o por debajo. Si no hay ninguno, avisa «No hay nada que comprar» y no descarga nada. No sugiere cantidades: la compra sugerida se quitó a pedido del negocio. Para registrar lo que llegó, «📥 Registrar compra».

---

## 13. PRODUCTOS PREPARADOS — lotes hechos en casa y caducidades [Solo administradores]

Para mermeladas, jarabes, roles, pasteles y todo lo que se elabora en casa. La pantalla se llama **«Preparados»** (en el menú, «Productos preparados»). Cada lote tiene fecha en que se hizo y fecha en que caduca; el sistema cuenta los días. Al registrar un lote se pueden anotar los **insumos que se usaron** y esos salen del inventario, y elegir **a qué insumo se suma** lo que salió para que entre al inventario. No se vende desde el punto de venta. Lo ve solo el administrador; el empleado ve el candado.

### 13.1 Registrar un lote
**«+ Nuevo lote»** abre tres preguntas:
1. **«¿Qué preparaste?»** (nombre, máx. 120).
   - **«Por piezas»** (interruptor, arriba de «¿A qué insumo se suma?»): decide cómo lo van a descontar los productos. **Prendido**: cuentas las piezas que salieron (por ejemplo 20 galletas) y la lista solo muestra insumos en piezas; en Productos, la galleta lleva 1 pieza en su receta y cada venta resta 1. **Apagado** (por omisión): se suma el peso o volumen (por ejemplo 1000 g de masa) y la lista muestra insumos en g o ml; en Productos, la receta de la galleta lleva los gramos de masa que usa (por ejemplo 50 g). Cambiar el interruptor suelta el insumo elegido si ya no está en la lista. Las dos formas funcionan; cada negocio elige la que le acomode por producto.
   - **«¿A qué insumo se suma?»** (solo al dar de alta y si Inventario está encendido): lista de insumos de **Producción** y **Repostería** (mermeladas, jarabes, merengue, galletas) más «No se suma a ningún insumo», que es la opción por omisión. Al elegir uno, lo que salió del lote **se suma a ese insumo** en Inventario (movimiento «entrada», nota «Lote preparado: [nombre]») y el lote toma la unidad del insumo; los botones de las otras unidades se apagan. Si el nombre estaba vacío, se llena con el del insumo. Si escribes el nombre de un lote que ya ligaste antes, se propone el mismo insumo. Un lote no puede usar como ingrediente el mismo insumo que produce.
   - Así funciona la cadena: el lote suma al insumo (por ejemplo, 500 ml a Mermelada de fresa) y cada venta de un producto que tenga ese insumo en su **receta** lo descuenta. Si el producto no lo tiene en la receta, la venta no lo descuenta: hay que agregarlo en Productos > Editar producto. Las ventas descuentan del insumo en total, no de un lote específico; la caducidad se sigue viendo por lote aquí.
2. **«¿Cuánto salió?»**: la cantidad y la unidad con botones **Piezas / Gramos / Mililitros** (por omisión, 1 pieza).
3. **«¿Cuánto dura?»**: atajos **1, 3, 5, 7 o 15 días** (por omisión 5) o **«📅 Otra fecha»** para elegirla en el calendario. Abajo se ve en vivo «Caduca el [día y fecha] · Faltan N días».
- **«Más opciones»** (cerrado; si ya hay insumos propuestos dice cuántos):
  - **«¿Cuándo se hizo?»**: por omisión hoy; no puede ser en el futuro. Si lo cambias, la caducidad se mueve igual para conservar la duración elegida.
  - **Insumos que usaste** (solo al dar de alta y si Inventario está encendido): «+ Agregar insumo», el insumo y la cantidad; la × quita la fila. Si escribes el nombre de algo que ya hiciste antes, al salir del campo se proponen los insumos de la última vez. Filas vacías o en 0 se ignoran.
  - **Notas** (dónde está guardado, de qué tanda; máx. 400).
- **«Registrar lote»**. Aviso «Lote registrado · Faltan N días». Los insumos se descuentan en ese momento (motivo «preparado»); no se bloquea si no alcanza la existencia.
- Editar un lote **no vuelve a descontar** ni devuelve insumos, no cambia lo que se sumó al insumo ligado y no permite cambiar el insumo ligado. Desechar tampoco regresa ni quita nada del inventario. Si se capturó mal, corrige con «Contar» en Inventario.

### 13.2 La pantalla
- Arriba, si hay lotes que caducan hoy, mañana o ya caducaron y nadie los ha revisado, una franja roja **«⚠ Revisa este lote / estos N lotes»** con «✓ Ya lo revisé» y «Desechar» en cada uno. **No desaparece sola.**
- Una línea de resumen: «N lotes en cocina · M por vencer» (o «todo en buen estado») y filtros **Todos**, **Por vencer** y **En buen estado**.
- Los lotes son **tarjetas** ordenadas por lo que vence primero. Cada una trae:
  - Un cuadro grande con los **días que faltan** («5 días», «1 día», «Hoy») o una ✕ con «caducó».
  - El nombre y la cuenta regresiva en palabras: **«Faltan N días»**, «Caduca mañana», «Caduca hoy» o «Caducó hace N días».
  - Cantidad y «caduca el [día y fecha]».
  - Una barra que se va vaciando entre «Hecho [fecha]» y «Caduca [fecha]».
  - Si aplica, «Usó …» con los insumos, «Se sumó a [insumo] en Inventario» y las notas.
- Colores (semáforo): verde con 4 días o más; naranja con 2 o 3; rojo con 0 o 1 (hoy o mañana); rojo lleno si ya caducó.

### 13.3 Botones de cada lote
- **«✓ Ya lo revisé»** (solo si caduca hoy, mañana o ya caducó y no está revisado): marca el aviso como atendido. Aviso «Listo, revisado». La tarjeta muestra «Revisado ✓». Es por lote y permanente: si pasa de mañana a caducado no vuelve a avisar.
- **«Editar»**: abre las mismas preguntas. **Cualquier edición reinicia el «Ya lo revisé»**, y si el lote sigue en rojo el aviso regresa.
- **«Desechar»** → «Sí, desechar»: retira el lote (aviso «Lote desechado»). **No se puede deshacer** y no hay pantalla de lotes desechados.

### 13.4 Dónde más se ve
El número verde junto a «Productos preparados» (lotes de hoy, mañana o caducados sin revisar). No hay correo ni notificaciones fuera de la aplicación.

### 13.5 Límites
Sin buscador ni paginación (se muestran los 200 lotes con caducidad más próxima); los umbrales de 0, 1 y 3 días son fijos y no se configuran.

---

## 14. PRODUCTOS — la carta, recetas y opciones [Todos, con limitaciones para empleados]

El menú vive aquí y se edita sin depender de nadie.

### 14.1 Quién puede qué
| Acción | Empleado | Administrador |
| --- | --- | --- |
| Ver la carta y las recetas | Sí | Sí |
| Interruptor ON/OFF de cada producto (pausar / reactivar) | Sí | Sí |
| Crear producto, editar, cambiar precio, recetas, personalización, fotos, borrar | No | Sí |
| Categorías, Leches y Extras | No (no aparecen) | Sí |

El empleado ve el texto «Consulta la carta y quita del menú lo que se haya acabado. Precios, recetas y altas las lleva administración.»

### 14.2 La pantalla
- Cabecera «Menú · sin tocar código» / «Productos» y, para el administrador, «+ Nuevo producto». Un producto nuevo queda al final de su categoría.
- Tarjetas: «En el menú» (activos), «Pausados», «Categorías» y «Precio promedio» (de los activos).
- Chips de categorías (con «oculta» las apagadas). Sin chips de conteo.
- Para el administrador, con Inventario encendido, un recuadro lista los productos del menú que **no tienen receta** y por eso no descuentan inventario.
- Cada producto: foto o emoji, nombre, insignias («Popular», «Fuera del menú» si está pausado, «Sin receta» si no tiene receta y Inventario está encendido), descripción, precio (el administrador lo edita tocándolo) y el **interruptor** de disponibilidad. «Receta y opciones ▾» despliega la receta y, para el administrador, «Personalización», fotos, «Editar producto» y «Eliminar producto».

### 14.3 Pausar o reactivar un producto [Todos]
El interruptor ON/OFF de la tarjeta saca el producto de la caja **al instante**, sin borrarlo. Es lo que se hace cuando se acaba un insumo. Un producto pausado no aparece en el Punto de venta; si alguien lo tenía ya en un ticket a medio armar, al cobrar sale «El producto "X" ya no está en el menú». No se pausa solo cuando se acaba el insumo.

### 14.4 Cambiar un precio [Solo administradores]
Toca el precio en la tarjeta, escribe el nuevo y pulsa Enter (o toca fuera para guardar; **Esc cancela**). Aviso «Precio actualizado». Si el campo queda vacío o igual, no hace nada y no avisa. Rango: 0 a 100 000. Los tickets ya cobrados **no cambian**.

### 14.5 Crear o editar un producto [Solo administradores]
Formulario «Nuevo producto» / «Editar producto»:
1. **Nombre** (obligatorio, máx. 120; no puede repetirse: «Ya existe un producto con ese nombre.»).
2. **Emoji** (se usa si no hay foto).
3. **Foto del producto** (opcional; JPG, PNG o WebP, hasta 25 MB). Solo funciona si el servicio de imágenes está configurado; si no, el formulario lo dice y se usa el emoji. La foto se sube **después** de guardar el producto; si la subida falla, el producto queda guardado sin foto.
4. **Categoría**.
5. **Precio** en la moneda del negocio.
6. **Descripción** (aparece en el punto de venta; máx. 300).
7. Interruptores **«Activo en el menú»** y **«Marcar como popular»** (en la caja se ve como una estrella ★; es solo visual, no cambia el orden).
8. **«Personalización permitida»**: **Leche**, **Dulzor**, **Temperatura**, **Extras**. Solo aparece en la caja lo que el producto permita. Con Leche o Temperatura prendidas aparecen **«Leche que sale elegida»** y **«Temperatura que sale elegida»**: con qué abre el producto en la caja. Quien cobra lo puede cambiar.
9. **Receta · lo que descuenta cada venta**: filas de insumo + cantidad. La primera opción de la lista es **«Leche elegida por el cliente»** (descuenta la leche que se pida en la caja; enciende «Leche» y no se puede apagar mientras esté en la receta). Botón «+ Agregar renglón».
   - Si el producto permite **Temperatura**, cada renglón (menos la leche) trae un selector **«Siempre» / «Solo frío» / «Solo caliente»**. Sirve para el empaque: el vaso Jaguar, su tapa y el popote van en «Solo frío»; el vaso y la tapa calientes en «Solo caliente». Al cobrar se descuenta sólo lo que corresponde a lo que se pidió, y al quitar o cambiar un renglón del ticket se devuelve lo mismo. En la ficha del producto, esos renglones muestran la etiqueta «Solo frío» o «Solo caliente».
   - Si el producto **no** permite Temperatura, el selector no aparece y todos los renglones se usan siempre.
   - Debajo de cada renglón va **«Se descuenta en: 🍽️ Aquí · 🥤 Aquí en plástico · 🛍️ Para llevar»**. Toca un botón para apagarlo (se ve tachado) o prenderlo; al menos uno queda prendido. Ejemplo: en un latte, el vaso, la tapa y el popote se apagan en «Aquí» porque para comer aquí se sirve en loza; la tapa también se apaga en «Aquí en plástico». Al cobrar se descuenta según cómo se pidió. En la ficha del producto esos renglones muestran una etiqueta como «Solo aquí en plástico y para llevar». Un insumo marcado como empaque arranca ya con aquí apagado.
   - Si la cantidad parece un error (más de 3 piezas, o más de 1000 ml o g por producto) sale un aviso rojo debajo del renglón. Solo avisa: se puede guardar.
10. **«Crear producto»** / **«Guardar cambios»**. Avisos «Producto creado» / «Producto actualizado».

Reglas de la receta: máximo 30 renglones; no repetir insumo («La receta repite un insumo. Súmalo en un solo renglón.»); cantidades entre 0.001 y 100 000. Un producto **sin receta se vende, pero no descuenta nada**; la etiqueta «Sin receta» lo avisa (con Inventario encendido).

Si aún no hay categorías, «+ Nuevo producto» abre primero «Nueva categoría»: «Primero una categoría — Cada producto va en una categoría. Crea la primera y seguimos.»

### 14.6 Borrar un producto [Solo administradores]
- «Eliminar producto» → «Sí, eliminar». **Siempre se puede borrar**, haya tenido ventas o no, y **no se puede deshacer**.
- Los tickets viejos no se pierden: cada renglón guardó su propia copia (nombre, precio, foto). Reportes lo sigue contando y lo marca **«(fuera del menú)»**. Lo que se pierde es la receta. El inventario ya descontado no se restituye.
- Antes de confirmar pregunta «Se vendió N veces. Los tickets y reportes lo conservan.» o «Se quita del menú y de las recetas.»; ese número solo cuenta los últimos ~9 días, así que puede decir que no hay ventas aunque haya ventas más viejas. Después del borrado el aviso «Producto eliminado» sí usa el conteo completo.
- Para **sacar un producto del menú sin perderlo**: pausarlo (14.3).

### 14.7 Categorías [Solo administradores]
Las categorías las crea el negocio (no vienen fijas): se crean, renombran, reordenan, ocultan y borran desde la tarjeta «Categorías».
- **«+ Nueva categoría»**: nombre (máx. 60) y emoji, con el interruptor «Ofrecer en el punto de venta». No puede repetirse el nombre.
- **▲ / ▼**: cambian el orden en que aparecen como filtro en la caja (primero lo que más se vende).
- **Renombrar** es seguro: el identificador interno se fija al crearla y ya no cambia, así que las ventas y productos siguen donde estaban.
- **Ocultar no es borrar**: una categoría apagada deja de ofrecerse en el filtro de la caja y en el formulario de producto, pero **sus productos se siguen vendiendo** (siguen apareciendo en «Todos»). Para sacar productos del menú hay que pausarlos uno por uno.
- **Borrar** una categoría vacía: «Eliminar» → «Sí». Una categoría con productos: «Eliminar…» abre «Eliminar categoría», que pregunta «Pasar los productos a» otra categoría («Mudar y eliminar»); ningún producto se queda sin categoría. No se puede si es la única categoría.

### 14.8 Leches y extras [Solo administradores]
Tarjeta «Leches y extras de toda la carta» (opciones globales: valen para todo el menú).
- **Leches**: cada una tiene nombre, «Cargo extra» (0 si no cuesta más; 0–10 000), y «Insumo que descuenta» (déjalo vacío si se prepara en agua: «No descuenta inventario»). Interruptor para ofrecerla, «Editar» y «Eliminar». Una leche apagada («Apagada») ya no sale en la caja.
- **Extras**: nombre, precio (0–10 000) y los insumos que descuentan («Insumos que descuenta» con cantidad; máximo 10 renglones). Interruptor, «Editar» y «Eliminar».
- **«Cambio a No Name Matcha»**: no tiene insumos en la lista a propósito. Al marcarlo, la bebida descuenta No Name en lugar de Hikari, en los mismos gramos de su receta. Un «Hikari Matcha 1g» pedido aparte sigue descontando Hikari. Este cambio de insumo no se configura en pantalla; no le agregues insumos.
- Al borrar una leche o un extra no se afectan los tickets ya cobrados.

### 14.9 Qué no se puede en Productos
Reordenar productos (solo categorías se reordenan), duplicar un producto, cambiar precios en bloque, importar o exportar, programar disponibilidad por horario, más de una foto por producto, una cantidad de leche distinta por tipo de leche, ni deshacer un borrado. Los guardados de producto/extra no son una sola operación: si algo falla a medias, revisa la receta del producto.

---

## 14.5 CLIENTES FRECUENTES [Todos]

Menú: Administración > **«Clientes frecuentes»** (para el empleado aparece en el menú aunque no vea el resto de Administración). Sirve para saber qué pide normalmente alguien que viene seguido y ver el top de clientes.
- **De dónde sale**: del nombre que se escribe al cobrar en «¿A nombre de?». No hay que dar de alta a nadie. Junta los tickets de los **últimos 180 días** que tengan nombre y que no estén cancelados, agrupados por nombre **sin distinguir mayúsculas ni acentos** («sofía», «Sofia» y «SOFÍA» son la misma persona). Por eso hay que escribir **nombre y apellido**: «Sofía» sola junta a todas las Sofías.
- **Qué muestra cada tarjeta**: el nombre (como se escribió la última vez), «Última vez» con la fecha, número de **visitas** y cuánto ha gastado; **«Lo que más pide»** (hasta tres productos, el primero resaltado, con cuántas veces) y **«Última vez:»** con lo que pidió en su visita más reciente.
- **Orden**: de más visitas a menos; empate, la visita más reciente primero. Los tres primeros llevan 🥇🥈🥉 (si no se está buscando).
- Arriba: buscador «Buscar por nombre» (sin acentos ni mayúsculas) y «Actualizar». Debajo del buscador: cuántos nombres hay y cuántos tienen dos visitas o más. Se muestran hasta 100 tarjetas; para encontrar a alguien más, búscalo.
- No es el programa de lealtad: no da sellos ni tarjeta. No se puede editar ni borrar a un cliente aquí; si un nombre se escribió mal en un ticket, ese ticket queda como otra persona.

## 15. CLIENTES Y LEALTAD

Lo que aplica lo dice el CONTEXTO EN VIVO.

**Si dice «OCULTO»:** no hay menú «Tarjeta de sellos» (la dirección /clientes lleva al Punto de venta), la caja no muestra «Cliente», no se suman sellos, y las tarjetas muestran «Esta página no existe». El QR de reseñas de Google sale en Ajustes, debajo del enlace de reseñas. Si preguntan por sellos o tarjetas: hoy no está disponible.

**Si está visible**, es una tarjeta de sellos: **un sello por compra** (sin mínimo y sin importar cuántos productos lleve) y, **al juntar los que pide el premio se gana** (8 de inicio; el administrador puede poner 6, 8 o 10). De inicio el premio es un matcha gratis. Cuántos pide hoy se ve en la tarjeta del cliente. No hay puntos ni niveles.
- **Una sola tarjeta para todas las sucursales:** los sellos se juntan y el premio se usa en cualquiera. Un cliente registrado en una sucursal aparece en la lista de las demás con su nombre y sus sellos: al abrir «Tarjeta de sellos», o en un minuto si la caja está en uso. Sus datos de contacto y sus visitas sí son de cada sucursal. Quien agregó la tarjeta a su celular pero todavía no la escanean en ninguna caja no aparece en ninguna lista. El diseño de la tarjeta, los sellos que pide y el premio también son los mismos para todas. Dar de baja a un cliente apaga su tarjeta en todas.
- **Interruptor:** Ajustes > «Lealtad y clientes». Es de cada sucursal. Apagado, la caja no pide cliente ni suma sellos.
- **Dar la tarjeta a un cliente:** en la caja, en «Cliente», toca **«Agregar tarjeta»**: sale un código QR que el cliente escanea con la cámara de su celular. No da nombre, teléfono ni correo. El mismo código está en Tarjeta de sellos > «Código del mostrador» y es igual para todos, así que se puede imprimir. Según el celular se abre Google Wallet, Apple Wallet o su tarjeta en una página web. Si el cliente pierde la página, vuelve a escanear el código con el mismo celular y regresa a su misma tarjeta.
- **Sumar el sello:** antes de cobrar toca **«📷 Escanear»** y lee la tarjeta del cliente, o elígelo en la lista. Debajo dice cuántos sellos llevará. El sello se suma al cobrar. La primera vez que se lee una tarjeta sale «Tarjeta nueva», con «Nombre (opcional)» y **«Registrar tarjeta»**; el nombre sale en la tarjeta del cliente. Si se deja vacío queda como «Cliente» y 4 caracteres, y un administrador puede ponérselo después en Tarjeta de sellos. La primera vez el navegador pide permiso para la cámara.
- **Canjear el premio** (administradores y empleados): con los sellos completos aparece «🎁 Tiene un premio: …» con el nombre del premio. Deja en el ticket **un solo producto**, toca **«Usar premio: este producto gratis»** y cobra: sale en $0, descuenta inventario, llega a Comandas y se restan los sellos del premio. Lo demás que lleve se cobra en otro ticket. Si el administrador eligió qué productos entran, con otro producto dice «… no entra en el premio» y no sale el botón; si todavía no ha escogido el premio, el sistema no lo revisa y el equipo cuida que sea el que dice la tarjeta. Los extras de la bebida del premio también salen gratis. Ese ticket en $0 no da sello ni lleva propina.
- **Cancelar o borrar un ticket** quita su sello; si era el del premio, regresa los que costó. En ese caso no hay que quitarlo también a mano: se restaría dos veces.
- **Mensajes:** «Ese código no es una tarjeta de cliente de este negocio.»; «No se pudieron revisar sus sellos de las otras sucursales. Cobra normal o intenta el premio en un momento.» (no hay conexión con el registro común; la venta normal sí se puede cobrar); «Esa tarjeta está dada de baja.»; «Al cliente le faltan N sellos para su premio»; «Ese producto no entra en el premio …».
- **«+ Nuevo cliente»** en la caja (todos): nombre y teléfono de 10 dígitos o más, obligatorios. Queda puesto en la venta y aparece «Tarjeta de <nombre>» con su QR y **«💬 Enviar por WhatsApp»**. Si el teléfono ya existe: «Ya hay un cliente registrado con ese teléfono.».
- Al elegir de la lista, escanear una tarjeta ya registrada o registrar a un cliente, **«¿A nombre de?» se llena solo**; se puede corregir.
- **Menú «Tarjeta de sellos»** (solo administradores), pestaña **Clientes**: buscador, sellos, visitas y QR de cada uno, «Sumar 1 sello (cortesía)», «Quitar 1 sello» (para corregir un error; pide confirmar y no baja de 0), «Editar datos» y «Dar de baja» (no se puede reactivar; su historial de ventas se conserva).
- **Pestaña Diseño y premio:** se elige entre tres diseños («Vertido», «En la barra», «La barra verde») y se ve cómo queda. Ahí mismo se ajusta el premio:
  - **«Sellos para ganar»:** 6, 8 o 10. Si sube, a quien ya llevaba sellos se le suman los de diferencia, así le faltan los mismos que antes y quien ya había ganado conserva su premio. Si baja, nadie pierde sellos y algunos ganan de una vez.
  - **«Escoge el premio»:** abre una categoría y marca uno o varios productos, o «Elegir todos». La caja solo deja usar el premio con esos. Hay que escoger al menos uno para poder guardar. En las otras sucursales valen los que se llamen igual; si se le cambia el nombre a un producto hay que volver a marcarlo.
  - **«En la tarjeta dice»:** el texto se llena solo con lo escogido (por ejemplo «Matcha gratis»). Con «Cambiar texto» se escribe otro, hasta 24 letras; no cambia qué productos entran.
  - Quien ya ganó y no ha usado su premio recibe el premio nuevo.
  - **«Guardar cambios»** → «Sí, guardar» cambia también las tarjetas que los clientes ya tienen; quien todavía no compra la recibe en su primera compra. No se pueden cambiar los colores sueltos, el logo ni poner otra cantidad de sellos.
- **En el celular** los sellos de Google Wallet y Apple Wallet se actualizan solos unos segundos después del cobro. En la página web, al volver a abrirla. Si no sale el botón para guardarla en la cartera del celular, todavía no está configurado y se usa la página.
- **Aviso al pasar cerca:** con la tarjeta guardada en el celular, aparece sola en la pantalla bloqueada cuando el cliente está cerca de cualquiera de las sucursales (en iPhone, a unos 100 metros). Depende de los permisos de ubicación del celular; la página web no avisa. No se prende ni se apaga desde el sistema.

---

## 16. CÓMO FUNCIONA POR DENTRO — reglas que explican el comportamiento

1. **El servidor pone los precios.** La caja manda qué se pidió y cuánto; el total se recalcula leyendo el menú de la base de datos. Ningún navegador puede cambiar un total.
2. **Cobrar es una sola operación.** El ticket, el descuento de insumos, los movimientos, la propina y (si está activa la lealtad) el sello ocurren juntos: o queda todo, o no queda nada.
3. **Cada acción devuelve el estado completo.** Por eso la pantalla siempre muestra lo último, aunque otra caja haya vendido hace un segundo. Además se refresca sola cada 15 segundos.
4. **El día operativo es el día calendario en la zona horaria del negocio** (de las 00:00 a las 24:00 de esa zona), no la del dispositivo. **No hay una hora de corte configurable**: una venta a las 00:30 cuenta para el día siguiente y no entra en el corte del día anterior. Cambiar la zona horaria a mitad de operación puede desalinear qué tickets se pueden modificar y qué cortes existen.
5. **La fecha de una venta es el momento en que se cobra.** No se puede fijar otra.
6. **El folio** es un número consecutivo global. No se reinicia cada día ni cada corte. Un ticket cancelado conserva su folio; uno borrado deja un hueco.
7. **La propina** se guarda en su propia columna, nunca disuelta en el total, para que el corte pueda decir qué parte del efectivo es venta y qué parte se reparte. El descuento se aplica al consumo, nunca a la propina, y la propina no puede pasar del consumo.
8. **Tickets cancelados**: se cuentan aparte y nunca suman dinero.
9. **Los tickets guardan su propia copia** del producto al momento de la venta: cambiar o borrar productos no reescribe el pasado.
10. **Cancelar y borrar solo antes del corte** de ese día.
11. **Ventana de datos**: la aplicación carga los últimos ~9 días de ventas (más todas las comandas abiertas) para ser rápida. Nada se pierde: el histórico completo se consulta en Reportes.
12. **Módulos apagados cambian el comportamiento real** (Inventario deja de descontar; Mercado Pago deja de aceptarse), no solo lo que se ve.
13. **Tarjeta y Mercado Pago se registran, no se procesan.** No hay terminal conectada; el corte los separa para conciliarlos contra el estado de cuenta.
14. **Seguridad**: nadie lee la base de datos desde fuera. Iniciar sesión dice quién eres; lo que puedes hacer lo decide la lista del equipo (Ajustes → Equipo).

---

## 17. LO QUE EL SISTEMA NO HACE (verificado)

Si alguien pide algo de esta lista, la respuesta es «no se puede» (y, si el negocio lo necesita, es una función que habría que pedirle a quien desarrolla el sistema).

**Fechas y cortes**
- Registrar ventas, tickets o un corte de caja de una **fecha pasada** («capturar una venta atrasada»). Cada venta se guarda con el momento en que se cobra.
- Hacer el corte de un día anterior, o reabrir el corte de un día anterior (solo se reabre el de hoy).
- Configurar una hora de cierre del día (turnos que cruzan la medianoche cuentan por día calendario).
- Avisar de un día que quedó sin corte.

**Tickets ya cobrados**
- Editar el método de pago, la propina, «Para aquí/Para llevar», el descuento, el cliente o la fecha de un ticket (el contenido sí: agregar, cambiar cantidades o quitar; ver sección 11).
- Agregar a un ticket ya cobrado un producto con extras, dulzor o notas (solo producto, leche y cantidad).
- Deshacer una cancelación o un borrado (de un borrado solo queda la copia de consulta en «Tickets borrados»).
- Modificar tickets de más de ~9 días desde ninguna pantalla, ni de un día con corte hecho.

**En la caja**
- Editar precios al vender, descuento en pesos (el descuento es solo en porcentaje), propina en pesos, cuentas abiertas o por mesa, partir una cuenta en tickets separados, guardar un ticket «para después», cobrar sin internet.
- Imprimir tickets o comandas.
- Bloquear una venta por falta de insumos.

**Dinero y fiscal**
- Cobrar con terminal de tarjeta o con Mercado Pago (solo se registra).
- Facturar, timbrar o generar CFDI.
- Costos, utilidad o márgenes (el sistema no guarda costos).

**Inventario y menú**
- Anotar comentarios en movimientos de inventario, archivar insumos, catálogo de proveedores u órdenes de compra, importar inventario o productos, exportar productos. (El inventario sí se descarga para Excel, el historial está en la ficha de cada insumo y las compras guardan proveedor y costo, sección 12.)
- Pausar un producto automáticamente cuando se acaba un insumo.
- Reordenar productos, duplicarlos, cambio masivo de precios, disponibilidad por horario.
- Vender los productos preparados desde la caja, o descontar las ventas de un lote específico (se descuentan del insumo ligado en total).
- Avisos de stock por correo, mensaje o notificación del teléfono (solo dentro de la aplicación).

**Reportes**
- Exportar a PDF o a Excel nativo (solo CSV de tickets), comparar periodos, filtrar el histórico por producto, categoría o cajero (el filtro por categoría existe solo en el Top productos del panel rápido), o ver los modificadores (leche, dulzor, extras) de un ticket en el histórico.

**Equipo y configuración**
- Invitar o crear usuarios desde la aplicación, editar su nombre o correo, cambiar tu propio rol, desactivarte o quitarte a ti mismo.
- Cambiar el nombre del negocio o la moneda desde la pantalla.
- Mostrar el logo fuera de Ajustes.
- Varias sucursales (la aplicación asume una).
- Modo sin conexión.

**Comunicación y reseñas**
- Enviar mensajes de WhatsApp o correo, notificaciones fuera de la aplicación.
- Traer las reseñas de Google automáticamente (la calificación y el número de reseñas se capturan a mano en Ajustes).
- Puntos o niveles: la lealtad es una tarjeta de 8 sellos, la misma en todas las sucursales (ver sección 15).

---

## 18. SITUACIONES FRECUENTES Y QUÉ HACER

### 18.1 «Se me olvidó registrar / capturar un día» (por ejemplo, el 9 de septiembre)
Esta es la situación más importante porque la respuesta es un «no se puede».

**La respuesta corta:** el sistema **no permite registrar ventas ni hacer el corte de caja de una fecha pasada**. Cada venta se guarda con el día y la hora en que se cobra, y el corte de caja siempre es del día en curso. No existe un botón u opción para «capturar un día atrasado».

**Qué significa en la práctica:**
- Si las ventas de ese día **nunca se cobraron en el sistema**, ese día simplemente no tiene datos: en Reportes → Histórico de ventas no aparecerá (solo se listan periodos con tickets) y no habrá corte de caja para esa fecha en «Cortes anteriores».
- Si las ventas **sí se cobraron pero nunca se hizo el corte** de ese día, las ventas siguen en Reportes con su total; solo falta el corte (la conciliación del efectivo de ese día), y **ese corte ya no se puede hacer**. Los tickets de ese día se pueden seguir cancelando o corrigiendo mientras estén dentro de los últimos ~9 días.

**Qué NO hacer:** no cobrar hoy las ventas de aquel día «para que queden» (quedarían con la fecha de hoy, inflarían las ventas y el corte de hoy y descontarían insumos hoy) y no cambiar la zona horaria para acomodar fechas. Distorsionan reportes, inventario y corte.

**Qué sí se puede hacer:**
1. Llevar ese día **por fuera** del sistema (una nota o una hoja de cálculo) para las cuentas del negocio.
2. Arreglar el **inventario**: las ventas de ese día gastaron insumos que el sistema no descontó. Haz un **«Contar»** de los insumos para dejar la existencia real (sección 12.3).
3. Si al negocio le hace falta poder capturar ventas o cortes de días pasados, hay que **pedirle esa función a quien desarrolla el sistema**: hoy no existe.

### 18.2 «Cobré mal un ticket» (monto, método de pago, propina, modo de servicio)
1. Un **administrador** cancela el ticket: Comandas → «Cancelar ticket» → «Sí, cancelar» (o desde Administración de pedidos).
2. Se vuelve a cobrar correctamente en el Punto de venta (tendrá otro folio y la hora actual).
3. Solo funciona si el **corte del día del ticket no se ha hecho**. Si el corte de hoy ya se hizo: Corte de caja → «Reabrir turno», corregir y cerrar de nuevo. Si el ticket es de un día anterior con corte hecho, el sistema no lo permite.
- Si solo **sobra un producto**: en Administración de pedidos, «Quitar» ese renglón (sin cancelar todo).
- Un empleado que se equivocó debe avisarle a un administrador: no puede cancelar.

### 18.3 «Le cobré con el método equivocado / se me olvidó la propina»
Son datos que no se editan después del cobro. Se corrige cancelando y volviendo a cobrar (18.2).

### 18.4 «Hice el corte de caja por error» o «me faltó cobrar algo»
Un administrador: Corte de caja → «Reabrir turno» → «Sí, reabrir». Se borra el corte de hoy y el punto de venta vuelve a cobrar. Al terminar hay que hacer el corte de nuevo.

### 18.5 «La caja no cuadra»
1. Recuerda que **Efectivo esperado** = ventas en efectivo del día **más propina en efectivo**, **sin** el fondo de caja. Cuenta el cajón sin el fondo con el que abriste.
2. Revisa que la **zona horaria** de Ajustes sea la correcta: si no, el «día» no coincide con el del negocio.
3. Revisa si hay tickets cancelados o mal cobrados del día (Administración de pedidos, día «Hoy»).
4. Tarjeta y Mercado Pago no se cuentan contra el cajón.
5. Anota la explicación en «Notas del corte (opcional)».

### 18.6 «El inventario no cuadra»
1. Haz un **«Contar»** de los insumos para dejar la existencia real. Es la forma de volver a cuadrar.
2. Registra las mermas con el botón − (o descuenta lo que se tiró).
3. Revisa que los productos que se venden tengan **receta** (etiqueta «Sin receta»): sin receta no descuentan.
4. Revisa en Productos que los renglones de **empaque** (vasos, tapas, popotes) tengan apagado «🍽️ Aquí»; si no, se descuentan también en los pedidos para aquí.
5. Si el módulo **Inventario está apagado** en Ajustes, las ventas no descuentan nada.
6. Recuerda que una venta nunca se bloquea por falta de insumos: si la existencia sale **negativa**, se vendió más de lo registrado. Haz un conteo («Conteo físico») y registra las compras con «Registrar compra».
7. Si la leche no descuenta, revisa que cada leche tenga un insumo ligado (Productos → Leches); sin insumo dice «No descuenta inventario».

### 18.7 «Se acabó un ingrediente»
Pausa el producto que lo usa (Productos → interruptor ON/OFF; lo puede hacer un empleado) y vuelve a activarlo al resurtir. Registra la llegada con «Registrar compra» en Inventario.

### 18.8 «Un producto no aparece en la caja»
Está pausado (interruptor OFF en Productos), no está activo en el menú, o su categoría está oculta y se busca por el chip de esa categoría (sigue apareciendo en «Todos»). También se puede haber escrito mal en el buscador.

### 18.9 «Entró una persona nueva al equipo»
1. La persona inicia sesión con su correo (se registra como Empleado en espera).
2. Un administrador entra a **Ajustes → Equipo** y pulsa **«Activar»**. Si hace falta, cambia el rol.
3. La persona recarga la página.

### 18.10 «Alguien se fue del equipo»
Ajustes → Equipo → **«Desactivar»** (deja de entrar; su historial de ventas se conserva). «Quitar» la elimina de la lista sin poder deshacerlo.

### 18.11 «Se cayó el internet» / «me salió “Se perdió la conexión” al cobrar»
No hay modo sin conexión: sin internet no se puede cobrar. **Si el aviso apareció justo al pulsar «Cobrar», la venta pudo haberse registrado igual.** Antes de cobrar de nuevo, revisa en **Comandas** si ya existe el pedido para no cobrarlo dos veces. El sistema no tiene protección contra cobros duplicados.

### 18.12 «Quiero probar el sistema»
Cada venta descuenta insumos de verdad. Para practicar, cobra y luego un administrador borra el ticket de prueba desde Administración de pedidos (sección 11.5) o lo cancela desde Comandas.

### 18.13 «Quiero cambiar el precio / la receta / una foto»
Solo administradores, desde Productos (secciones 14.4 y 14.5).

### 18.14 «Quiero ver las ventas del mes pasado / del año»
Reportes → Histórico de ventas: atajos «Este mes», «Este año», «Todo» o fechas a la medida; agrupar por Mes. Para Excel, «Descargar CSV» (sección 8.3).

### 18.15 «¿Cuánto vendimos hoy?»
Solo administradores: Corte de caja, «Venta total de hoy», o Reportes. El asistente no puede ver esas cifras.

---

## 19. PREGUNTAS RÁPIDAS

**¿Cuál es la diferencia entre «Para aquí» y «Para llevar»?** Cada producto dice en su receta qué se descuenta en cada modo; normalmente para llevar descuenta vaso, tapa y popote y para aquí no. Siempre arranca en «Para llevar».

**¿Puedo poner un descuento distinto de 10 % o 15 %?** No; solo existen «Descuento 10%» y «Cliente frecuente 15%».

**¿Puedo dejar propina en pesos?** No; en porcentaje (10, 15, 20 o el que escribas, máx. 100 %).

**¿Los precios se pueden cambiar en la caja?** No. Se cambian en Productos (administrador).

**¿Se puede pagar mitad efectivo y mitad tarjeta?** No; cada ticket lleva un solo método de pago.

**¿Por qué no aparece Mercado Pago como opción?** La caja solo ofrece Efectivo y Tarjeta por decisión del negocio. Si hace falta de nuevo, pídeselo a quien administra el sistema.

**¿Qué pasa si vendo algo sin inventario?** Se vende igual y la existencia queda en negativo, en rojo, para avisar que hay que contar.

**¿Se pueden imprimir tickets?** No, el sistema no imprime tickets ni comandas.

**¿El cliente puede pedir factura?** No; el sistema no factura.

**¿Cómo cambio mi propio rol?** No puedes; otro administrador debe hacerlo en Ajustes → Equipo.

**¿Puedo entrar desde el celular?** Sí. En celular el empleado ve solo Venta y Comandas en la barra inferior; Inventario y Productos se abren desde una pantalla grande.

**¿Dónde veo cuánto tengo de un insumo?** En Inventario (empleados y administradores).

**¿Cómo registro que llegó mercancía?** Inventario → «📥 Registrar compra»: marca los productos que llegaron, confirma el proveedor, captura la cantidad recibida y el importe de cada uno y pulsa «Registrar compra». También desde la ficha del insumo.

**¿Cómo registro que tiré algo?** Inventario → abre el insumo → «🗑️ Merma», escoge si fue para llevar o para comer aquí y captura la cantidad.

**¿Cómo cuento el inventario?** Inventario → «Contar» en cada insumo.

**¿Se puede deshacer un borrado?** No, ninguno (tickets, productos, insumos, lotes desechados, usuarios quitados).

**¿Qué pasa si borro un producto que ya se vendió?** Sus ventas se conservan y en Reportes aparece «(fuera del menú)»; se pierde su receta.

**¿Puedo borrar un insumo?** Solo si ninguna receta (de producto ni de extra) lo usa; se borra con su historial.

**¿Cómo apago un producto sin borrarlo?** Interruptor ON/OFF en Productos.

**¿Cómo veo quién cobró un ticket?** En Reportes → Histórico → tickets («quién cobró») y en el CSV, columna «Cobró».

**¿Dónde veo las propinas?** Reportes (tarjeta «Propina»/«Propinas») y el registro del Corte de caja (propina total y en efectivo).

**¿Cuántos días de ventas ve la aplicación?** Las pantallas operativas usan aproximadamente los últimos 9 días; el histórico de Reportes llega hasta la primera venta.

**¿Mi cuenta dice “Cuenta en espera”?** Un administrador debe activarte en Ajustes → Equipo.

**¿Por qué veo un candado?** Ese módulo es solo para administradores.

**¿Cada cuánto se actualiza la pantalla?** Cada 15 segundos y después de cada acción.

---

## 20. MENSAJES DE ERROR Y AVISOS — qué significan

| Mensaje | Qué significa y qué hacer |
| --- | --- |
| «El corte de caja de hoy ya está cerrado» | No se puede cobrar: un administrador debe «Reabrir turno» en Corte de caja. |
| «El corte del día de este ticket ya se cerró; cancelarlo / borrarlo / cambiarlo descuadraría la caja» | El día de ese ticket tiene corte. Solo se puede tocar si es de hoy y se reabre el turno. |
| «Es el único producto del ticket; borra el ticket completo» | No se puede quitar el último renglón; cancela o borra el ticket. |
| «El ticket #N ya estaba cancelado» | Ya se canceló antes. |
| «Un ticket cancelado ya no se mueve.» | Los cancelados no cambian de estado. |
| «Mercado Pago está desactivado en Ajustes» | El módulo está apagado; elige otro método o pide que lo enciendan. |
| «El producto "X" ya no está en el menú» | Alguien lo pausó o borró; quítalo del ticket. |
| «La propina no puede pasar del 100% del consumo.» | Corrige el porcentaje de propina. |
| «La propina no puede ser mayor que el consumo» | El servidor topa la propina al consumo (con descuento). |
| «El ticket está vacío.» | Agrega productos. |
| «Demasiados renglones en un solo ticket.» | Máximo 60 renglones por ticket. |
| «Esta acción es solo para administradores.» | Tu perfil es Empleado; pídeselo a un administrador. |
| «Tu cuenta todavía no ha sido autorizada por un administrador.» | Cuenta en espera o desactivada; un administrador debe activarla. |
| «Necesitas iniciar sesión.» | La sesión terminó; recarga la página e inicia sesión. |
| «No se pudo guardar» (título) + un motivo | Falló la acción; el detalle dice por qué. |
| «Se perdió la conexión» | Sin internet o respuesta perdida. Ver 18.11 antes de repetir un cobro. |
| «Este insumo se usa en N receta(s). Quítalo de ahí antes de eliminarlo.» | Quita el insumo de las recetas (Inventario → Consumo, o Productos) y vuelve a intentar. |
| «Ya existe un producto / una categoría / un extra / un tipo de leche con ese nombre.» | Los nombres no se repiten (sin importar mayúsculas). |
| «No hay tanta existencia registrada; si la cifra no cuadra con lo que hay, usa «Contar»» | Se intentó restar con − más de lo que el sistema tiene registrado. Si en el estante sí hay, la cifra está mal: usa «Contar» para dejar la real. |
| «La receta repite un insumo. Súmalo en un solo renglón.» | Un insumo solo puede aparecer una vez en la receta. |
| «La receta de este producto usa «leche elegida». Quita ese renglón antes de apagar la opción de leche.» | Quita primero «Leche elegida por el cliente» de la receta. |
| «Esa categoría tiene N producto(s). Elige a qué categoría pasarlos antes de eliminarla.» | Usa «Eliminar…» y elige la categoría destino. |
| «Ya hay productos en la carta. El catálogo inicial sólo se puede cargar cuando está vacía.» | El catálogo sugerido solo se carga con la carta vacía. |
| «No puedes cambiar tu propio rol…» / «No puedes desactivar tu propia cuenta.» / «No puedes eliminar tu propia cuenta.» | Lo debe hacer otro administrador. |
| «El corte de hoy ya fue registrado» | Ya se hizo el corte de hoy. |
| «La fecha inicial es posterior a la final. Revisa el rango.» | Corrige las fechas del histórico. |
| «Falta configurar la base de datos / el inicio de sesión. Avísale a quien instaló la aplicación.» | Problema de instalación; no lo resuelve el equipo. |
| «Archivo demasiado grande — El límite es 25 MB.» | Reduce la imagen. |
| «La subida fue rechazada» | Problema del servicio de imágenes; avisa a quien instaló el sistema. |
| «Hubo un problema con la base de datos» | Pulsa «Volver a intentar»; si sigue, avisa a quien instaló el sistema. |

---

## 21. GLOSARIO

- **Folio**: número consecutivo de una venta; es como se nombra un pedido en barra.
- **Comanda**: el pedido visto desde la barra: qué preparar y en qué estado va.
- **Ticket**: la venta con todos sus renglones, su total y su método de pago.
- **Renglón**: cada producto dentro de un ticket, con su cantidad y modificadores.
- **Insumo**: materia prima o material: matcha, leche, vasos, bakery.
- **Receta**: cuánto insumo consume un producto; es lo que permite descontar solo.
- **Empaque**: vasos, tapas, popotes y bolsas. En qué modo se descuentan lo decide la receta de cada producto.
- **Merma**: producto o insumo que se pierde o se tira, y se descuenta a mano (botón −).
- **Umbral / mínimo**: cantidad a partir de la cual un insumo entra en alerta.
- **Nivel objetivo**: cuánto cabe de un insumo cuando está bien surtido; sirve para fijar la alerta como porcentaje.
- **Conteo físico**: contar lo que hay y reemplazar la existencia del sistema con esa cifra («Contar»).
- **Lote**: una tanda de producto preparado en casa, con su fecha de caducidad.
- **Categoría**: grupo con el que se filtra el menú en la caja; la define el negocio.
- **Día operativo**: el día del negocio según su zona horaria; es el que usa el corte.
- **Corte de caja**: el cierre del día: cuadra el efectivo contado contra el esperado.
- **Consumo**: lo que se cobra por los productos, ya con descuento y sin contar la propina.
- **Fondo de caja**: el dinero con el que arranca el cajón; solo referencia en el corte.
- **Anulado / Cancelado**: ticket cancelado; en Comandas y Pedidos se dice «Cancelado» y en Reportes «Anulado».
- **Fuera del menú**: producto que se borró del menú pero cuyas ventas se conservan.

---

## 22. CUÁNDO AVISAR A QUIEN INSTALÓ EL SISTEMA

El equipo no puede resolver, y hay que avisar a quien instaló o desarrolla el sistema, cuando:
- Aparece «Falta conectar un servicio» o «Hubo un problema con la base de datos» y «Volver a intentar» no lo arregla.
- «La subida fue rechazada» o no aparece el botón de subir imágenes.
- Nadie puede iniciar sesión.
- Se necesita una función que hoy no existe (capturar días atrasados, imprimir tickets, facturar, reactivar lealtad, ver el historial de inventario, etc.).
- Los reportes muestran un error de actualización pendiente («falta una actualización de la base de datos»).

Todo lo demás (activar personas, cambiar precios, corregir tickets, contar inventario, hacer o reabrir el corte) lo resuelve un administrador desde la propia aplicación.
