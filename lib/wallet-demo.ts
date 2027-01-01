import "server-only";

import { accessToken, call, signJwt, upsert } from "./google-wallet";
import { googleWallet } from "./env";

/* ============================================================================
 * Demo de la tarjeta de sellos (diseño A) · SÓLO en la rama de demo.
 *
 * Existe para enseñar la tarjeta funcionando antes de venderla, sin tocar el
 * cobro ni la base de ninguna sucursal. Por eso los sellos no se guardan aquí:
 * se leen de la misma tarjeta en Google, que es la única copia.
 *
 * shortcut: un solo cliente ficticio y sin control de dos toques a la vez;
 * al venderse, los sellos pasan a `customers` y a `create_order`.
 * ========================================================================== */

export const GOAL = 8;
export const REWARD = "Matcha latte gratis";
export const CUSTOMER = "Cliente de prueba";

const classId = () => `${googleWallet.issuerId}.tomo_demo_sellos`;
const objectId = () => `${classId()}-${demoToken()}`;

/** Secreto de la dirección: el repositorio es público, así que no va en el código. */
export function demoToken(): string | null {
  const token = process.env.WALLET_DEMO_TOKEN?.trim();
  return process.env.VERCEL_ENV !== "production" && token && token.length >= 16 ? token : null;
}

export const baseUrl = () =>
  `https://${process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL ?? "localhost:3000"}`;
export const demoUrl = () => `${baseUrl()}/tarjeta/demo/${demoToken()}`;

const image = (file: string, alt: string) => ({
  sourceUri: { uri: `${baseUrl()}/wallet/${file}` },
  contentDescription: { defaultValue: { language: "es", value: alt } },
});

/** Sellos actuales; `null` si la tarjeta todavía no existe. */
export async function readStamps(): Promise<number | null> {
  const response = await fetch(
    `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${objectId()}`,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${await accessToken()}` },
    },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Google Wallet, leer: ${response.status}`);
  const object = (await response.json()) as {
    loyaltyPoints?: { balance?: { string?: string } };
  };
  return Number.parseInt(object.loyaltyPoints?.balance?.string ?? "0", 10) || 0;
}

const stampFields = (stamps: number) => ({
  state: "ACTIVE",
  loyaltyPoints: { label: "Sellos", balance: { string: `${stamps} de ${GOAL}` } },
  secondaryLoyaltyPoints: {
    label: "Premio",
    balance: { string: stamps >= GOAL ? "¡Listo para canjear!" : REWARD },
  },
  heroImage: image(`google-${stamps}.png`, `${stamps} de ${GOAL} sellos`),
});

/** Crea la tarjeta (o la deja como está) y devuelve el enlace para guardarla. */
export async function googleSaveUrl(): Promise<string> {
  const stamps = (await readStamps()) ?? 0;
  const token = await accessToken();
  await upsert(token, "loyaltyClass", {
    id: classId(),
    issuerName: "TomoMatcha",
    programName: "TomoMatcha",
    programLogo: image("logo.png", "TomoMatcha"),
    hexBackgroundColor: "#231c16",
    countryCode: "MX",
    reviewStatus: "UNDER_REVIEW",
  } as { id: string });
  await upsert(token, "loyaltyObject", {
    id: objectId(),
    classId: classId(),
    accountName: CUSTOMER,
    accountId: "DEMO",
    barcode: { type: "QR_CODE", value: demoUrl() },
    textModulesData: [
      { id: "terminos", header: "Cómo funciona", body: `Un sello por compra. Al juntar ${GOAL}, tu siguiente matcha es gratis.` },
    ],
    ...stampFields(stamps),
  } as { id: string });
  const jwt = signJwt({
    iss: googleWallet.clientEmail,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [],
    payload: { loyaltyObjects: [{ id: objectId(), classId: classId() }] },
  });
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/** Cambia los sellos en la tarjeta ya guardada y le avisa al cliente. */
export async function writeStamps(stamps: number): Promise<void> {
  const response = await call(await accessToken(), "PATCH", `loyaltyObject/${objectId()}`, {
    ...stampFields(stamps),
    notifyPreference: "NOTIFY_ON_UPDATE",
  });
  if (!response.ok) {
    throw new Error(`Google Wallet, sellos: ${response.status} ${await response.text()}`);
  }
}
