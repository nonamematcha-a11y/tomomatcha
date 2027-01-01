import "server-only";

import { SHOW_LEALTAD_UI } from "./feature-visibility";
import { CARD_TOKEN_RE } from "./card-token";
import { db, isSupabaseConfigured } from "./supabase";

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
}

export async function loyaltyOn(): Promise<boolean> {
  if (!SHOW_LEALTAD_UI || !isSupabaseConfigured()) return false;
  const { data } = await db().from("settings").select("flag_lealtad").eq("id", 1).maybeSingle();
  return !!data?.flag_lealtad;
}

/** La tarjeta, o `null` si el programa está apagado o la dieron de baja. */
export async function loadCard(token: string): Promise<StampCard | null> {
  if (!CARD_TOKEN_RE.test(token) || !(await loyaltyOn())) return null;
  const { data, error } = await db()
    .from("customer_stamps")
    .select("name, stamps, active")
    .eq("card_token", token)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data && !data.active) return null;
  return { token, name: data?.name ?? null, stamps: data?.stamps ?? 0 };
}

/** Dominio por el que entró el cliente: el QR de su tarjeta lleva el mismo. */
export function originOf(headers: Headers): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "";
  return `${headers.get("x-forwarded-proto") ?? "https"}://${host}`;
}
