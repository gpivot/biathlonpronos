/**
 * Sport de cette appli. Les comptes sont communs à tous les sports de la base ; la table
 * player_sports (migration 0059) dit à quels sports joue chaque compte. Le classement, les
 * rappels et les annonces ne s'adressent qu'aux joueurs de ce sport.
 */
export const SPORT = "biathlon" as const;
