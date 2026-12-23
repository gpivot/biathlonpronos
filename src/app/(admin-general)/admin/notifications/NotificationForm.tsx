"use client";

import { useState, useTransition } from "react";
import { ADMIN_SECTIONS } from "@/config/adminNav";
import type { Sport } from "@/config/sport";
import type { NewsAudience } from "@/lib/notifications/audience";
import { countRecipients, sendNotification, type SendNotificationResult } from "./actions";

const inputClass = "rounded-lg border border-border bg-bg px-3 py-2 text-sm";

export function NotificationForm({ sports }: { sports: Sport[] }) {
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/");
  const [push, setPush] = useState(true);
  const [email, setEmail] = useState(false);
  const [result, setResult] = useState<SendNotificationResult | null>(null);

  const [selected, setSelected] = useState<Sport[]>([]);
  const [everyone, setEveryone] = useState(false);

  const audience: NewsAudience | null = everyone ? { type: "all" } : selected.length > 0 ? { type: "sports", sports: selected } : null;
  const audienceLabel = everyone
    ? "à TOUS les joueurs, tous sports confondus"
    : `aux joueurs classés en ${selected.map((s) => ADMIN_SECTIONS[s].label).join(", ")}`;

  const send = (target: NewsAudience) => {
    setResult(null);
    startTransition(async () => {
      if (target.type !== "me") {
        const count = await countRecipients(target);
        if (!count.ok) return setResult(count);
        const channels = [push && `${count.push} joueur(s) sur l'appli`, email && `${count.email} joueur(s) par e-mail`].filter(Boolean);
        if (!window.confirm(`Envoyer ${audienceLabel} ?\n\n${channels.join(" et ") || "Aucun canal coché"}.`)) return;
      }
      setResult(await sendNotification({ title, body, url, audience: target, channels: { push, email } }));
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Pour qui ?</legend>
        <div className="flex flex-wrap gap-2 text-sm">
          {sports.map((sport) => {
            const checked = !everyone && selected.includes(sport);
            return (
              <label
                key={sport}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                  checked ? "border-ice bg-ice-soft font-semibold text-ice" : "border-border"
                } ${everyone ? "opacity-50" : "cursor-pointer"}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={everyone}
                  onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, sport] : prev.filter((s) => s !== sport)))}
                />
                {ADMIN_SECTIONS[sport].label}
              </label>
            );
          })}
        </div>
        <span className="text-xs text-text-dim">Seuls les joueurs qui figurent dans le classement des sports cochés la reçoivent.</span>
        <label
          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
            everyone ? "border-gold bg-gold-soft font-semibold text-gold" : "border-border"
          }`}
        >
          <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
          Notification globale : tous les joueurs, quel que soit leur sport
        </label>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Titre
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Texte
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} className={inputClass} />
        <span className="text-xs font-normal text-text-dim">
          {body.length} caractère(s) · 400 maximum pour une notification de l&apos;appli, plus long possible par e-mail
        </span>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Page ouverte au clic
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/courses" className={inputClass} />
      </label>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} />
          📱 Appli
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />
          ✉️ E-mail (joueurs qui ont accepté les nouvelles du jeu)
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => send({ type: "me" })}
          className="rounded-lg border border-ice px-4 py-2 text-sm font-semibold text-ice disabled:opacity-60"
        >
          Moi seulement (test)
        </button>
        <button
          type="button"
          disabled={pending || !audience}
          onClick={() => audience && send(audience)}
          className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice disabled:opacity-60"
        >
          {everyone ? "Envoyer à tous les joueurs" : "Envoyer aux sports cochés"}
        </button>
      </div>
      {pending && <p className="text-sm text-text-dim">Envoi…</p>}
      {result?.ok === false && <p className="text-sm text-red">{result.error}</p>}
      {result?.ok && (
        <div className="flex flex-col gap-1 text-sm text-text-dim">
          {result.report && (
            <p>
              {result.report.devices === 0
                ? "Appli : aucun téléphone à notifier."
                : `Appli : envoyée à ${result.report.sent} téléphone(s) sur ${result.report.devices}${
                    result.report.removed > 0 ? `, ${result.report.removed} appli(s) désinstallée(s) retirée(s)` : ""
                  }.`}
            </p>
          )}
          {result.report?.errors?.map((error) => (
            <p key={error} className="text-red">
              Erreur Firebase : {error}
            </p>
          ))}
          {result.email && (
            <p>
              {result.email.recipients === 0
                ? "E-mail : aucun de ces joueurs n'a accepté les nouvelles du jeu par e-mail."
                : `E-mail : ${result.email.sent} envoyé(s) sur ${result.email.recipients}.`}
            </p>
          )}
          {result.notes.map((note) => (
            <p key={note} className="text-gold">
              {note}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
