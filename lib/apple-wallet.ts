import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect } from "node:http2";
import path from "node:path";
import { PKPass } from "passkit-generator";
import { BRANCHES, CARD_NAME } from "./branch";
import type { StampCard } from "./card";
import { cardFace, type CardField } from "./card-design";
import { nearbyText, stampTerms } from "./types";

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

/** «#eee8da» como lo pide Apple. */
const rgb = (hex: string): string =>
  `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

export async function applePass(card: StampCard, origin: string): Promise<Response> {
  const file = (name: string) => readFile(path.join(process.cwd(), "public/wallet", name));
  const face = cardFace(card);
  const art = (name: string) => readFile(path.join(process.cwd(), "public", name));
  const [icon, icon2, icon3, logo2, logo3, strip2, strip3] = await Promise.all([
    file("icon@1x.png"),
    file("icon@2x.png"),
    file("icon.png"),
    art(`${face.logo}@2x.png`),
    art(`${face.logo}.png`),
    art(`${face.strip}@2x.png`),
    art(`${face.strip}.png`),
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
      organizationName: CARD_NAME,
      description: `Tarjeta de sellos ${CARD_NAME}`,
      backgroundColor: rgb(face.background),
      foregroundColor: rgb(face.text),
      labelColor: rgb(face.text),
    },
  );
  pass.type = "storeCard";
  const field = ({ key, label, value }: CardField) => ({
    key,
    label: label.toUpperCase(),
    value,
    ...(key === "sellos" ? { changeMessage: "Llevas %@ sellos" } : {}),
  });
  pass.headerFields.push(field(face.header));
  pass.secondaryFields.push(...face.fields.map(field));
  pass.backFields.push({
    key: "terminos",
    label: "Cómo funciona",
    value: stampTerms(card.design),
  });
  const relevantText = nearbyText(card.stamps, card.design);
  pass.setLocations(...BRANCHES.map(({ location }) => ({ ...location, relevantText })));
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
