/* ============================================================================
 * Visibilidad temporal de módulos.
 *
 * Interruptor de UI únicamente: no toca la base de datos ni las banderas del
 * negocio. Poner en `true` vuelve a mostrar el módulo tal como estaba.
 * ========================================================================== */

/**
 * Muestra u oculta todo lo relacionado con clientes y lealtad en la interfaz.
 *
 * Se lee de NEXT_PUBLIC_SHOW_LEALTAD ("1" lo muestra) para poder enseñarlo en
 * el ambiente de pruebas sin que aparezca en producción aunque el código se
 * fusione a main: la variable solo está en Preview de Vercel. Sin la
 * variable queda oculto, como antes.
 */
export const SHOW_LEALTAD_UI: boolean =
  process.env.NEXT_PUBLIC_SHOW_LEALTAD === "1";

/**
 * Muestra u oculta la pantalla Inicio (resumen del día). Se ocultó el 07/12 a
 * pedido de Alejandro: la operación arranca y vive en el Punto de venta, y la
 * pestaña sobraba. Apagada, /inicio manda al Punto de venta.
 */
export const SHOW_INICIO_UI: boolean = false;
