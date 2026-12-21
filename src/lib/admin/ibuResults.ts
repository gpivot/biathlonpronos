import { normalizeLabel, toCsv } from "./csv";
import { ATHLETE_RESULTS_HEADERS, NATION_RESULTS_HEADERS } from "./resultsCsv";
import { fuseeGachetteEligibility } from "../scoring/fuseeGachette";
import { formatShootings, parseShootings, shootingCount, totalMisses } from "../shootings";

/**
 * Résultats officiels lus dans le datacenter de l'IBU (biathlonresults.com, API JSON publique
 * utilisée par leur propre site). Le résultat est converti au format du CSV de résultats, pour
 * passer par le même chemin que l'import : le tableau est pré-rempli, l'admin relit et valide.
 */
const IBU_API = "https://biathlonresults.com/modules/sportapi/api";

export interface IbuEvent {
  EventId: string;
  StartDate: string;
  EndDate: string;
  Organizer?: string;
  ShortDescription?: string;
}

export interface IbuCompetition {
  RaceId: string;
  StartTime: string;
  catId?: string; // SW (femmes), SM (hommes), MX (mixte)
  DisciplineId?: string; // SP, PU, IN, MS, RL, SR
  ShortDescription?: string;
}

export interface IbuResultRow {
  Rank?: string | number | null;
  IRM?: string | null;
  IsTeam?: boolean;
  Leg?: number | null;
  Nat?: string;
  FamilyName?: string;
  GivenName?: string;
  Name?: string;
  Behind?: string | null;
  ShootingTotal?: string | number | null;
  /** Fautes tir par tir : « 0+1+0+2 » (individuel), « 0+1 1+3 » (relais : péna + pioche par tir). */
  Shootings?: string | null;
  IBUId?: string;
  /** Liste de départ : place dans l'ordre de départ et dossard. */
  StartOrder?: string | number | null;
  Bib?: string | number | null;
}

/** Saison « 2026-27 » → identifiant IBU « 2627 ». */
export function ibuSeasonId(label: string): string | null {
  const m = label.match(/(\d{2})(\d{2})\D+(\d{2,4})/);
  if (!m) return null;
  return `${m[2]}${m[3].slice(-2)}`;
}

/**
 * Saison IBU d'après la date de l'étape (une saison va de juillet à juin) : « 2025-11-29 » → « 2526 ».
 * Plus fiable que le label, une étape pouvant être rangée dans une autre saison du jeu (tests, reprise
 * d'un calendrier passé).
 */
export function ibuSeasonIdForDate(isoDate: string): string | null {
  const m = isoDate.match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const start = Number(m[2]) >= 7 ? Number(m[1]) : Number(m[1]) - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}

const DISCIPLINE_BY_FORMAT: Record<string, string> = {
  sprint: "SP",
  poursuite: "PU",
  individuel: "IN",
  mass_start: "MS",
  relais_h: "RL",
  relais_f: "RL",
  relais_mixte: "RL",
  relais_mixte_simple: "SR",
};

function categoryFor(format: string, sex: string | null): string {
  if (format === "relais_mixte" || format === "relais_mixte_simple") return "MX";
  if (format === "relais_f" || sex === "F") return "SW";
  return "SM";
}

const DAY = 24 * 3600 * 1000;

/** Événement IBU qui recouvre les dates de l'étape (le lieu sert à départager). */
export function pickEvent(events: IbuEvent[], stage: { location: string; starts_on: string; ends_on: string }): IbuEvent | null {
  const start = new Date(`${stage.starts_on}T00:00:00Z`).getTime();
  const end = new Date(`${stage.ends_on}T23:59:59Z`).getTime();
  const overlapping = events.filter(
    (e) => new Date(e.StartDate).getTime() <= end + DAY && new Date(e.EndDate).getTime() >= start - DAY
  );
  // L'IBU écrit « Oestersund » : on compare aussi la forme translittérée (ö → oe).
  const locations = [normalizeLabel(stage.location), normalizeLabel(stage.location.toLowerCase().replace(/[äöü]/g, (c) => `${c}e`))];
  return (
    overlapping.find((e) => {
      const label = normalizeLabel(`${e.Organizer ?? ""} ${e.ShortDescription ?? ""}`);
      return locations.some((l) => label.includes(l));
    }) ??
    (overlapping.length === 1 ? overlapping[0] : null)
  );
}

