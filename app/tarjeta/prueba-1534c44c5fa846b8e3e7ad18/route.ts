import { NextResponse } from "next/server";
import { accessToken, balance, call, googleWalletSaveUrl, objectId } from "@/lib/google-wallet";
import { googleWallet } from "@/lib/env";

/* ============================================================================
 * Prueba de Google Wallet sin base de datos · SÓLO en esta rama, no fusionar.
 *
 * La base de pruebas está en pausa, así que aquí el cliente es inventado. Sirve
 * para ver la tarjeta en un teléfono y el aviso al sumar puntos (?puntos=150).
 * ========================================================================== */

export const dynamic = "force-dynamic";

const CUSTOMER = { name: "Cliente de prueba", points: 120, card_token: "1534c44c5fa846b8e3e7ad18", active: true };

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV === "production" || !googleWallet.ok) {
    return NextResponse.json({ ok: false, motivo: "sin configurar" }, { status: 404 });
  }
  const url = new URL(request.url);
  const points = Number(url.searchParams.get("puntos"));
  try {
    if (Number.isInteger(points) && points > 0 && points <= 1000) {
      const response = await call(
        await accessToken(),
        "PATCH",
        `loyaltyObject/${objectId(CUSTOMER.card_token)}`,
        { ...balance({ ...CUSTOMER, points }), notifyPreference: "NOTIFY_ON_UPDATE" },
      );
      return NextResponse.json({ ok: response.ok, status: response.status, puntos: points });
    }
    return NextResponse.redirect(
      await googleWalletSaveUrl(CUSTOMER, `${url.origin}/tarjeta/${CUSTOMER.card_token}`),
    );
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 502 });
  }
}
