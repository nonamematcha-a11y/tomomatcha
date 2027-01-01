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

/** Con qué nombre publica sus sellos esta sucursal; no cambiarlo después de abrir. */
export const BRANCH_ID: string = BRANCH_LABEL.toLowerCase() || "principal";

/** La tarjeta de sellos es una para todas: no lleva el nombre de la sucursal. */
export const CARD_NAME = "TomoMatcha";

/**
 * Las sucursales que comparten la tarjeta. Para abrir otra: agregarla aquí y
 * ponerle las variables LOYALTY_SUPABASE_*.
 *
 * La primera entrega todas las tarjetas, porque el celular recuerda la suya por
 * dominio: con dos dominios, un mismo cliente acabaría con dos. El punto es el
 * de Google Maps (01/01/2027) y hace que la tarjeta aparezca al pasar cerca.
 */
export const BRANCHES = [
  {
    // Estilos, C. 18 301-B
    origin: "https://tomomatcha.vercel.app",
    location: { latitude: 21.0167311, longitude: -89.589781 },
  },
  {
    // Centro, C. 35 498A
    origin: "https://tomo-centro.vercel.app",
    location: { latitude: 20.9824338, longitude: -89.6168359 },
  },
] as const;
