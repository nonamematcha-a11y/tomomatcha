import "server-only";

import { SHOW_LEALTAD_UI } from "./feature-visibility";
import { parseCardDesign, type CardDesign } from "./card-design";
import { CARD_TOKEN_RE } from "./card-token";
import { db, isSupabaseConfigured, loyaltyDb } from "./supabase";

/* ============================================================================
 * Lectura pública de una tarjeta de sellos.
 *
 * Una tarjeta con código válido que no está en la base no es un error: el
 * cliente ya la agregó y todavía no compra (ver `claimCard`). Se muestra en 0.
 * ========================================================================== */

export interface StampCard {
  token: string;
  /** `null` mientras no se ha usado en la caja. */
  name: string | null;
  stamps: number;
  design: CardDesign;
}

export async function loyaltyOn(): Promise<boolean> {
  if (!SHOW_LEALTAD_UI || !isSupabaseConfigured()) return false;
  const { data } = await db().from("settings").select("flag_lealtad").eq("id", 1).maybeSingle();
  return !!data?.flag_lealtad;
}

export async function loadCardDesign(): Promise<CardDesign> {
  const { data, error } = await loyaltyDb()
    .from("settings")
    .select("card_design")
   .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return parseCardDesign(data?.card_design);
}

/** La tarjeta, o `null` si el programa está apagado o la dieron de baja. */
export async function loadCard(token: string): Promise<StampCard | null> {
  if (!CARD_TOKEN_RE.test(token) || !(await loyaltyOn())) return null;
  const [{ data, error }, design] = await Promise.all([
    loyaltyDb()
      .from("card_totals")
      .select("name, stamps, active")
      .eq("card_token", token)
      .maybeSingle(),
    loadCardDesign(),
  ]);
  if (error) throw new Error(error.message);
  if (data && !data.active) return null;
  return { token, name: data?.name ?? null, stamps: data?.stamps ?? 0, design };
}

/** Dominio por el que entró el cliente: el QR de su tarjeta lleva el mismo. */
export function originOf(headers: Headers): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "";
  return `${headers.get("x-forwarded-proto") ?? "https"}://${host}`;
}
