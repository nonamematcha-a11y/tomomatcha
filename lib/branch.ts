/* ============================================================================
 * Nombre de la sucursal en las pantallas que salen antes de iniciar sesión.
 *
 * El mismo código se publica para varias sucursales, cada una con su propia
 * base. Ya adentro, el nombre sale de Ajustes; pero la pantalla de acceso, la
 * pestaña del navegador y los avisos aparecen antes de leer la base, y si las
 * dos sucursales se ven iguales alguien acaba cobrando en la caja equivocada.
 *
 * Se lee de NEXT_PUBLIC_BRANCH_LABEL («Centro»). Sin la variable no se pinta
 * nada y la aplicación queda exactamente como estaba.
 * ========================================================================== */

export const BRANCH_LABEL: string = (process.env.NEXT_PUBLIC_BRANCH_LABEL ?? "").trim();

/** Nombre completo para títulos y textos: «TomoMatcha Centro» o «TomoMatcha». */
export const BRAND_NAME: string = BRANCH_LABEL ? `TomoMatcha ${BRANCH_LABEL}` : "TomoMatcha";

/**
 * Menú lateral en amarillo Tiger, sólo en Centro (pedido de TomoMatcha,
 * 30/12/2026): así se distingue de un vistazo en qué sucursal se está
 * cobrando. Depende de la variable y no del nombre guardado en Ajustes, para
 * que renombrar la sucursal no cambie el color.
 */
export const YELLOW_MENU: boolean = BRANCH_LABEL.toLowerCase() === "centro";
