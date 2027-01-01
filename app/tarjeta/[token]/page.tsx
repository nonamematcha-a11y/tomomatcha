import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { appleWalletReady } from "@/lib/apple-wallet";
import { BRAND_NAME } from "@/lib/branch";
import { loadCard, originOf } from "@/lib/card";
import { googleWallet } from "@/lib/env";
import { STAMP_GOAL, stampReward } from "@/lib/types";

/* ============================================================================
 * Tarjeta de sellos del cliente · página pública.
 *
 * Es lo que abre el cliente en su teléfono cuando no puede, o no quiere,
 * guardarla en Google o Apple Wallet. Se llega por un código aleatorio de 24
 * caracteres, no por el id del cliente, y sólo muestra lo suyo: nombre y
 * sellos. Nunca teléfono ni correo, y no hay forma de listar clientes desde
 * aquí.
 *
 * Trae su propio QR (la dirección de esta misma tarjeta) para que en la caja
 * se escanee con «📷 Escanear». Se dibuja aquí en el servidor porque /api/qr
 * pide sesión y esta página es pública.
 * ========================================================================== */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi tarjeta · TomoMatcha",
  robots: { index: false, follow: false },
};

const BUTTON =
  "focus-ring inline-flex min-h-12 w-full items-center justify-center rounded-full bg-black px-5 py-3 text-sm font-bold text-white";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ wallet?: string }>;
}) {
  const { token } = await params;
  const walletFailed = (await searchParams).wallet === "error";
  const card = await loadCard(token);
  if (!card) notFound();

  const h = await headers();
  const agent = h.get("user-agent") ?? "";
  const stamps = Math.min(card.stamps, STAMP_GOAL);
  const firstName = card.name?.trim().split(/\s+/)[0];
  const qrSvg = await QRCode.toString(`${originOf(h)}/tarjeta/${token}`, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: "#231c16", light: "#ffffff" },
  });

  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-sm">
        <section className="overflow-hidden rounded-xl3 bg-ink text-paper shadow-lift">
          <div className="flex items-center justify-between gap-3 p-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/wallet/apple-logo.png" alt={BRAND_NAME} className="h-10 w-auto" />
            <p className="text-right">
              <span className="block text-xs text-paper/70">{firstName ?? "Sellos"}</span>
              <span className="display text-2xl">
                {stamps} de {STAMP_GOAL}
              </span>
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/wallet/apple-${stamps}.png`}
            alt={`${stamps} de ${STAMP_GOAL} sellos`}
            className="w-full"
          />
          <p className="p-5">
            <span className="block text-xs text-paper/70">Premio</span>
            <span className="font-bold">{stampReward(card.stamps)}</span>
          </p>
        </section>

        <div className="card mt-4 flex flex-col items-center p-5 text-center">
          <div
            className="w-56 max-w-full rounded-xl2 bg-white p-3 [&>svg]:h-auto [&>svg]:w-full"
            role="img"
            aria-label="Código QR de tu tarjeta"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <p className="mt-3 text-sm text-muted">
            Muestra este código en la caja. Un sello por compra; al juntar {STAMP_GOAL}, tu
            siguiente matcha es gratis.
          </p>
          <div className="mt-4 w-full space-y-3 empty:hidden">
            {/* shortcut: botones propios, cambiar por los distintivos oficiales al publicar. */}
            {googleWallet.ok && !/iPhone|iPad/i.test(agent) ? (
              <a href={`/tarjeta/${token}/google`} className={BUTTON}>
                Guardar en Google Wallet
              </a>
            ) : null}
            {appleWalletReady() && !/Android/i.test(agent) ? (
              <a href={`/tarjeta/${token}/apple`} className={BUTTON}>
                Agregar a Apple Wallet
              </a>
            ) : null}
          </div>
          {walletFailed ? (
            <p role="alert" className="mt-3 text-xs font-bold text-danger">
              No se pudo abrir la cartera de tu celular. Inténtalo otra vez en un momento.
            </p>
          ) : null}
        </div>

        <p className="mt-4 text-center text-xs text-muted">
          Para volver a abrirla, escanea otra vez el código del mostrador con este celular.
        </p>
      </div>
    </main>
  );
}
