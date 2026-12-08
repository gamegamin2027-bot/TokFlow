import { NextResponse } from "next/server";
import { respond } from "@/lib/server/respond";
import { assertSameOrigin, endSession } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    await endSession();
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return respond(err);
  }
}
