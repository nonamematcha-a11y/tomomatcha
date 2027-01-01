import { NextResponse } from "next/server";
import { applePass, appleWalletReady } from "@/lib/apple-wallet";
import { CUSTOMER, GOAL, REWARD, demoToken, demoUrl, readStamps } from "@/lib/wallet-demo";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!appleWalletReady() || !demoToken() || (await params).token !== demoToken()) {
    return new NextResponse("No encontrado.", { status: 404 });
  }
  try {
    const pass = await applePass({
      serial: `demo-${demoToken()}`,
      customer: CUSTOMER,
      stamps: (await readStamps()) ?? 0,
      goal: GOAL,
      reward: REWARD,
      qr: demoUrl(),
    });
    return new NextResponse(new Uint8Array(pass), {
      headers: {
        "Content-Type": "application/vnd.apple.pkpass",
        "Content-Disposition": 'attachment; filename="tomomatcha.pkpass"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Demo, Apple:", error);
    return NextResponse.redirect(`${demoUrl()}?error=1`);
  }
}