/** Course IBU de même format et même catégorie, la plus proche de l'heure de départ (même jour). */
export function pickCompetition(
  competitions: IbuCompetition[],
  race: { format: string; sex: string | null; locks_at: string }
): IbuCompetition | null {
  const discipline = DISCIPLINE_BY_FORMAT[race.format];
  const category = categoryFor(race.format, race.sex);
  const target = new Date(race.locks_at).getTime();
  const candidates = competitions
    .filter((c) => c.DisciplineId === discipline && c.catId === category)
    .map((c) => ({ c, gap: Math.abs(new Date(c.StartTime).getTime() - target) }))
    .filter(({ gap }) => gap < DAY)
    .sort((a, b) => a.gap - b.gap);
  return candidates[0]?.c ?? null;
}

/**
 * Classement IBU → CSV de résultats. Tirs = fautes tir par tir, et leur somme en Tours de péna
 * (nombre de fautes au tir, compté à la course « Tour de péna ») ; Gâchette = 0 faute au tir ;
 * Rang ski = rang au temps de ski (`skiRankByIbuId`, lu dans l'analyse « temps de course » quand
 * elle est disponible ; seul le top 3 compte pour la carte Fusée). Une chaîne seule = l'IBUId du
 * meilleur temps (rang 1). `format` : format de la course, pour le nombre de tirs (2 ou 4).
 */
export function ibuResultsToCsv(
  mode: "athlete" | "nation",
  rows: IbuResultRow[],
  skiRankByIbuId?: Map<string, number> | string | null,
  format?: string
): string {
  const skiRanks =
    typeof skiRankByIbuId === "string" ? new Map([[skiRankByIbuId, 1]]) : skiRankByIbuId ?? new Map<string, number>();
  const count = format ? shootingCount(format) : undefined;
  const ranked = rows.filter((r) => {
    const rank = Number(r.Rank);
    if (!Number.isInteger(rank) || rank < 1 || r.IRM) return false;
    // Relais : seule la ligne de l'équipe compte, pas celles des relayeurs.
    return mode === "nation" ? r.IsTeam !== false && !r.Leg : true;
  });

  if (mode === "nation") {
    // Fautes de l'équipe : celles de sa ligne, à défaut la somme de ses relayeurs, tir par tir.
    const legsByNation = new Map<string, number[][]>();
    for (const r of rows) {
      const shots = r.Leg ? parseShootings(r.Shootings, count) : null;
      if (shots && r.Nat) legsByNation.set(r.Nat, [...(legsByNation.get(r.Nat) ?? []), shots]);
    }
    const teamShootings = (r: IbuResultRow) => {
      const own = parseShootings(r.Shootings, count);
      if (own) return own;
      const legs = legsByNation.get(r.Nat ?? "") ?? [];
      if (legs.length === 0 || legs.some((l) => l.length !== legs[0].length)) return null;
      return legs[0].map((_, i) => legs.reduce((sum, l) => sum + l[i], 0));
    };
    return toCsv(NATION_RESULTS_HEADERS, ranked.map((r) => [Number(r.Rank), r.Nat, formatShootings(teamShootings(r))]));
  }
  return toCsv(
    ATHLETE_RESULTS_HEADERS,
    ranked.map((r) => {
      const shots = parseShootings(r.Shootings, count);
      const total = r.ShootingTotal == null || r.ShootingTotal === "" ? NaN : Number(r.ShootingTotal);
      const misses = Number.isInteger(total) ? total : totalMisses(shots);
      return [
        Number(r.Rank),
        r.FamilyName ?? r.Name ?? "",
        r.GivenName ?? "",
        r.Nat,
        Number(r.Rank) === 1 ? "0" : (r.Behind ?? ""),
        formatShootings(shots),
        misses ?? "",
        (r.IBUId && skiRanks.get(r.IBUId)) || "",
        misses === 0 ? "oui" : "",
      ];
    })
  );
}

