import "server-only";

import { createSign } from "node:crypto";
import { appUrl, googleWallet } from "./env";
import { BRANCH_LOCATION, BRAND_NAME } from "./branch";
import type { StampCard } from "./card";
import { cardFace, THEMES, type CardDesign } from "./card-design";
import { STAMP_GOAL, stampTerms } from "./types";

/* ============================================================================
 * Tarjeta de lealtad en Google Wallet.
 *
 * La tarjeta del teléfono es una copia: los sellos se cuentan en la base y
 * aquí sólo se reflejan. Por eso nada de esto puede frenar una venta; si Google
 * no responde se anota en el registro y la tarjeta se pone al día con el
 * siguiente movimiento del cliente.
 *
 * Cada sucursal usa su propia clase (GOOGLE_WALLET_CLASS) porque cada una tiene
 * su base y sus clientes, aunque compartan la misma cuenta de emisor.
 *
 * El QR trae la misma dirección que la tarjeta web, así que la caja lo lee con
 * el escáner de siempre.
 * ========================================================================== */

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function signJwt(claims: object): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  const signature = createSign("RSA-SHA256")
    .update(body)
    .sign(googleWallet.privateKey!, "base64url");
  return `${body}.${signature}`;
}

async function accessToken(): Promise<string> {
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

function call(token: string, method: string, path: string, body: object) {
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
const objectId = (cardToken: string) => `${classId()}-${cardToken}`;

const image = (file: string, alt: string) => ({
  sourceUri: { uri: `${appUrl}${file}` },
  contentDescription: { defaultValue: { language: "es", value: alt } },
});

const stampFields = (card: StampCard) => {
  const face = cardFace(card);
  const sellos = `${face.shown} de ${STAMP_GOAL}`;
  const premio = face.won ? "¡Listo para canjear!" : card.design.rewardText;
  return {
    loyaltyPoints: { label: "Sellos", balance: { string: sellos } },
    secondaryLoyaltyPoints: { label: "Premio", balance: { string: premio } },
    // La fila bajo la imagen se arma con estos: muestran su título, los puntos no.
    textModulesData: [
      ...(face.firstName ? [{ id: "cliente", header: "Cliente", body: face.firstName }] : []),
      { id: "sellos", header: "Sellos", body: sellos },
      { id: "premio", header: "Premio", body: premio },
    ],
    heroImage: image(face.art, "Tus sellos"),
  };
};

/** Un dato de la fila bajo la imagen. */
const item = (id: string) => ({
  firstValue: { fields: [{ fieldPath: `object.textModulesData['${id}']` }] },
});

/** La clase es una por sucursal: basta con dejarla al día una vez por arranque y diseño. */
let classReady: Promise<void> | null = null;
let classDesign = "";
function ensureClass(design: CardDesign): Promise<void> {
  const key = JSON.stringify(design);
  if (key !== classDesign) classReady = null;
  classDesign = key;
  classReady ??= accessToken()
    .then((token) =>
      upsert(token, "loyaltyClass", {
        id: classId(),
        issuerName: BRAND_NAME,
        programName: BRAND_NAME,
        programLogo: image("/wallet/logo.png", BRAND_NAME),
        wideProgramLogo: image(`/wallet/${design.theme}/google-logo.png`, BRAND_NAME),
        hexBackgroundColor: THEMES[design.theme].background,
        imageModulesData: [{ id: "bastion", mainImage: image(`/wallet/${design.theme}/bastion.png`, "Hecho por Bastión") }],
        classTemplateInfo: {
          cardTemplateOverride: {
            cardRowTemplateInfos: [
              {
                threeItems: {
                  startItem: item("cliente"),
                  middleItem: item("sellos"),
                  endItem: item("premio"),
                },
              },
            ],
          },
          cardBarcodeSectionDetails: {
            firstBottomDetail: {
              fieldSelector: {
                fields: [{ fieldPath: "class.imageModulesData['bastion'].mainImage" }],
              },
            },
          },
        },
        countryCode: "MX",
        ...(BRANCH_LOCATION ? { merchantLocations: [BRANCH_LOCATION] } : {}),
        reviewStatus: "UNDER_REVIEW",
        textModulesData: [
          {
            id: "terminos",
            header: "Cómo funciona",
            body: stampTerms(design),
          },
        ],
      } as { id: string }),
    )
    .catch((error) => {
      classReady = null;
      throw error;
    });
  return classReady;
}

/**
 * Enlace para guardar la tarjeta.
 *
 * La tarjeta va completa dentro del enlace firmado: Google la crea sólo si el
 * cliente la guarda, así que abrir el enlace mil veces no crea mil tarjetas.
 */
export async function googleWalletSaveUrl(card: StampCard, cardUrl: string): Promise<string> {
  await ensureClass(card.design);
  const jwt = signJwt({
    iss: googleWallet.clientEmail,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [],
    payload: {
      loyaltyObjects: [
        {
          id: objectId(card.token),
          classId: classId(),
          state: "ACTIVE",
          accountId: card.token.slice(-4).toUpperCase(),
          ...(card.name ? { accountName: card.name } : {}),
          barcode: { type: "QR_CODE", value: cardUrl },
          ...stampFields(card),
        },
      ],
    },
  });
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/** Cambia los sellos de las tarjetas ya guardadas y le avisa a cada cliente. */
export async function pushGoogleWallet(cards: (StampCard & { active: boolean })[]): Promise<void> {
  if (!cards.length) return;
  await ensureClass(cards[0]!.design);
  const token = await accessToken();
  await Promise.all(
    cards.map(async (card) => {
      const response = await call(token, "PATCH", `loyaltyObject/${objectId(card.token)}`, {
        state: card.active ? "ACTIVE" : "INACTIVE",
        ...(card.name ? { accountName: card.name } : {}),
        ...stampFields(card),
        notifyPreference: "NOTIFY_ON_UPDATE",
      });
      // 404: ese cliente no ha guardado su tarjeta en Google Wallet.
      if (!response.ok && response.status !== 404) {
        console.error("Google Wallet, sellos:", response.status, await response.text());
      }
    }),
  );
}
