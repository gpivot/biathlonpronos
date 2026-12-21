import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { runRaceAutomation } from "@/lib/admin/raceAutomation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Listes de départ et résultats IBU automatiques (src/lib/admin/raceAutomation.ts). Appelé toutes
 * les 5 minutes par la tâche pg_cron « automatisation-ibu » (migration 0062), seulement quand une
 * course est dans un créneau. Protégé par CRON_SECRET, comme /api/notifications/cron.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const report = await runRaceAutomation(createAdminClient(), new Date());
    return NextResponse.json({ ok: true, report });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "inconnue" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