const IBU_TIMEOUT_MS = 10_000;

async function getJson<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${IBU_API}/${path}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(IBU_TIMEOUT_MS),
    });
  } catch {
    throw new Error("Le site de résultats de l'IBU ne répond pas : réessaie dans quelques minutes.");
  }
  if (!response.ok) throw new Error(`IBU : réponse ${response.status} pour ${path}`);
  return response.json() as Promise<T>;
}

/* ───────────── Repli : pages publiques de biathlonworld.com ───────────── */

/**
 * Depuis novembre 2026, l'API biathlonresults.com répond 401 (accès fermé). Le site officiel
 * biathlonworld.com (Next.js) embarque les mêmes données, au même format, dans le JSON
 * `__NEXT_DATA__` de ses pages : calendrier (étapes et courses de l'étape en cours), liste de
 * départ (`/startlist/<RaceId>`) et résultats (`/results/<RaceId>`). On s'y rabat quand l'API échoue.
 */
const IBU_SITE = "https://www.biathlonworld.com";

/** Partie pure (testée) : `pageProps` du JSON `__NEXT_DATA__` d'une page HTML Next.js. */
export function extractNextPageProps(html: string): Record<string, any> | null {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1])?.props?.pageProps ?? null;
  } catch {
    return null;
  }
}

async function getSitePage(path: string): Promise<Record<string, any>> {
  let response: Response;
  try {
    response = await fetch(`${IBU_SITE}${path}`, {
      cache: "no-store",
      headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (compatible; BiathlonPronos)" },
      signal: AbortSignal.timeout(IBU_TIMEOUT_MS),
    });
  } catch {
    throw new Error("Le site biathlonworld.com ne répond pas : réessaie dans quelques minutes.");
  }
  if (!response.ok) throw new Error(`biathlonworld.com : réponse ${response.status} pour ${path}`);
  const props = extractNextPageProps(await response.text());
  if (!props) throw new Error(`biathlonworld.com : page ${path} illisible (format du site changé ?).`);
  return props;
}

type IbuRacePage = {
  Results?: IbuResultRow[];
  IsResult?: boolean;
  /** Statut de la course : 1 « Scheduled »… 11 « Final » (vérifié sur Le Grand-Bornand 2026-27). */
  Competition?: IbuCompetition & { ShortDescription?: string; StatusId?: number | null; StatusText?: string | null; IsLive?: boolean | null };
};

/**
 * Partie pure (testée) : le classement est-il définitif ? Pendant la course, la même page donne
 * un classement provisoire (live) : la notation automatique attend le statut « Final ».
 */
export function isIbuResultFinal(page: Pick<IbuRacePage, "IsResult" | "Competition">): boolean {
  const c = page.Competition;
  if (!c || c.IsLive) return false;
  const text = (c.StatusText ?? "").toLowerCase();
  if (text.includes("unofficial") || text.includes("provisional")) return false;
  return text.includes("final") || text.includes("official") || (c.StatusId ?? 0) >= 11;
}

/** Course IBU (liste de départ ou résultats) : API, à défaut la page biathlonworld.com. */
async function getRacePage(raceId: string, kind: "startlist" | "results"): Promise<IbuRacePage> {
  try {
    return await getJson<IbuRacePage>(`Results?RaceId=${encodeURIComponent(raceId)}`);
  } catch (apiError) {
    try {
      const props = await getSitePage(`/${kind}/${encodeURIComponent(raceId)}`);
      return (props.startlistInitialState ?? props.resultsInitialState ?? {}) as IbuRacePage;
    } catch {
      throw apiError;
    }
  }
}

/** Partie pure (testée) : identifiant IBU déduit de l'étape, ex. BT2627SWRLCP01 + SM + IN. */
export function guessRaceId(eventId: string, race: { format: string; sex: string | null }): string | null {
  const discipline = DISCIPLINE_BY_FORMAT[race.format];
  return discipline ? `${eventId}${categoryFor(race.format, race.sex)}${discipline}` : null;
}

