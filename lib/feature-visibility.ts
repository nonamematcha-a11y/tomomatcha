/* ============================================================================
 * Visibilidad temporal de módulos.
 *
 * Interruptor de UI únicamente: no toca la base de datos ni las banderas del
 * negocio. Poner en `true` vuelve a mostrar el módulo tal como estaba.
 * ========================================================================== */

/** Muestra u oculta todo lo relacionado con clientes y lealtad en la interfaz. */
export const SHOW_LEALTAD_UI: boolean = false;

/**
 * Muestra u oculta la pantalla Inicio (resumen del día). Se ocultó el 07/12 a
 * pedido de Alejandro: la operación arranca y vive en el Punto de venta, y la
 * pestaña sobraba. Apagada, /inicio manda al Punto de venta.
 */
export const SHOW_INICIO_UI: boolean = false;
