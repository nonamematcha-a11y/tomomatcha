import "server-only";

import { SHOW_LEALTAD_UI } from "./feature-visibility";
import { googleWallet } from "./env";
import { appleWalletReady, pushAppleWallet } from "./apple-wallet";
import { loadCardDesign } from "./card";
import { pushGoogleWallet } from "./google-wallet";
import { publishPending, pullCards, type SharedCard } from "./stamps";
import { isSupabaseConfigured, loyaltyDb } from "./supabase";

/* ============================================================================
 * Después de cada movimiento: publica los sellos y avisa a los celulares.
 *
 * Busca lo pendiente en vez de recibir al cliente porque los sellos cambian
 * desde muchos lados (cobro, canje, cancelar o borrar un ticket) y casi todos
 * ocurren dentro de Postgres. Nunca lanza: la venta ya quedó hecha.
 * ========================================================================== */

const PULL_EVERY = 60_000;
let pulledAt = 0;

export async function syncWallets(): Promise<void> {
  if (!SHOW_LEALTAD_UI || !isSupabaseConfigured()) return;
  try {
    await notify(await publishPending());
    // Los clientes de las demás sucursales, a lo más una vez por minuto.
    if (Date.now() - pulledAt > PULL_EVERY) {
      pulledAt = Date.now();
      await pullCards();
    }
  } catch (error) {
    console.error("Tarjetas, sincronización:", error);
  }
}

/**
 * Manda la tarjeta a todos los celulares, para cuando cambia el diseño.
 *
 * shortcut: todas de una vez; con más de mil tarjetas hay que ir por lotes.
 */
export async function pushAllCards(): Promise<void> {
  try {
    const [cards, devices] = await Promise.all([
      loyaltyDb().from("card_totals").select("card_token, name, stamps, active").eq("active", true),
      // Incluye a quien ya la agregó y todavía no compra.
      loyaltyDb().from("apple_devices").select("push_token"),
    ]);
    if (cards.error) throw new Error(cards.error.message);
    if (devices.error) throw new Error(devices.error.message);
    await settle(google(cards.data), apple(devices.data));
  } catch (error) {
    console.error("Tarjetas, avisar del diseño:", error);
  }
}

export async function notify(cards: SharedCard[]): Promise<void> {
  if (!cards.length) return;
  const { data, error } = await loyaltyDb()
    .from("apple_devices")
    .select("push_token")
    .in("card_token", cards.map((card) => card.card_token));
  if (error) throw new Error(error.message);
  await settle(google(cards), apple(data));
}

async function settle(...tasks: Promise<void>[]): Promise<void> {
  for (const result of await Promise.allSettled(tasks)) {
    if (result.status === "rejected") console.error("Tarjetas, avisar:", result.reason);
  }
}

async function google(cards: SharedCard[]): Promise<void> {
  if (!googleWallet.ok || !cards.length) return;
  const design = await loadCardDesign();
  await pushGoogleWallet(cards.map(({ card_token, ...card }) => ({ token: card_token, design, ...card })));
}

async function apple(devices: { push_token: string }[]): Promise<void> {
  if (!appleWalletReady() || !devices.length) return;
  const gone = await pushAppleWallet([...new Set(devices.map((d) => d.push_token))]);
  if (gone.length) await loyaltyDb().from("apple_devices").delete().in("push_token", gone);
}
