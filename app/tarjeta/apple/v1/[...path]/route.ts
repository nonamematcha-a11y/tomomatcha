import {
  appleAuthorized,
  applePass,
  applePassType,
  appleWalletReady,
} from "@/lib/apple-wallet";
import { loadCard, originOf } from "@/lib/card";
import { CARD_TOKEN_RE } from "@/lib/card-token";
import { loyaltyDb } from "@/lib/supabase";

/* ============================================================================
 * Lo que el iPhone llama por su cuenta para mantener la tarjeta al día.
 *
 * Las direcciones y respuestas las define Apple (PassKit Web Service):
 *   POST   devices/<equipo>/registrations/<tipo>/<tarjeta>   guardó la tarjeta
 *   DELETE devices/<equipo>/registrations/<tipo>/<tarjeta>   la quitó
 *   GET    devices/<equipo>/registrations/<tipo>             ¿cuáles cambiaron?
 *   GET    passes/<tipo>/<tarjeta>                           dame la nueva
 *   POST   log                                               avisos de error
 * ========================================================================== */

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

const reply = (status: number) => new Response(null, { status });
const DEVICE_RE = /^[A-Za-z0-9_-]{8,128}$/;

/** Equipo y tarjeta de una dirección de registro, ya validados y autorizados. */
function registration(request: Request, path: string[]) {
  const [root, device, kind, type, card] = path;
  if (root !== "devices" || kind !== "registrations" || path.length !== 5) return 404;
  if (!appleWalletReady() || type !== applePassType() || !DEVICE_RE.test(device)) return 404;
  if (!CARD_TOKEN_RE.test(card) || !appleAuthorized(request, card)) return 401;
  return { device, card };
}

export async function POST(request: Request, { params }: Context) {
  const { path } = await params;
  if (path[0] === "log") {
    console.error("Apple Wallet, aviso del iPhone:", (await request.text()).slice(0, 2000));
    return reply(200);
  }
  const found = registration(request, path);
  if (typeof found === "number") return reply(found);

  const body = (await request.json().catch(() => null)) as { pushToken?: unknown } | null;
  const pushToken = body?.pushToken;
  if (typeof pushToken !== "string" || !/^[a-f0-9]{32,200}$/i.test(pushToken)) return reply(400);

  const { error } = await loyaltyDb()
    .from("apple_devices")
    .upsert({ device_id: found.device, card_token: found.card, push_token: pushToken });
  if (error) {
    console.error("Apple Wallet, registrar:", error.message);
    return reply(500);
  }
  return reply(201);
}

export async function DELETE(request: Request, { params }: Context) {
  const found = registration(request, (await params).path);
  if (typeof found === "number") return reply(found);
  const { error } = await loyaltyDb()
    .from("apple_devices")
    .delete()
    .eq("device_id", found.device)
    .eq("card_token", found.card);
  return reply(error ? 500 : 200);
}

export async function GET(request: Request, { params }: Context) {
  const { path } = await params;
  if (!appleWalletReady()) return reply(404);

  if (path[0] === "passes" && path.length === 3 && path[1] === applePassType()) {
    const token = path[2];
    if (!CARD_TOKEN_RE.test(token) || !appleAuthorized(request, token)) return reply(401);
    const card = await loadCard(token);
    return card ? applePass(card, originOf(request.headers)) : reply(404);
  }

  const [root, device, kind, type] = path;
  if (
    root !== "devices" || kind !== "registrations" || path.length !== 4 ||
    type !== applePassType() || !DEVICE_RE.test(device)
  ) {
    return reply(404);
  }
  // Se devuelven todas las del equipo, hayan cambiado o no: casi siempre es una
  // y volver a bajarla es más barato que llevar la cuenta de versiones.
  const { data, error } = await loyaltyDb()
    .from("apple_devices")
    .select("card_token")
    .eq("device_id", device);
  if (error) return reply(500);
  if (!data.length) return reply(204);
  return Response.json({
    serialNumbers: data.map((d) => d.card_token),
    lastUpdated: String(Date.now()),
  });
}