/** Repli sans API : étape lue dans le calendrier biathlonworld.com, course retrouvée par son identifiant. */
async function findIbuRaceOnSite({ stage, race }: IbuRaceLookup): Promise<{ raceId: string; description: string }> {
  const calendar = await getSitePage("/calendar");
  const events = (calendar.eventInitialState?.events ?? []) as IbuEvent[];
  const event = pickEvent(events, stage);
  if (!event) throw new Error(`Aucune étape IBU trouvée pour ${stage.location} (${stage.starts_on}) dans le calendrier biathlonworld.com.`);

  let competitions: IbuCompetition[] =
    calendar.eventInitialState?.selectedEvent?.EventId === event.EventId ? calendar.competitionsInitialState ?? [] : [];
  if (!pickCompetition(competitions, race)) {
    const guess = guessRaceId(event.EventId, race);
    const page = guess ? await getSitePage(`/results/${guess}`).catch(() => null) : null;
    const competition = page?.resultsInitialState?.Competition as IbuCompetition | undefined;
    competitions = competition?.RaceId ? [competition] : [];
  }
  const competition = pickCompetition(competitions, race);
  if (!competition) throw new Error(`Course introuvable dans l'étape IBU ${event.EventId} : saisis son identifiant à la main.`);
  return {
    raceId: competition.RaceId,
    description: `${event.ShortDescription ?? event.EventId} — ${competition.ShortDescription ?? competition.RaceId}`,
  };
}

export interface IbuFetchResult {
  raceId: string;
  description: string;
  csv: string;
  warnings: string[];
  /** Classement définitif (statut IBU « Final ») : sert à la notation automatique. */
  final: boolean;
  /** Biathlètes classés (courses individuelles), pour créer ceux qui manquent au jeu. */
  athletes: { firstName: string; lastName: string; nation: string }[];
}

interface IbuRaceLookup {
  seasonLabel: string;
  stage: { location: string; starts_on: string; ends_on: string };
  race: { format: string; sex: string | null; locks_at: string };
  forcedRaceId?: string;
}

/** Identifiant IBU de la course : `forcedRaceId` s'il est fourni, sinon retrouvé par étape, format et heure. */
async function findIbuRace({ seasonLabel, stage, race, forcedRaceId }: IbuRaceLookup): Promise<{ raceId: string; description: string }> {
  const forced = forcedRaceId?.trim();
  if (forced) return { raceId: forced, description: forced };

  const seasonId = ibuSeasonIdForDate(stage.starts_on) ?? ibuSeasonId(seasonLabel);
  if (!seasonId) throw new Error(`Saison « ${seasonLabel} » : identifiant IBU introuvable.`);
  // Level 1 = Coupe du monde, Championnats du monde et JO compris.
  let events: IbuEvent[];
  try {
    events = await getJson<IbuEvent[]>(`Events?SeasonId=${seasonId}&Level=1`);
  } catch {
    // API fermée ou en panne : on passe par le calendrier du site officiel.
    return findIbuRaceOnSite({ seasonLabel, stage, race });
  }
  const event = pickEvent(events, stage);
  if (!event) throw new Error(`Aucune étape IBU trouvée pour ${stage.location} (${stage.starts_on}).`);

  const competitions = await getJson<IbuCompetition[]>(`Competitions?EventId=${encodeURIComponent(event.EventId)}`);
  const competition = pickCompetition(competitions, race);
  if (!competition) throw new Error(`Course introuvable dans l'étape IBU ${event.EventId} : saisis son identifiant à la main.`);
  return {
    raceId: competition.RaceId,
    description: `${event.ShortDescription ?? event.EventId} — ${competition.ShortDescription ?? competition.RaceId}`,
  };
}

