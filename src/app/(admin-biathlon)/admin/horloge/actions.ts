"use server";

import { cookies } from "next/headers";
import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_DATA_TAG } from "@/lib/publicCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { SIMULATED_CLOCK_COOKIE, parseClockOffset } from "@/lib/simulatedClock";
import { MULTISPORT_PREVIEW_COOKIE } from "@/config/sport";

async function getAdminUserId() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Non connecté");
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!profile?.is_admin) throw new Error("Réservé aux admins");
  return user.id;
}

/**
 * Enregistre le décalage dans le profil de l'admin : c'est lui que lit la
 * base (effective_now(), migration 0017) pour autoriser les pronos, et
 * getClock() pour l'affichage. Le cookie, lisible par le navigateur, ne sert
 * qu'au bandeau d'avertissement.
 */
async function storeOffset(userId: string, offset: number | null) {
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ simulated_clock_offset_ms: offset })
    .eq("id", userId);
  if (error) throw new Error(error.message);

  if (offset === null) {
    cookies().delete(SIMULATED_CLOCK_COOKIE);
  } else {
    cookies().set(SIMULATED_CLOCK_COOKIE, String(offset), {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 365 * 24 * 60 * 60,
    });
  }
  revalidatePath("/", "layout");
  revalidateTag(PUBLIC_DATA_TAG);
}

/** Règle l'horloge simulée sur `targetMs` (instant choisi, en ms epoch) ; la pendule continue d'avancer. */
export async function setSimulatedClock(targetMs: number) {
  const userId = await getAdminUserId();
  await storeOffset(userId, parseClockOffset(String(Math.round(targetMs - Date.now()))));
}

export async function resetSimulatedClock() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    await storeOffset(user.id, null);
  } else {
    cookies().delete(SIMULATED_CLOCK_COOKIE);
    revalidatePath("/", "layout");
    revalidateTag(PUBLIC_DATA_TAG);
  }
}

/**
 * Aperçu multi-sport (23/12/2026) : sur le vrai site, les autres sports restent cachés aux joueurs ;
 * ce cookie les ouvre pour l'admin qui l'active, sur ce navigateur seulement.
 */
export async function setMultiSportPreview(on: boolean) {
  await getAdminUserId();
  // "0" (et non une suppression) : l'accès automatique de /admin ne le rallume pas.
  cookies().set(MULTISPORT_PREVIEW_COOKIE, on ? "1" : "0", {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 24 * 60 * 60,
  });
  revalidatePath("/", "layout");
}
