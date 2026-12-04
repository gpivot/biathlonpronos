import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { pushDueLiveQuestions } from "@/lib/admin/liveQuestionPush";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Notification des questions live programmées (migration 0054). Appelé par la tâche pg_cron
 * « questions-live-programmees », chaque minute mais seulement quand une question vient de
 * s'ouvrir sans notification. Protégé par CRON_SECRET, comme /api/notifications/cron.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const report = await pushDueLiveQuestions(createAdminClient());
    return NextResponse.json({ ok: true, report });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "inconnue" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
