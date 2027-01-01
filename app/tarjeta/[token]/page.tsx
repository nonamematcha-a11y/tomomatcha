import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { appleWalletReady } from "@/lib/apple-wallet";
import { loadCard, originOf } from "@/lib/card";
import { googleWallet } from "@/lib/env";
import { stampTerms } from "@/lib/card-design";
import { StampCardFace } from "@/components/stamp-card";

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
  const qrSvg = await QRCode.toString(`${originOf(h)}/tarjeta/${token}`, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: "#231c16", light: "#ffffff" },
  });

  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-sm">
        <StampCardFace design={card.design} stamps={card.stamps} name={card.name} />

        <div className="card mt-4 flex flex-col items-center p-5 text-center">
          <div
            className="w-56 max-w-full rounded-xl2 bg-white p-3 [&>svg]:h-auto [&>svg]:w-full"
            role="img"
            aria-label="Código QR de tu tarjeta"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wallet/vertido/bastion.png" alt="Hecho por Bastión" className="mt-2 h-6 w-auto" />
          <p className="mt-3 text-sm text-muted">
            Muestra este código en la caja. {stampTerms(card.design)}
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
