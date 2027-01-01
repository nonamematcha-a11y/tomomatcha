/* ============================================================================
 * Forma del código de una tarjeta de lealtad.
 *
 * Aparte y sin `server-only` porque lo revisan los dos lados: la caja al
 * escanear y el servidor al recibirlo. Es el mismo formato que genera la base
 * (`customers.card_token`), así que una tarjeta hecha aquí entra igual.
 * ========================================================================== */

export const CARD_TOKEN_RE = /^[a-f0-9]{24}$/;

/** Nombre provisional de quien agregó su tarjeta sin decir cómo se llama. */
export const unnamed = (token: string): string => `Cliente ${token.slice(-4).toUpperCase()}`;

/** El nombre para su tarjeta: el provisional no se le muestra. */
export const realName = (name: string | null | undefined): string | null =>
  name && !/^Cliente [0-9A-F]{4}$/.test(name) ? name : null;
