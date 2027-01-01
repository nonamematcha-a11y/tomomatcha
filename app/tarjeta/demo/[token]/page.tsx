import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { appleWalletReady } from "@/lib/apple-wallet";
import { googleWallet } from "@/lib/env";
import { GOAL, REWARD, demoToken, readStamps, writeStamps } from "@/lib/wallet-demo";

/* ============================================================================
 * Demo de la tarjeta de sellos: la tarjeta y una «caja» de mentira para sellar.
 *
 * Es la dirección que trae el QR de la tarjeta, así que en una demostración se
 * escanea con otro celular y desde ahí se suma el sello.
 * ========================================================================== */

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Demo de lealtad · TomoMatcha",
  robots: { index: false, follow: false },
};

const BUTTON =
  "focus-ring inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold disabled:opacity-40";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  if (!googleWallet.ok || !demoToken() || token !== demoToken()) notFound();

  let saved: number | null = null;
  let failed = (await searchParams).error === "1";
  try {
    saved = await readStamps();
  } catch (error) {
    console.error("Demo, leer:", error);
    failed = true;
  }
  const stamps = saved ?? 0;

  async function stamp(form: FormData) {
    "use server";
    const url = `/tarjeta/demo/${token}`;
    if (!demoToken() || token !== demoToken()) notFound();
    let ok = true;
    try {
      // Se relee: la tarjeta pudo cambiar desde otro celular.
      const current = (await readStamps()) ?? 0;
      await writeStamps(form.get("accion") === "sumar" ? Math.min(current + 1, GOAL) : 0);
    } catch (error) {
      console.error("Demo, sellar:", error);
      ok = false;
    }
    redirect(ok ? url : `${url}?error=1`);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-sm">
        <p className="text-center text-xs font-bold text-muted">Demo · cliente ficticio</p>
        <section className="mt-3 overflow-hidden rounded-xl3 bg-ink text-paper shadow-lift">
          <div className="flex items-center justify-between p-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/wallet/apple-logo.png" alt="TomoMatcha" className="h-10 w-auto" />
            <p className="text-right">
              <span className="block text-xs">Sellos</span>
              <span className="display text-2xl">
                {stamps} de {GOAL}
              </span>
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/wallet/apple-${stamps}.png`} alt={`${stamps} de ${GOAL} sellos`} className="w-full" />
          <p className="p-5">
            <span className="block text-xs text-paper/70">Premio</span>
            <span className="font-bold">{stamps >= GOAL ? "¡Listo para canjear!" : REWARD}</span>
          </p>
        </section>

        {failed && (
          <p role="alert" className="mt-4 text-center text-sm font-bold text-danger">
            No se pudo conectar con la tarjeta. Inténtalo otra vez.
          </p>
        )}

        <div className="mt-5 space-y-3">
          <a href={`/tarjeta/demo/${token}/google`} className={`${BUTTON} bg-black text-white`}>
            Guardar en Google Wallet
          </a>
          {appleWalletReady() && (
            <a href={`/tarjeta/demo/${token}/apple`} className={`${BUTTON} bg-black text-white`}>
              Agregar a Apple Wallet
            </a>
          )}
        </div>

        <form action={stamp} className="card mt-5 space-y-3 p-5">
          <h1 className="text-sm font-bold">Simular la caja</h1>
          {saved === null ? (
            <p className="text-sm text-muted">Primero guarda la tarjeta en el celular.</p>
          ) : (
            <>
              <button name="accion" value="sumar" disabled={stamps >= GOAL} className={`${BUTTON} bg-matcha-deep text-white`}>
                Sumar un sello
              </button>
              <button name="accion" value="reiniciar" disabled={stamps === 0} className={`${BUTTON} border border-ink/20`}>
                {stamps >= GOAL ? "Canjear premio" : "Volver a cero"}
              </button>
            </>
          )}
        </form>
      </div>
    </main>
  );
}
