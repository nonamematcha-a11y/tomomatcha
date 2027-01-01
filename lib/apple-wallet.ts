import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect } from "node:http2";
import path from "node:path";
import { PKPass } from "passkit-generator";
import { BRANCH_LOCATION, BRAND_NAME } from "./branch";
import type { StampCard } from "./card";
import { STAMP_GOAL, nearbyText, stampReward } from "./types";

/* ============================================================================
 * Tarjeta de sellos para Apple Wallet.
 *
 * El iPhone sólo acepta tarjetas firmadas con el certificado de la cuenta de
 * desarrollador, así que sin las cinco variables no se ofrece. Los PEM se
 * guardan en base64 para que el panel del hosting no les rompa los saltos de
 * línea.
 *
 * Apple no recibe los sellos: al cambiar se le manda un aviso vacío al iPhone y
 * éste vuelve a pedir su tarjeta a `app/tarjeta/apple`.
 * ========================================================================== */

const env = (name: string) => process.env[name]?.trim() || null;
const pem = (name: string) => Buffer.from(env(name)!, "base64");

export const appleWalletReady = (): boolean =>
  ["APPLE_TEAM_ID", "APPLE_PASS_TYPE_ID", "APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"].every(env);

export const applePassType = () => env("APPLE_PASS_TYPE_ID");

/** Clave que el iPhone presenta para pedir su tarjeta; sale del código, no se guarda. */
const authToken = (cardToken: string) =>
  createHmac("sha256", env("APPLE_PASS_KEY")!).update(cardToken).digest("hex");

export function appleAuthorized(request: Request, cardToken: string): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`ApplePass ${authToken(cardToken)}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function applePass(card: StampCard, origin: string): Promise<Response> {
  const file = (name: string) => readFile(path.join(process.cwd(), "public/wallet", name));
  const shown = Math.min(card.stamps, STAMP_GOAL);
  const [icon, icon2, icon3, logo2, logo3, strip2, strip3] = await Promise.all([
    file("icon@1x.png"),
    file("icon@2x.png"),
    file("icon.png"),
    file("apple-logo@2x.png"),
    file("apple-logo.png"),
    file(`apple-${shown}@2x.png`),
    file(`apple-${shown}.png`),
  ]);

  const pass = new PKPass(
    {
      "icon.png": icon,
      "icon@2x.png": icon2,
      "icon@3x.png": icon3,
      "logo@2x.png": logo2,
      "logo@3x.png": logo3,
      "strip@2x.png": strip2,
      "strip@3x.png": strip3,
    },
    {
      wwdr: pem("APPLE_WWDR_CERT"),
      signerCert: pem("APPLE_PASS_CERT"),
      signerKey: pem("APPLE_PASS_KEY"),
    },
    {
      formatVersion: 1,
      passTypeIdentifier: applePassType()!,
      teamIdentifier: env("APPLE_TEAM_ID")!,
      serialNumber: card.token,
      webServiceURL: `${origin}/tarjeta/apple`,
      authenticationToken: authToken(card.token),
      organizationName: BRAND_NAME,
      description: `Tarjeta de sellos ${BRAND_NAME}`,
      backgroundColor: "rgb(35, 28, 22)",
      foregroundColor: "rgb(255, 255, 255)",
      labelColor: "rgb(201, 220, 202)",
    },
  );
  pass.type = "storeCard";
  pass.headerFields.push({
    key: "sellos",
    label: "SELLOS",
    value: `${shown} de ${STAMP_GOAL}`,
    changeMessage: "Llevas %@ sellos",
  });
  pass.secondaryFields.push({ key: "premio", label: "PREMIO", value: stampReward(card.stamps) });
  if (card.name) pass.secondaryFields.push({ key: "cliente", label: "CLIENTE", value: card.name });
  pass.backFields.push({
    key: "terminos",
    label: "Cómo funciona",
    value: `Un sello por compra. Al juntar ${STAMP_GOAL}, tu siguiente matcha es gratis.`,
  });
  if (BRANCH_LOCATION) {
    pass.setLocations({ ...BRANCH_LOCATION, relevantText: nearbyText(card.stamps) });
  }
  pass.setBarcodes({
    format: "PKBarcodeFormatQR",
    message: `${origin}/tarjeta/${card.token}`,
    messageEncoding: "iso-8859-1",
  });
  return new Response(new Uint8Array(pass.getAsBuffer()), {
    headers: {
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": 'inline; filename="tarjeta.pkpass"',
      "Cache-Control": "no-store",
      // El iPhone pide la tarjeta con esta fecha; sin ella no la da por nueva.
      "Last-Modified": new Date().toUTCString(),
    },
  });
}

/** Avisa a los iPhone que su tarjeta cambió. Devuelve los que ya no la tienen. */
export async function pushAppleWallet(pushTokens: string[]): Promise<string[]> {
  const gone: string[] = [];
  const session = connect("https://api.push.apple.com", {
    cert: pem("APPLE_PASS_CERT"),
    key: pem("APPLE_PASS_KEY"),
  });
  session.setTimeout(8000, () => session.destroy(new Error("Apple no respondió")));
  try {
    await new Promise<void>((resolve, reject) => {
      session.once("connect", () => resolve());
      session.once("error", reject);
    });
    session.on("error", (error) => console.error("Apple Wallet, avisos:", error));
    await Promise.all(
      pushTokens.map(
        (pushToken) =>
          new Promise<void>((resolve) => {
            const stream = session.request({
              ":method": "POST",
              ":path": `/3/device/${pushToken}`,
              "apns-topic": applePassType()!,
            });
            stream.on("response", (headers) => {
              const status = headers[":status"];
              if (status === 410) gone.push(pushToken);
              else if (status !== 200) console.error("Apple Wallet, aviso:", status);
            });
            stream.on("error", () => resolve());
            stream.on("close", () => resolve());
            stream.resume();
            stream.end("{}");
          }),
      ),
    );
  } finally {
    session.close();
  }
  return gone;
}
