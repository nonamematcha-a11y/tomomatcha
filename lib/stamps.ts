import "server-only";

import { BRANCH_ID } from "./branch";
import { loadCardDesign } from "./card";
import { isReward } from "./card-design";
import { realName, unnamed } from "./card-token";
import { db, loyaltyDb } from "./supabase";

/* ============================================================================
 * Una sola tarjeta para todas las sucursales.
 *
 * Cada sucursal cuenta sus ventas en su base y publica el total en el registro
 * común (ver la migración `…0032`). Publicar es «llevo 5», no «suma 1»: si se
 * pierde o se repite un envío no pasa nada, el siguiente lo corrige. Lo que no
 * se pudo publicar se queda marcado y sale con el próximo movimiento.
 * ========================================================================== */

/** Tope por vuelta; lo que sobre sale en la siguiente. */
const BATCH = 200;

export interface SharedCard {
  card_token: string;
  name: string | null;
  stamps: number;
  active: boolean;
}

/** Publica lo pendiente y devuelve cómo quedaron esas tarjetas entre todas. */
export async function publishPending(): Promise<SharedCard[]> {
  return publish(
    await db()
      .from("customer_stamps")
      .select("card_token, name, net, active, updated_at")
      .eq("dirty", true)
      .limit(BATCH),
  );
}

async function publish(
  { data, error }: {
    data: { card_token: string; name: string; net: number; active: boolean; updated_at: string }[] | null;
    error: { message: string } | null;
  },
  release = false,
  mark = true,
): Promise<SharedCard[]> {
  if (error) throw new Error(error.message);
  if (!data?.length) return [];
  const sent = await loyaltyDb().rpc("publish_cards", {
    p_branch: BRANCH_ID,
    p_cards: data.map(({ card_token, name, net, active }) => ({
      card_token,
      name: realName(name),
      stamps: net,
      active,
    })),
    p_release: release,
  });
  if (sent.error) throw new Error(sent.error.message);
  if (!mark) return sent.data;
  const seen = new Map(data.map((card) => [card.card_token, card.updated_at]));
  const marked = await db().rpc("mark_synced", {
    p_cards: sent.data.map(({ card_token, others }) => ({
      card_token,
      others,
      seen: seen.get(card_token)!,
    })),
  });
  if (marked.error) throw new Error(marked.error.message);
  return sent.data;
}

const oneCustomer = (customerId: string) =>
  db()
    .from("customer_stamps")
    .select("card_token, name, net, active, updated_at")
    .eq("customer_id", customerId);

/** Trae los sellos de las demás sucursales. Devuelve el nombre si ya lo conocen. */
export async function refreshCard(token: string): Promise<string | null> {
  const { data, error } = await loyaltyDb()
    .from("card_stamps")
    .select("branch, stamps, name")
    .eq("card_token", token);
  if (error) throw new Error(error.message);
  const others = data.filter((row) => row.branch !== BRANCH_ID);
  const marked = await db().rpc("mark_synced", {
    p_cards: [{ card_token: token, others: others.reduce((sum, row) => sum + row.stamps, 0), seen: null }],
  });
  if (marked.error) throw new Error(marked.error.message);
  return others.find((row) => row.name)?.name ?? null;
}

/** Filas por lectura: el máximo que entrega la base de una vez. */
const PAGE = 1000;

/**
 * Da de alta aquí a los clientes de las demás sucursales y pone al día sus
 * sellos: la tarjeta es una sola, así que la lista también. Entran ya marcados
 * como publicados, para no avisarle a su celular de un cambio que no hubo.
 */
export async function pullCards(): Promise<void> {
  const cards = new Map<string, { name: string | null; others: number; active: boolean }>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await loyaltyDb()
      .from("card_stamps")
      .select("card_token, stamps, name, active")
      .neq("branch", BRANCH_ID)
      .order("card_token")
      .order("branch")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const row of data) {
      const card = cards.get(row.card_token) ?? { name: null, others: 0, active: true };
      cards.set(row.card_token, {
        name: card.name ?? row.name,
        others: card.others + row.stamps,
        active: card.active && row.active,
      });
    }
    if (data.length < PAGE) break;
  }
  if (!cards.size) return;

  const now = new Date().toISOString();
  const added = await db().from("customers").upsert(
    [...cards].filter(([, card]) => card.active).map(([token, card]) => ({
      card_token: token,
      name: card.name ?? unnamed(token),
      other_stamps: card.others,
      updated_at: now,
      synced_at: now,
    })),
    { onConflict: "card_token", ignoreDuplicates: true },
  );
  if (added.error) throw new Error(added.error.message);
  const marked = await db().rpc("mark_synced", {
    p_cards: [...cards].map(([card_token, { others }]) => ({ card_token, others, seen: null })),
  });
  if (marked.error) throw new Error(marked.error.message);
}

const OFFLINE =
  "No se pudieron revisar sus sellos de las otras sucursales. Cobra normal o intenta el premio en un momento.";

/**
 * Cobra un premio sin que otra caja pueda usarlo a la vez: aparta los sellos en
 * el registro, hace el ticket y suelta lo apartado. Si el registro no contesta
 * no hay premio, pero sí venta normal.
 */
export async function withReward<T>(
  customerId: string,
  productId: string,
  redeem: (goal: number) => Promise<T>,
): Promise<T> {
  const { data } = await oneCustomer(customerId).maybeSingle();
  if (!data) throw new Error("El cliente no existe");
  // La regla se lee aquí y no de la pantalla: pudo cambiar hace un minuto.
  const design = await loadCardDesign().catch((error) => {
    console.error("Sellos, leer la regla del premio:", error);
    throw new Error(OFFLINE);
  });
  const product = await db().from("products").select("name").eq("id", productId).maybeSingle();
  if (product.error) throw new Error(product.error.message);
  if (!product.data || !isReward(design, product.data.name)) {
    throw new Error(`Ese producto no entra en el premio «${design.rewardText}».`);
  }
  const claimed = await loyaltyDb().rpc("claim_reward", {
    p_branch: BRANCH_ID,
    p_token: data.card_token,
    p_stamps: data.net,
    p_goal: design.goal,
  });
  if (claimed.error) {
    // P0001: lo rechazó la función (no le alcanzan). Lo demás es que no contestó.
    if (claimed.error.code === "P0001") throw new Error(claimed.error.message);
    console.error("Sellos, apartar premio:", claimed.error.message);
    throw new Error(OFFLINE);
  }
  try {
    const marked = await db().rpc("mark_synced", {
      p_cards: [{ card_token: data.card_token, others: claimed.data, seen: null }],
    });
    if (marked.error) throw new Error(marked.error.message);
    return await redeem(design.goal);
  } finally {
    // Sin marcarlo como publicado: `syncWallets` lo repite y avisa al celular.
    try {
      await publish(await oneCustomer(customerId), true, false);
    } catch (error) {
      console.error("Sellos, soltar premio:", error);
    }
  }
}
