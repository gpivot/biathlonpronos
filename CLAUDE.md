# Biathlonpronos — contexte pour Claude Code

Ce projet a été initié dans une conversation Cowork avec Guillaume (g.pivot@teasermedias.com),
puis développé en grande partie dans Claude Code. Lis ce fichier et le dossier `docs/` avant toute
intervention : ils remplacent les conversations d'origine, qui ne sont pas accessibles.

## En une phrase

Biathlonpronos est un jeu de pronostics sur les courses de biathlon (saison 2026-27), construit
en indépendant de [base44](https://base44.com) (contrairement à l'app sœur cyclisme de Guillaume,
[VéloPronos](https://velopronos.fr), qui elle tourne sur base44), dans le but d'obtenir une base de
code propre et pérenne. Stack : Next.js 14 (App Router) + TypeScript + Tailwind + Supabase +
next-intl (FR/EN, autres langues prévues).

## À lire dans l'ordre

1. `docs/architecture-technique.md` — **le document vivant** : modèle de données, moteur de
   scoring, décisions d'interprétation du règlement (marquées « à confirmer » quand Guillaume ne
   les a pas validées), état d'avancement et prochaines étapes. Commence ici.
2. `docs/reglement.md` — le règlement complet du jeu (barèmes, bonus, cartes). Référence pour
   tout ce qui touche au scoring.
3. `docs/cahier-des-charges.md` — décisions produit actées (périmètre, identité, calendrier).
4. `docs/etude-ux-velopronos.md` — UX de VéloPronos, dont Biathlonpronos reprend les patterns
   (la navigation basse a depuis évolué, voir architecture-technique.md).
5. `README.md` — installation, structure du code, limites connues.

## État du projet

Le projet est installé, compile et tourne. Moteur de scoring, back-office `/admin`, pronostics
(individuel + relais), cartes bonus, globes de saison, Pépite, classements, ligues,
import CSV des cotes et du calendrier : tout est implémenté et testé (voir
`docs/architecture-technique.md` pour le détail et les points laissés en suspens, dont Chat Noir,
OAuth Google/Apple, publicité/RGPD). La refonte UI (dashboard d'accueil, navigation basse à
6 entrées, Calendrier en accordéon) se fait page par page avec Guillaume.

## Mise en route sur une nouvelle machine

1. `npm install`
2. Copier `.env.example` en `.env.local` et renseigner les clés Supabase (Project Settings >
   API). **Ce fichier n'est jamais versionné** : Guillaume doit le recréer à la main.
3. `npm run dev` puis http://localhost:3000. `npm test` (Vitest) et `npx tsc --noEmit` doivent
   rester verts.
4. La base Supabase est unique et partagée entre toutes les machines. Les migrations
   (`supabase/migrations/`) jusqu'à 0028 sont déjà appliquées ; 0029 à 0031 (Fête nationale, jokers, parcours d'invité) et 0032 (avis de la course) sont à coller à la fusion de leur PR ; 0033 (questions bonus) à coller avant la fusion de sa PR ; 0034 (notifications, voir `docs/notifications.md`) à coller avant la fusion de sa PR ; 0035 (Pépite cachée) à coller avant la fusion de sa PR ; 0036 (suppression des biathlètes grillés et de la carte Fondue) à coller avant la fusion de sa PR ; 0037 (messagerie « Suggérer une modification ») à coller avant la fusion de sa PR ; 0038 (picto de profil) à coller avant la fusion de sa PR ; 0039 puis 0040 (cartes Fusée, Gâchette, Talent et réglages des cartes ; 0039 à exécuter seule) à coller avant la fusion de leur PR ; 0041 (étapes « Autre (×0) » hors classement) à coller avant la fusion de sa PR ; 0042 (mention d'étape, ex. « Pré-saison ») à coller avant la fusion de sa PR ; 0043 (listes de départ provisoires du lundi 17 h) à coller avant la fusion de sa PR ; 0044 (ouverture des pronos forcée par étape) à coller avant la fusion de sa PR ; 0045 (invité « e-mail seulement ») à coller avant la fusion de sa PR ; 0046 (Pépite cachée et équipe favorite modifiables jusqu'à la 1re course de Coupe du Monde) à coller avant la fusion de sa PR ; 0047 (ouverture des pronos de saison jusqu'à la 1re course pronostiquée, au plus tard le Grand-Bornand) à coller avant la fusion de sa PR ; 0048 (pronos de saison des invités devenus joueurs) à coller avant la fusion de sa PR ; 0049 (notification « choix pas au départ ») à coller avant la fusion de sa PR ; 0050 (pronos de saison des autres visibles seulement à leur fermeture, Grand-Bornand) à coller avant la fusion de sa PR ; 0051 (pronos de saison d'un joueur visibles dès que les siens sont fermés) à coller avant la fusion de sa PR ; 0052 (relayeurs dans la liste de départ des relais) à coller avant la fusion de sa PR ; 0053 (index pour l'afflux après une notification de résultats) à coller avant la fusion de sa PR ; 0054 (questions live programmées, tâche pg_cron chaque minute) à coller avant la fusion de sa PR ; 0055 (cote poursuite recalculée rangée à part, cotes de base remises) à coller avant la fusion de sa PR ; 0056 (ligue avec une étape de départ, Grand Bornand 2K26) à coller avant la fusion de sa PR ; 0057 (date du choix de la Pépite, pas de points rétroactifs) à coller avant la fusion de sa PR ; 0058 (bonus ×2 : bonus Top 3/5/10 et Prono parfait doublés, rattrapage des courses notées) à coller juste après la fusion de sa PR ; 0059 (joueurs par sport, préparation multi-sport) à coller avant la fusion de sa PR ; 0060 (compartiment vélo, schéma `velo`) ; 0061 (compartiment tennis, schéma `tennis`, voir `docs/tennis/architecture.md`) ; 0062 (tâche pg_cron « automatisation-ibu », listes de départ et résultats IBU automatiques) à coller juste après la fusion de sa PR ; 0063 (compartiment F1, schéma `f1`, voir `docs/f1/architecture.md`) ;  0064 (compartiment rugby, schéma `rugby`, voir `docs/rugby/architecture.md`) : 0060, 0061, 0063 et 0064 à coller avant la fusion de la PR 95 (multi-sport, réservé aux admins sur le vrai site jusqu'à son ouverture), avec les schémas `velo`, `tennis`, `f1`, `rugby` ajoutés aux « Exposed schemas » de Supabase ; toute nouvelle migration se
   colle dans l'éditeur SQL de Supabase par Guillaume (Claude ne peut pas exécuter de DDL).

## Façons de travailler avec Guillaume

- Il communique en français ; réponses courtes, concrètes.
- Quand une règle du jeu est ambiguë, faire un choix pragmatique **et le consigner dans
  `docs/architecture-technique.md`** avec la mention « à confirmer » : Guillaume relit ces points
  et les corrige (c'est arrivé plusieurs fois, ex. le 10/10 avec choix de carte par le joueur, la
  Pépite comme pronostic caché).
- Vérifier chaque changement : `npx tsc --noEmit`, `npm test`, et pour l'UI un contrôle dans le
  navigateur. Ne pas importer de données réelles (calendrier, cotes) à sa place s'il a dit vouloir
  le faire lui-même.
- Synchronisation entre ses deux ordinateurs via GitHub (`gpivot/biathlonpronos`) : ne pas
  pousser sans demande ; lui rappeler de `pull` avant de commencer et de `push` en finissant.

## Identité graphique

Une planche d'identité (palette, typographie, logo) et des maquettes ont été produites dans un
canevas de design séparé pendant la conversation Cowork. Les tokens de couleur sont dans
`tailwind.config.ts`.
