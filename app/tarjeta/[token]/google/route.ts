import { NextResponse } from "next/server";
import { loadCard, originOf } from "@/lib/card";
import { googleWallet } from "@/lib/env";
import { googleWalletSaveUrl } from "@/lib/google-wallet";

/* ============================================================================
 * «Guardar en Google Wallet» · pública como la tarjeta, por el mismo código.
 *
 * Es una ruta y no un enlace ya armado en la página para hablar con Google sólo
 * cuando el cliente la pide, no cada vez que abre su tarjeta.
 * ========================================================================== */

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const cardUrl = `${originOf(request.headers)}/tarjeta/${token}`;
  try {
    const card = googleWallet.ok ? await loadCard(token) : null;
    if (!card) return new NextResponse("No encontrado.", { status: 404 });
    return NextResponse.redirect(await googleWalletSaveUrl(card, cardUrl));
  } catch (error) {
    console.error("Google Wallet, guardar:", error);
    return NextResponse.redirect(`${cardUrl}?wallet=error`);
  }
}
