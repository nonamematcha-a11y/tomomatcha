import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { PKPass } from "passkit-generator";

/* ============================================================================
 * Tarjeta de sellos para Apple Wallet.
 *
 * El iPhone sólo acepta tarjetas firmadas con el certificado de la cuenta de
 * desarrollador, así que sin las cinco variables el botón no aparece. Los PEM
 * se guardan en base64 para que el panel del hosting no les rompa los saltos de
 * línea.
 *
 * shortcut: la tarjeta no se actualiza sola, hay que volver a agregarla; eso
 * pide guardar los iPhone registrados en la base y se hace al venderse.
 * ========================================================================== */

const env = (name: string) => process.env[name]?.trim() || null;
const pem = (name: string) => Buffer.from(env(name)!, "base64");

export const appleWalletReady = () =>
  ["APPLE_TEAM_ID", "APPLE_PASS_TYPE_ID", "APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"].every(env);

export interface StampCard {
  serial: string;
  customer: string;
  stamps: number;
  goal: number;
  reward: string;
  qr: string;
}

export async function applePass(card: StampCard): Promise<Buffer> {
  const file = (name: string) => readFile(path.join(process.cwd(), "public/wallet", name));
  const [icon, icon2, icon3, logo2, logo3, strip2, strip3] = await Promise.all([
    file("icon@1x.png"),
    file("icon@2x.png"),
    file("icon.png"),
    file("apple-logo@2x.png"),
    file("apple-logo.png"),
    file(`apple-${card.stamps}@2x.png`),
    file(`apple-${card.stamps}.png`),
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
      passTypeIdentifier: env("APPLE_PASS_TYPE_ID")!,
      teamIdentifier: env("APPLE_TEAM_ID")!,
      serialNumber: card.serial,
      organizationName: "TomoMatcha",
      description: "Tarjeta de lealtad TomoMatcha",
      backgroundColor: "rgb(35, 28, 22)",
      foregroundColor: "rgb(255, 255, 255)",
      labelColor: "rgb(201, 220, 202)",
    },
  );
  pass.type = "storeCard";
  pass.headerFields.push({
    key: "sellos",
    label: "SELLOS",
    value: `${card.stamps} de ${card.goal}`,
    changeMessage: "Llevas %@ sellos",
  });
  pass.secondaryFields.push(
    { key: "premio", label: "PREMIO", value: card.stamps >= card.goal ? "¡Listo para canjear!" : card.reward },
    { key: "cliente", label: "CLIENTE", value: card.customer },
  );
  pass.backFields.push({
    key: "terminos",
    label: "Cómo funciona",
    value: `Un sello por compra. Al juntar ${card.goal}, tu siguiente matcha es gratis.`,
  });
  pass.setBarcodes({ format: "PKBarcodeFormatQR", message: card.qr, messageEncoding: "iso-8859-1" });
  return pass.getAsBuffer();
}
