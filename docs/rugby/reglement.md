# Règlement RugbyPronos (première version, 21/12/2026)

Choix de Guillaume du 21/12/2026 ; les points « à confirmer » sont listés dans `architecture.md`.

## Prono d'un match

- 9 issues : victoire de l'équipe à domicile de 1 à 7 points, de 8 à 14, de 15 à 21, de 22 et plus ;
  match nul ; les 4 mêmes pour l'équipe à l'extérieur.
- Chaque issue a sa cote (1 à 50), saisie par l'admin. Bonne issue = cote × 10 points.
- Bon vainqueur, tranche voisine : moitié des points de l'issue choisie (arrondie).
- Mauvais vainqueur ou tranche plus éloignée : 0.

## Joueur du match

- 1 joueur au choix parmi ceux proposés pour le match (les deux équipes), cote de 1 à 20.
- Points = cote × points marqués par le joueur (essai 5, transformation 2, pénalité ou drop 3).

## Score parfait (matchs choisis par l'admin)

- On devine le total de points de l'équipe gagnante.
- 200 − 10 par point d'écart, jamais négatif, seulement avec le bon vainqueur (ou le nul).

## Prono du tournoi (fermé au premier coup d'envoi)

- Vainqueur : cote de l'équipe (1 à 50) × 20 quand l'admin saisit le vainqueur final.
- Équipe favorite : cote × 10 à chacune de ses victoires.

## Classement et défis

- Classement par compétition : total, puis meilleur match, puis nombre de matchs notés.
- Points défi (épreuves multi-sports) : le premier marque 100, les autres 100 × points / points du
  premier (`challengePoints`, pas encore branché).
