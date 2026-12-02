import { NextResponse } from "next/server";
import { CARDS } from "@/lib/catalog";
import { hasKey, simplePrices } from "@/lib/coingecko/client";

// GET /api/prices -> live prices for the season's coin cards (long-tail pool cards excluded).
// Without a key the app keeps its mock ticker; see README "What's mocked".
export async function GET() {
  if (!hasKey()) return NextResponse.json({ live: false }, { status: 200 });
  const ids = CARDS.filter((c) => !c.pool && !c.id.startsWith("stock-")).map((c) => c.id);
  try {
    return NextResponse.json({ live: true, prices: await simplePrices(ids) });
  } catch (e) {
    return NextResponse.json({ live: false, error: String(e) }, { status: 502 });
  }
}
