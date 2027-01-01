import "server-only";

import { createSign } from "node:crypto";
import { appUrl, googleWallet } from "./env";
import { BRAND_NAME } from "./branch";
import { db, isSupabaseConfigured } from "./supabase";

/* ============================================================================
 * Tarjeta de lealtad en Google Wallet.
 *
 * La tarjeta del teléfono es una copia: los puntos viven en `customers` y aquí
 * sólo se reflejan. Por eso nada de esto puede frenar una venta; si Google no
 * responde se anota en el registro y la tarjeta se pone al día con el siguiente
 * movimiento del cliente.
 *
 * Cada sucursal usa su propia clase (GOOGLE_WALLET_CLASS) porque cada una tiene
 * su base y sus clientes, aunque compartan la misma cuenta de emisor.
 *
 * El QR trae la misma dirección que la tarjeta web, así que la caja lo lee con
 * el escáner de siempre.
 * ========================================================================== */

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

interface WalletCustomer {
  name: string;
  points: number;
  card_token: string;
  active: boolean;
}

function signJwt(claims: object): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  const signature = createSign("RSA-SHA256")
    .update(body)
    .sign(googleWallet.privateKey!, "base64url");
  return `${body}.${signature}`;
}

export async function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signJwt({
        iss: googleWallet.clientEmail,
        scope: "https://www.googleapis.com/auth/wallet_object.issuer",
        aud: TOKEN_URL,
        iat: now,
        exp: now + 3600,
      }),
    }),
  });
  if (!response.ok) throw new Error(`Google Wallet, acceso: ${response.status}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

export function call(token: string, method: string, path: string, body: object) {
  return fetch(`${API}/${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

/** Actualiza la clase o el objeto y, si todavía no existe, lo crea. */
async function upsert(
  token: string,
  kind: "loyaltyClass" | "loyaltyObject",
  resource: { id: string },
): Promise<void> {
  let response = await call(token, "PUT", `${kind}/${resource.id}`, resource);
  if (response.status === 404) response = await call(token, "POST", kind, resource);
  if (!response.ok) {
    throw new Error(`Google Wallet, ${kind}: ${response.status} ${await response.text()}`);
  }
}

const classId = () => `${googleWallet.issuerId}.${googleWallet.classSuffix}`;
export const objectId = (cardToken: string) => `${classId()}-${cardToken}`;

export const balance = (customer: WalletCustomer) => ({
  state: customer.active ? "ACTIVE" : "INACTIVE",
  loyaltyPoints: { label: "Puntos", balance: { int: customer.points } },
});

/** Deja la tarjeta lista en Google y devuelve el enlace para guardarla. */
export async function googleWalletSaveUrl(
  customer: WalletCustomer,
  cardUrl: string,
): Promise<string> {
  const token = await accessToken();
  await upsert(token, "loyaltyClass", {
    id: classId(),
    issuerName: BRAND_NAME,
    programName: "Lealtad",
    programLogo: {
      sourceUri: { uri: `${appUrl}/brand/tm-logo.png` },
      contentDescription: { defaultValue: { language: "es", value: BRAND_NAME } },
    },
    hexBackgroundColor: "#231c16",
    countryCode: "MX",
    reviewStatus: "UNDER_REVIEW",
  } as { id: string });
  await upsert(token, "loyaltyObject", {
    id: objectId(customer.card_token),
    classId: classId(),
    accountName: customer.name,
    accountId: customer.card_token.slice(-6).toUpperCase(),
    barcode: { type: "QR_CODE", value: cardUrl },
    ...balance(customer),
  } as { id: string });

  const jwt = signJwt({
    iss: googleWallet.clientEmail,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [],
    payload: {
      loyaltyObjects: [{ id: objectId(customer.card_token), classId: classId() }],
    },
  });
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/**
 * Pone al día las tarjetas de los clientes que acaban de cambiar.
 *
 * Busca por `updated_at` en vez de recibir al cliente porque los puntos se
 * mueven desde muchos lados (cobro, canje, cancelar, editar o borrar un
 * ticket) y varios lo hacen dentro de Postgres. Nunca lanza.
 */
export async function syncGoogleWallet(): Promise<void> {
  if (!googleWallet.ok || !isSupabaseConfigured()) return;
  try {
    const { data, error } = await db()
      .from("customers")
      .select("name, points, card_token, active")
      .gt("updated_at", new Date(Date.now() - 2 * 60_000).toISOString());
    if (error) throw new Error(error.message);
    if (!data.length) return;

    const token = await accessToken();
    await Promise.all(
      data.map(async (customer) => {
        const response = await call(
          token,
          "PATCH",
          `loyaltyObject/${objectId(customer.card_token)}`,
          { ...balance(customer), notifyPreference: "NOTIFY_ON_UPDATE" },
        );
        // 404: ese cliente no ha guardado su tarjeta en Google Wallet.
        if (!response.ok && response.status !== 404) {
          console.error("Google Wallet, puntos:", response.status, await response.text());
        }
      }),
    );
  } catch (error) {
    console.error("Google Wallet, sincronización:", error);
  }
}
