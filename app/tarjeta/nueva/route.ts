import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appleWalletReady } from "@/lib/apple-wallet";
import { loadCard, loyaltyOn, originOf } from "@/lib/card";
import { BRANCHES } from "@/lib/branch";
import { googleWallet } from "@/lib/env";
import { loyaltyIsRemote } from "@/lib/supabase";

/* ============================================================================
 * Alta del cliente en un toque: a donde lleva el código del mostrador.
 *
 * Según el celular abre directo «Agregar» de Google Wallet o de Apple Wallet;
 * si no se puede, la tarjeta web. No pide datos ni escribe en la base: el
 * cliente se registra cuando la caja escanea su tarjeta (ver `claimCard`).
 *
 * La cookie hace que volver a escanear regrese a la misma tarjeta, no a otra
 * en ceros.
 * ========================================================================== */

export const dynamic = "force-dynamic";

const COOKIE = "tomo_tarjeta";

export async function GET(request: Request) {
  if (!(await loyaltyOn())) return new NextResponse("No encontrado.", { status: 404 });

  // Una sucursal entrega todas: así escanear en cualquiera da la misma tarjeta.
  if (loyaltyIsRemote()) return NextResponse.redirect(`${BRANCHES[0].origin}/tarjeta/nueva`);

  const jar = await cookies();
  const saved = jar.get(COOKIE)?.value;
  const token = saved && (await loadCard(saved)) ? saved : randomBytes(12).toString("hex");

  const agent = request.headers.get("user-agent") ?? "";
  const wallet =
    /Android/i.test(agent) && googleWallet.ok
      ? "/google"
      : /iPhone/i.test(agent) && appleWalletReady()
        ? "/apple"
        : "";
  const response = NextResponse.redirect(`${originOf(request.headers)}/tarjeta/${token}${wallet}`);
  response.cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/tarjeta",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
