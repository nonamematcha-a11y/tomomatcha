import { NextResponse } from "next/server";
import { googleWallet } from "@/lib/env";
import { demoToken, demoUrl, googleSaveUrl } from "@/lib/wallet-demo";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!googleWallet.ok || !demoToken() || (await params).token !== demoToken()) {
    return new NextResponse("No encontrado.", { status: 404 });
  }
  try {
    return NextResponse.redirect(await googleSaveUrl());
  } catch (error) {
    console.error("Demo, Google:", error);
    return NextResponse.redirect(`${demoUrl()}?error=1`);
  }
}
