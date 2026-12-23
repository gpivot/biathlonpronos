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
- **Classement** : `/classement` (par tournoi, départage du règlement, `src/tennis/lib/standings.ts`).
- **Admin** (`/admin` dans l'univers tennis, `src/app/(admin-tennis)/admin/tennis`) : création et
  réglages des tournois, horaires de fermeture des 7 tours par tableau, résultats tour par tour
  (vainqueur, sets, abandon/forfait), un match à la fois ou tous les matchs pré-remplis d'un coup.
  Enregistrer un résultat (`src/tennis/lib/admin/saveResult.ts`) place le vainqueur dans le match
  du tour suivant (créé au besoin) et réécrit les points du match dans `score_ledger`. Changer le
  vainqueur est refusé si le match suivant a déjà un résultat. Joueurs, messages : admin commune.
- **Résultats par l'IA** (`src/tennis/lib/admin/aiMatchResults.ts`) : comme VéloPronos, Claude
  cherche sur le web (site officiel du tournoi, puis ATP/WTA, puis L'Équipe, ou une page donnée
  par l'admin en priorité) les matchs non saisis du tour et pré-remplit le formulaire ; rien n'est
  enregistré sans validation. Clé `ANTHROPIC_API_KEY` (la même que le vélo).
- **Import du tableau** (admin, un tableau à la fois) : CSV d'une ligne par joueur dans l'ordre du
  tableau (Position ; Prénom ; Nom ; Nation ; TS ; Entrée Q/WC/LL ; Cote facultative, sinon grille
  du règlement et 50 pour un lucky loser), ou tableau trouvé par l'IA et rendu dans ce CSV pour
  relecture. L'import crée les joueurs manquants, les engagés, les 64 matchs du 1er tour et, s'il
  n'y en a pas, des horaires de tours type Grand Chelem (`defaultRoundLocks`, à vérifier). Refusé
  dès qu'un résultat est saisi dans le tableau.
- **Horloge simulée** : la même que le biathlon (`/admin/horloge`, décalage dans le profil de
  l'admin). Pages tennis via `getClock()`, règles de la base via `public.effective_now()`
  (0061 ; script `13_horloge_tennis.sql` pour la base de test déjà créée).
- **Cartes** (`src/tennis/lib/admin/tournamentLedger.ts`, `distributeRoundCards`) : dès que tous
  les matchs d'un tour sont saisis dans les deux tableaux, chaque joueur ayant pronostiqué sur ce
  tour reçoit sa carte (quarts du classement aux points du tour). Corriger un résultat recalcule
  les cartes pas encore jouées. Le joueur la pose sur un match du tour suivant (`playCard`,
  écriture serveur) ; Triple/Double/Assurance seulement sur un match qu'il a pronostiqué.
- **Pronos du tournoi** (`/tournois/[id]/pronos`) : vainqueur, 3 joueurs à cotes, Pépite, Géant
  par tableau, nation favorite. Points recalculés à chaque résultat (`recomputeTournamentLedger`,
  `src/tennis/lib/tournamentScoring.ts`) : cotes et Pépite au fil du tournoi, Géant à la première
  élimination d'un top 8, vainqueur après la finale.
- **Règles** (`/regles`, namespace `TennisRules`, 5 langues).
- **Notifications** (`src/tennis/lib/notifications.ts`, téléphone seulement, réglages du profil
  communs) : fin d'un tour (points et carte) à la saisie du dernier résultat du tour ; rappel 2 h
  avant la fermeture d'un tour à qui il manque des pronos (tâche `/api/notifications/cron`).
- **Menu du bas** : Accueil, Classement, Compte, Admin (`TennisBottomNav`, dans le layout).
- **Jeu d'essai** (base de test seulement) : tournoi fictif « Open d'essai 2027 ».

## Reste à faire

1. Révélation des pronos cachés et des cartes des autres joueurs (affichage), trophées pour le
   chambrage (Roi des outsiders, Flop du jour, Banquier, Lanterne rouge).
2. Retrait d'un joueur avant le tournoi (changer un prono tournoi jusqu'à son premier match).
3. E-mails tennis (rappels, récap) et ligues.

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
- **Carte jouée** : jusqu'à la fermeture du tour (début de son premier match), l'heure de chaque
  match n'étant pas saisie ; le règlement dit « avant le début de ce match ». Après un forfait,
  la carte se rejoue sur un match du tour pas encore joué. *À confirmer.*
- **Qui reçoit une carte** : seulement les joueurs qui ont pronostiqué au moins un match du tour.
  *À confirmer.*
- **Notifications tennis** : téléphone seulement pour l'instant (pas d'e-mail). *À confirmer.*
- **Base des joueurs** : une base générale par tableau, puis des engagés par tournoi (comme les
  biathlètes : liste générale + liste de départ). *À confirmer.*
