"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { setMultiSportPreview } from "../horloge/actions";

/**
 * Vrai site (23/12/2026) : un admin qui ouvre le back-office reçoit automatiquement l'accès aux
 * autres sports (cookie d'aperçu), sans réglage. Désactivable dans /admin/horloge.
 */
export function MultiSportAutoPreview() {
  const router = useRouter();
  useEffect(() => {
    setMultiSportPreview(true).then(() => router.refresh());
  }, [router]);
  return null;
}
