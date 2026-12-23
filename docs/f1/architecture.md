# F1Pronos — architecture et points « à confirmer »

Univers F1 de LesBonsPronos, démarré le 21/12/2026 à partir de la demande de Guillaume : « un jeu
type biathlon » (3 pilotes par course, même barème), pole position à deviner, cote réajustée après
les qualifications, sprint au barème du relais biathlon (1 pilote, Top 5).

## Ce qui existe

- **Base** : migration `0063_compartiment_f1.sql`, schéma `f1` (même principe que `tennis`) :
  `teams` (écuries, couleur), `drivers` (pilotes, cote de base 1 à 50, actif), `grands_prix`
  (saison, manche, pays, circuit, `quali_at` / `sprint_at` / `race_at` = fermeture des pronos pole,
  sprint et course), `gp_drivers` (pilotes au départ d'un GP : cote de base figée, place en
  qualifications, grilles et arrivées du sprint et de la course, statut classé / abandon /
  disqualifié / non partant ; 99 = départ des stands), `predictions` (genre `race` 3 cases, `sprint`
  et `pole` 1 case), `score_ledger` (une ligne par joueur, GP et épreuve). Sécurité : un prono ne
  s'écrit qu'avant sa fermeture (`f1.pick_locked`, horloge simulée comprise), ceux des autres ne se
  lisent qu'après, pas d'invités. Trigger `public.player_sports_join('f1')` au premier prono.
- **Moteur de points** : `src/f1/lib/scoring/` (pur, testé) et `src/f1/lib/gpLedger.ts` (grand
  livre d'un GP, testé). `src/f1/lib/admin/scoreGp.ts` réécrit le grand livre d'un GP à chaque
  enregistrement de résultats.
- **Pages** : `/` (prochain GP et calendrier de la saison), `/gp/[id]` (onglets Sprint, Pole,
  Course dans l'ordre du week-end ; choix tant que l'épreuve est ouverte, puis résultats et points),
  `/classement` (saison), `/regles` (5 langues). Univers partiel (`SPORT_OWN_ROOTS`) : connexion et
  compte restent les pages communes. Menu du bas : Accueil, Classement, Règles, Compte, Admin.
  Palette noir carbone et rouge (`html[data-sport="f1"]`), domaine `f1pronos.*` ou `?sport=f1`.
- **Admin** (`/admin` dans l'univers F1, `src/app/(admin-f1)`) : Grands Prix (création, horaires,
  visibilité), « Ajouter les pilotes actifs » au départ d'un GP, tableau des résultats (cotes,
  qualifications, grille et arrivée du sprint, grille et arrivée de la course, statut) avec collage
  d'un classement (un pilote par ligne : code, numéro ou nom), recalcul des points. Pilotes et
  écuries (`/admin/pilotes`), import CSV `Prénom;Nom;Code;Numéro;Nation;Écurie;Cote`.
- **Base de test** : `14_compartiment_f1.sql` (copie de 0063) et `15_jeu_essai_f1.sql` (11 écuries,
  22 pilotes de la grille 2026 avec des cotes indicatives, 2 GP d'essai) dans le dossier du projet.

## Règles appliquées — à confirmer par Guillaume

- **Barème de la pole** : 100 / 60 / 40 / 25 / 15 pour les places 1 à 5, 0 de la 6e à la 10e,
  −20 éliminé en Q2 (places 11 à 16), −50 éliminé en Q1 (17e et plus, format à 22 voitures).
  Pilote absent des qualifications : 0. *À confirmer.*
- **Cote de grille** : cote de base + 1 par place de recul (le poleman garde sa cote), plafond 50,
  jamais sous la cote de base ; départ des stands = dernière place de la grille. Même règle pour le
  sprint avec la grille du sprint. C'est la cote au départ qui compte, même pour un prono fait avant
  les qualifications. *À confirmer (plafond 50 comme le biathlon).*
- **Bonus de la course** : ceux du biathlon (Top 3 +100, Top 5 +50, Top 10 +20, prono parfait +200
  à la place). Pas de bonus sur le sprint. *À confirmer.*
- **Abandon, disqualification, non partant** : 0 point. Pas de choix libéré automatiquement (le
  joueur peut changer jusqu'au départ). *À confirmer.*
- **Départage de la saison** : total, puis meilleur GP, puis nombre de GP joués. *À confirmer.*

## Reste à faire

1. Cartes bonus et bonus écurie favorite (propositions envoyées à Guillaume le 21/12/2026).
2. Notifications (rappel avant qualifications et course, résultats), récupération automatique des
   résultats (IA ou API), bonus ×2, jokers.
