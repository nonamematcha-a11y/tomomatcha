import { NextResponse } from "next/server";
import { SHOW_LEALTAD_UI } from "@/lib/feature-visibility";
import { googleWallet } from "@/lib/env";
import { googleWalletSaveUrl } from "@/lib/google-wallet";
import { db, isSupabaseConfigured } from "@/lib/supabase";

/* ============================================================================
 * «Guardar en Google Wallet» · pública como la tarjeta, por el mismo token.
 *
 * Es una ruta y no un enlace ya armado en la página para hablar con Google sólo
 * cuando el cliente toca el botón, no cada vez que abre su tarjeta.
 * ========================================================================== */

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const notFound = () => new NextResponse("No encontrado.", { status: 404 });
  if (!SHOW_LEALTAD_UI || !googleWallet.ok || !isSupabaseConfigured()) return notFound();
  if (!/^[a-f0-9]{16,64}$/i.test(token)) return notFound();

  const [customer, settings] = await Promise.all([
    db()
      .from("customers")
      .select("name, points, card_token, active")
      .eq("card_token", token)
      .eq("active", true)
      .maybeSingle(),
    db().from("settings").select("flag_lealtad").eq("id", 1).maybeSingle(),
  ]);
  if (!customer.data || settings.data?.flag_lealtad === false) return notFound();

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  const cardUrl = `${proto}://${host}/tarjeta/${token}`;
  try {
    return NextResponse.redirect(await googleWalletSaveUrl(customer.data, cardUrl));
  } catch (error) {
    console.error("Google Wallet, guardar:", error);
    return NextResponse.redirect(`${cardUrl}?wallet=error`);
  }
}