/** Retrouve la course IBU (ou utilise `forcedRaceId`) et renvoie son classement au format CSV. */
export async function fetchIbuResults(params: IbuRaceLookup & { mode: "athlete" | "nation" }): Promise<IbuFetchResult> {
  const { race, mode, forcedRaceId } = params;
  const warnings: string[] = [];
  const { raceId, description: foundDescription } = await findIbuRace(params);
  let description = foundDescription;

  const data = await getRacePage(raceId, "results");
  const rows = data.Results ?? [];
  if (rows.length === 0) throw new Error(`Pas encore de résultats publiés par l'IBU pour ${raceId}.`);
  if (forcedRaceId) description = data.Competition?.ShortDescription ?? raceId;

  const skiRankByIbuId = new Map<string, number>();
  // Carte Fusée : top 3 du temps de ski, sur toutes les courses individuelles.
  if (mode === "athlete" && fuseeGachetteEligibility(race.format).fusee) {
    for (const [ibuId, rank] of await fetchSkiPodium(raceId)) skiRankByIbuId.set(ibuId, rank);
    if (skiRankByIbuId.size === 0) warnings.push("Temps de ski indisponible : saisis le rang ski (1, 2, 3) à la main.");
  }

  const athletes =
    mode === "athlete"
      ? rows
          .filter((r) => !r.IsTeam && !r.Leg && !r.IRM && Number.isInteger(Number(r.Rank)) && Number(r.Rank) >= 1)
          .map((r) => ({ firstName: r.GivenName ?? "", lastName: r.FamilyName ?? r.Name ?? "", nation: r.Nat ?? "" }))
      : [];
  return { raceId, description, csv: ibuResultsToCsv(mode, rows, skiRankByIbuId, race.format), warnings, final: isIbuResultFinal(data), athletes };
}

/**
 * Partie pure (testée) : top 3 du temps de ski (IBUId → rang) d'un classement « temps de ski ».
 * Ex aequo : tous comptés à la même place (règle de Guillaume du 21/12/2026).
 */
export function skiPodium(rows: IbuResultRow[]): Map<string, number> {
  const podium = new Map<string, number>();
  for (const r of rows) {
    const rank = Number(r.Rank);
    if (r.IBUId && !r.IRM && Number.isInteger(rank) && rank >= 1 && rank <= 3 && !podium.has(r.IBUId)) podium.set(r.IBUId, rank);
  }
  return podium;
}

/**
 * Carte Fusée : top 3 du temps de ski. API IBU (`AnalyticResults`, TypeId CRST), à défaut l'onglet
 * « Ski Time » de biathlonworld.com (`/results/<RaceId>/skiing`, même format que les résultats,
 * classé au temps de ski ; vérifié sur le sprint hommes du Grand-Bornand 2026-27). Vide si aucune
 * des deux n'est encore publiée : le rang ski reste à saisir à la main.
 */
async function fetchSkiPodium(raceId: string): Promise<Map<string, number>> {
  try {
    const analysis = await getJson<{ Results?: IbuResultRow[] }>(`AnalyticResults?RaceId=${encodeURIComponent(raceId)}&TypeId=CRST`);
    const podium = skiPodium(analysis.Results ?? []);
    if (podium.size > 0) return podium;
  } catch {
    // API fermée depuis novembre 2026 : repli sur le site.
  }
  try {
    const props = await getSitePage(`/results/${encodeURIComponent(raceId)}/skiing`);
    return skiPodium((props.resultsInitialState?.Results ?? []) as IbuResultRow[]);
  } catch {
    return new Map();
  }
}

export interface IbuStartEntry {
  position: number;
  bib: number | null;
  lastName: string;
  firstName: string;
  nation: string;
}

/**
 * Lignes IBU → liste de départ, dans l'ordre de départ (`StartOrder`, à défaut le dossard). La
 * même API sert la liste de départ avant la course et le classement après : les places de départ
 * restent dans les deux cas.
 */
export function ibuRowsToStartList(rows: IbuResultRow[]): IbuStartEntry[] {
  const toNumber = (v: string | number | null | undefined) => {
    const n = Number(v);
    return v == null || v === "" || !Number.isFinite(n) || n < 1 ? null : n;
  };
  return rows
    .filter((r) => !r.IsTeam && !r.Leg && (r.FamilyName || r.Name))
    .map((r) => ({ r, order: toNumber(r.StartOrder) ?? toNumber(r.Bib) }))
    .filter((x): x is { r: IbuResultRow; order: number } => x.order != null)
    .sort((a, b) => a.order - b.order)
    .map(({ r }, index) => ({
      position: index + 1,
      bib: toNumber(r.Bib),
      lastName: r.FamilyName ?? r.Name ?? "",
      firstName: r.GivenName ?? "",
      nation: r.Nat ?? "",
    }));
}

