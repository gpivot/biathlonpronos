# TennisPronos — architecture et points « à confirmer »

Univers tennis de LesBonsPronos, démarré le 17/12/2026 à partir du règlement
`docs/tennis/reglement-roland-garros.md` (Grand Chelem, tableaux messieurs et dames de 128).

## Ce qui existe

- **Base** : migration `0061_compartiment_tennis.sql`, schéma `tennis` (même principe que `velo`) :
  `nations`, `tournaments` (`picks_lock_at` = fermeture des pronos tournoi et cachés), `players`
  (base générale, par tableau), `entries` (engagés d'un tournoi : tête de série, type d'entrée,
  cote), `rounds` (fermeture tour par tour et tableau par tableau), `matches` (position dans le
  tableau, vainqueur, sets, issue `completed`/`retired`/`walkover`), `match_predictions`, `cards`,
  `tournament_predictions` (vainqueur, 3 joueurs à cotes, Pépite, Géant), `nation_picks`,
  `score_ledger` (grand livre des points). Sécurité : un prono ne s'écrit que tour ouvert, les
  pronos cachés (Pépite, Géant) ne sont visibles que de leur auteur, pas d'invités.
  Le trigger `public.player_sports_join('tennis')` inscrit le joueur au classement tennis à son
  premier prono.
- **Moteur de points** : `src/tennis/lib/scoring/` (pur, testé dans `__tests__/tennis.test.ts`,
  dont tous les exemples chiffrés du règlement).
- **Pages** : `/` (liste des tournois) et `/tournois/[id]` (onglets Messieurs/Dames, onglets de
  tours, choix match par match tant que le tour est ouvert, résultats et points ensuite).
  Univers « partiel » : connexion, compte, etc. restent les pages communes
  (`SPORT_OWN_ROOTS` dans `src/config/sport.ts`).
- **Jeu d'essai** (base de test seulement) : tournoi fictif « Open d'essai 2027 ».

## Reste à faire

1. Back-office : saisie des engagés, des cotes, des résultats match par match (et création
   automatique du match du tour suivant).
2. Calcul des points après chaque résultat (écriture dans `score_ledger`) et classements.
3. Cartes (distribution par quartiles à l'ouverture de chaque tour, choix du match).
4. Pronos tournoi (vainqueur, 3 joueurs à cotes, Pépite, Géant) et nation favorite.
5. Page Règles, notifications.

## Interprétations du règlement — à confirmer par Guillaume

- **Assurance** : le bonus de victoire rendu en cas de défaite est multiplié par le coefficient
  du tour (comme les autres points du match). *À confirmer.*
- **Égalités aux quartiles des cartes** : des joueurs à égalité de points sont tous rangés dans le
  meilleur quart (ils reçoivent la même carte). Les quartiles se calculent sur les joueurs ayant au
  moins un prono dans le tournoi. Pas de carte pour la finale. *À confirmer.*
- **Forfait (walkover)** : le match est annulé pour les pronos (0 point, ni perdu ni gagné), mais
  le joueur qualifié « passe le tour » pour la Pépite et les joueurs à cotes ; il ne rapporte rien
  à la nation favorite. **Abandon** : le vainqueur est crédité du nombre de sets nécessaires pour
  gagner. *À confirmer.*
- **Géant (1re tête de série du top 8 éliminée)** : en cas d'éliminations le même jour, on prend
  la première dans l'ordre : heure de fin du match, puis tour, puis position dans le tableau.
  *À confirmer.*
- **Lucky loser** : cote fixe de 50 pour les « 3 joueurs à cotes ». *À confirmer.*
- **Base des joueurs** : une base générale par tableau, puis des engagés par tournoi (comme les
  biathlètes : liste générale + liste de départ). *À confirmer.*
