# RugbyPronos : architecture (21/12/2026)

Premier sport d'équipe. Le moteur de points est commun (`src/teamsport/lib/scoring.ts`) : le basket
le reprendra avec `BASKET_CONFIG` (tranches 1–5, 6–10, 11–15, 16+, pas de nul) et l'évaluation du
joueur à la place des points marqués.

## Base : schéma `rugby` (migration 0064)

- `teams`, `players` (cote par défaut 1–20), `competitions` (vainqueur final), `competition_teams`
  (cote de tournoi 1–50).
- `matches` : journée, équipes, coup d'envoi, `perfect_score`, score, `odds` (jsonb des 9 issues).
- `match_players` : joueurs proposés pour un match, cote figée et points marqués.
- `predictions` (une par joueur et par match), `competition_predictions`, `score_ledger` (lignes
  `match` et `competition`, réécrites par le serveur à chaque saisie).
- RLS : pronos lisibles par les autres après le coup d'envoi (premier coup d'envoi pour le tournoi),
  écriture avant seulement ; horloge simulée via `effective_now()`.
- Seulement dans la base de test pour l'instant (`16_compartiment_rugby.sql`, `17_jeu_essai_rugby.sql`).

## Code

- `src/rugby/lib` : types et requêtes (`match.ts`), grand livre et classement (`ledger.ts`),
  recalcul (`admin/scoreMatch.ts`), import CSV des joueurs (`admin/import.ts`).
- Pages : `src/app/[locale]/rugby` (accueil, compétition, match, classement, règles) ; admin :
  `src/app/(admin-rugby)/admin/rugby` (compétitions, matchs, équipes et joueurs).
- Univers : `RUGBY_SPORT` dans `src/config/sport.ts` (domaine rugbypronos, `?sport=rugby`),
  messages `messages/rugby/`, palette verte dans `globals.css`.

## À confirmer par Guillaume

- Tranches 1–7, 8–14, 15–21, 22+ (7 = un essai transformé, bonus défensif).
- Tranche voisine avec le bon vainqueur : moitié des points (sinon 0).
- Bonne issue = cote × 10 ; cotes d'issue de 1 à 50 ; cotes de joueur de 1 à 20.
- Joueur du match au rugby : points marqués (et non nombre d'essais).
- Score parfait seulement avec le bon vainqueur ; sur un nul, le score de l'une ou l'autre équipe.
- Vainqueur du tournoi = cote × 20 ; équipe favorite = cote × 10 par victoire (les nuls ne comptent pas).
- Classement par compétition ; départage : meilleur match puis nombre de matchs.
- Pas encore : cartes bonus rugby, ligues, notifications, points défi branchés.