/** Liste de départ officielle publiée par l'IBU (poursuite, mass start). */
export async function fetchIbuStartList(params: IbuRaceLookup): Promise<{ raceId: string; description: string; entries: IbuStartEntry[] }> {
  const { raceId, description: foundDescription } = await findIbuRace(params);
  let description = foundDescription;
  const data = await getRacePage(raceId, "startlist");
  if (params.forcedRaceId) description = data.Competition?.ShortDescription ?? raceId;
  const entries = ibuRowsToStartList(data.Results ?? []);
  if (entries.length === 0) throw new Error(`L'IBU n'a pas encore publié la liste de départ de ${description}.`);
  return { raceId, description, entries };
}

/** Relayeur d'une nation, tel que publié dans la liste de départ IBU. */
export interface IbuRelayer {
  first_name: string;
  last_name: string;
}

export interface IbuStartNation {
  position: number;
  nation: string;
  /** Relayeurs dans l'ordre des relais, sans doublon (relais mixte simple : 2 noms pour 4 relais). */
  relayers: IbuRelayer[];
}

/**
 * Relais : lignes d'équipe de la liste de départ IBU → nations, dans l'ordre de départ (dossard),
 * avec leurs relayeurs (lignes `Leg` 1 à 4 de la même nation).
 */
export function ibuRowsToStartNations(rows: IbuResultRow[]): IbuStartNation[] {
  const toNumber = (v: string | number | null | undefined) => {
    const n = Number(v);
    return v == null || v === "" || !Number.isFinite(n) || n < 1 ? null : n;
  };
  const relayersByNation = new Map<string, { leg: number; key: string; relayer: IbuRelayer }[]>();
  for (const r of rows) {
    const leg = Number(r.Leg);
    if (r.IsTeam === true || !r.Nat || !Number.isFinite(leg) || leg < 1) continue;
    const last = (r.FamilyName ?? r.Name ?? "").trim();
    if (!last) continue;
    const first = (r.GivenName ?? "").trim();
    const list = relayersByNation.get(r.Nat) ?? [];
    list.push({ leg, key: r.IBUId || `${first} ${last}`, relayer: { first_name: first, last_name: last } });
    relayersByNation.set(r.Nat, list);
  }
  const relayersOf = (nation: string): IbuRelayer[] => {
    const seen = new Set<string>();
    return (relayersByNation.get(nation) ?? [])
      .sort((a, b) => a.leg - b.leg)
      .filter((x) => (seen.has(x.key) ? false : (seen.add(x.key), true)))
      .map((x) => x.relayer);
  };

  const teams = rows.filter((r) => r.IsTeam === true || (!r.Leg && !r.GivenName && !r.FamilyName));
  const seen = new Set<string>();
  return teams
    .map((r) => ({ nation: r.Nat ?? "", order: toNumber(r.StartOrder) ?? toNumber(r.Bib) ?? Infinity }))
    .filter((t) => t.nation)
    .sort((a, b) => a.order - b.order)
    .filter((t) => (seen.has(t.nation) ? false : (seen.add(t.nation), true)))
    .map((t, index) => ({ position: index + 1, nation: t.nation, relayers: relayersOf(t.nation) }));
}

/** Liste de départ officielle IBU d'un relais : les nations engagées et leurs relayeurs. */
export async function fetchIbuStartNations(params: IbuRaceLookup): Promise<{ raceId: string; description: string; nations: IbuStartNation[] }> {
  const { raceId, description: foundDescription } = await findIbuRace(params);
  let description = foundDescription;
  const data = await getRacePage(raceId, "startlist");
  if (params.forcedRaceId) description = data.Competition?.ShortDescription ?? raceId;
  const nations = ibuRowsToStartNations(data.Results ?? []);
  if (nations.length === 0) throw new Error(`L'IBU n'a pas encore publié la liste de départ de ${description}.`);
  return { raceId, description, nations };
}

