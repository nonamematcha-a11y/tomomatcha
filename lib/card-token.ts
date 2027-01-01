/* ============================================================================
 * Forma del código de una tarjeta de lealtad.
 *
 * Aparte y sin `server-only` porque lo revisan los dos lados: la caja al
 * escanear y el servidor al recibirlo. Es el mismo formato que genera la base
 * (`customers.card_token`), así que una tarjeta hecha aquí entra igual.
 * ========================================================================== */

export const CARD_TOKEN_RE = /^[a-f0-9]{24}$/;
