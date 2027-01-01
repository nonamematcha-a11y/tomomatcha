import { NextResponse } from "next/server";
import { applePass, appleWalletReady } from "@/lib/apple-wallet";
import { loadCard, originOf } from "@/lib/card";

/* ============================================================================
 * «Agregar a Apple Wallet» · pública como la tarjeta, por el mismo código.
 * ========================================================================== */

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const origin = originOf(request.headers);
  try {
    const card = appleWalletReady() ? await loadCard(token) : null;
    if (!card) return new NextResponse("No encontrado.", { status: 404 });
    return await applePass(card, origin);
  } catch (error) {
    console.error("Apple Wallet, agregar:", error);
    return NextResponse.redirect(`${origin}/tarjeta/${token}?wallet=error`);
  }
}