/* ───────────── Classements généraux (Coupe du monde) ───────────── */

export interface IbuCup {
  CupId: string;
  Description?: string;
  Level?: number;
}

export interface IbuCupRow {
  Rank?: string | number | null;
  IBUId?: string;
  Name?: string;
  ShortName?: string;
  Nat?: string;
  Score?: string | number | null;
}

export type CupKind = "total" | "relay";

/**
 * Coupe IBU d'un classement général : identifiants du type « BT2627SWRLCP__SWTS » (général
 * femmes) ou « …__SMRL » (relais hommes). On cherche d'abord le suffixe, puis le libellé.
 * Hypothèse sur le format des identifiants, à vérifier sur l'API réelle (non joignable depuis
 * l'environnement de développement).
 */
export function pickCup(cups: IbuCup[], kind: CupKind, category: string): IbuCup | null {
  const suffixes =
    kind === "total" ? [`${category}TS`] : category === "MX" ? ["MXRL", "MXSR", "MXMR"] : [`${category}RL`];
  for (const suffix of suffixes) {
    const found = cups.find((c) => c.CupId.toUpperCase().endsWith(`__${suffix}`)) ?? cups.find((c) => c.CupId.toUpperCase().endsWith(suffix));
    if (found) return found;
  }
  const sexWord = category === "SW" ? "women" : category === "SM" ? "men" : "mixed";
  const wanted = kind === "total" ? /total|overall/i : /relay/i;
  return (
    cups.find((c) => {
      const label = c.Description ?? "";
      return wanted.test(label) && new RegExp(`\\b${sexWord}\\b`, "i").test(label) && !/nations?\s*cup/i.test(label);
    }) ?? null
  );
}

/** Lignes d'un classement général → dans l'ordre du classement, limité à `limit` places. */
export function cupRowsToRanking(rows: IbuCupRow[], limit?: number): { rank: number; name: string; nation: string }[] {
  const ranked = rows
    .map((r) => ({ rank: Number(r.Rank), name: (r.Name ?? r.ShortName ?? "").trim(), nation: (r.Nat ?? "").trim() }))
    .filter((r) => Number.isInteger(r.rank) && r.rank >= 1 && (r.name || r.nation))
    .sort((a, b) => a.rank - b.rank);
  // Ex aequo : on garde tous ceux qui partagent la dernière place retenue.
  if (limit == null || ranked.length <= limit) return ranked;
  const cutoff = ranked[limit - 1].rank;
  return ranked.filter((r) => r.rank <= cutoff);
}

/**
 * Classement général IBU (général individuel ou général des relais) de la saison de la date
 * donnée. null : pas encore de classement (tout début de saison, coupe pas encore créée ou vide),
 * l'appelant se rabat alors sur les cotes du jeu.
 */
export async function fetchIbuCupRanking(params: {
  date: string;
  kind: CupKind;
  category: "SW" | "SM" | "MX";
  limit?: number;
}): Promise<{ cupId: string; rows: { rank: number; name: string; nation: string }[] } | null> {
  const seasonId = ibuSeasonIdForDate(params.date);
  if (!seasonId) throw new Error(`Date ${params.date} : saison IBU introuvable.`);
  const cups = await getJson<IbuCup[]>(`Cups?SeasonId=${seasonId}`);
  const cup = pickCup(cups, params.kind, params.category);
  if (!cup) return null;
  const data = await getJson<{ Rows?: IbuCupRow[] }>(`CupResults?CupId=${encodeURIComponent(cup.CupId)}`);
  const rows = cupRowsToRanking(data.Rows ?? [], params.limit);
  return rows.length > 0 ? { cupId: cup.CupId, rows } : null;
}

/** Catégorie IBU d'une course (SW, SM, MX). */
export function ibuCategory(format: string, sex: string | null): "SW" | "SM" | "MX" {
  return categoryFor(format, sex) as "SW" | "SM" | "MX";
}
