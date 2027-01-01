import "server-only";

import { SHOW_LEALTAD_UI } from "./feature-visibility";
import { googleWallet } from "./env";
import { appleWalletReady, pushAppleWallet } from "./apple-wallet";
import { loadCardDesign } from "./card";
import { realName } from "./card-token";
import { pushGoogleWallet } from "./google-wallet";
import { db, isSupabaseConfigured } from "./supabase";

/* ============================================================================
 * Pone al día las tarjetas guardadas en los celulares.
 *
 * Busca por `updated_at` en vez de recibir al cliente porque los sellos cambian
 * desde muchos lados (cobro, canje, cancelar o borrar un ticket) y casi todos
 * ocurren dentro de Postgres. Sólo mira lo que cambió desde que empezó la
 * acción: una ventana más larga repetiría avisos y Google corta a los tres por
 * día. Nunca lanza: la venta ya quedó hecha.
 * ========================================================================== */

/** Margen por si el reloj de la base y el del servidor no van iguales. */
const CLOCK_SKEW_MS = 2000;

export async function syncWallets(since: number): Promise<void> {
  const google = googleWallet.ok;
  const apple = appleWalletReady();
  if (!SHOW_LEALTAD_UI || !isSupabaseConfigured() || (!google && !apple)) return;
  try {
    const { data, error } = await db()
      .from("customer_stamps")
      .select("card_token, name, stamps, active")
      .gt("updated_at", new Date(since - CLOCK_SKEW_MS).toISOString());
    if (error) throw new Error(error.message);
    if (!data.length) return;

    const results = await Promise.allSettled([
      google
        ? loadCardDesign().then((design) =>
            pushGoogleWallet(
              data.map(({ card_token, name, ...card }) => ({
                token: card_token,
                name: realName(name),
                design,
                ...card,
              })),
            ),
          )
        : null,
      apple ? syncApple(data.map((card) => card.card_token)) : null,
    ]);
    for (const result of results) {
      if (result.status === "rejected") console.error("Tarjetas, avisar:", result.reason);
    }
  } catch (error) {
    console.error("Tarjetas, sincronización:", error);
  }
}

async function syncApple(cardTokens: string[]): Promise<void> {
  const { data, error } = await db()
    .from("apple_devices")
    .select("push_token")
    .in("card_token", cardTokens);
  if (error) throw new Error(error.message);
  if (!data.length) return;
  const gone = await pushAppleWallet([...new Set(data.map((d) => d.push_token))]);
  if (gone.length) await db().from("apple_devices").delete().in("push_token", gone);
}
