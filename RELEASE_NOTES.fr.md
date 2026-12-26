# NaviXav 2.6.0

Publié le 2026-12-26.

## Nouveautés

- Contrat de licence PMDG : NaviXav affiche désormais le contrat fourni avec votre avion PMDG et n'affiche le CDU PMDG dans la fiche MCDU qu'après votre acceptation, révocable dans les paramètres.

## Corrections

- Le module Escale dessine désormais l'avion réellement chargé dans MSFS, même si le plan de vol SimBrief a été préparé pour un autre type.
- La fiche MCDU présente désormais le système de l'avion réellement chargé dans MSFS, CDU Boeing compris, et non le type du plan de vol SimBrief ; elle suit aussi un changement d'appareil.
- L'alarme « Calage STD non réglé » ne se déclenche plus sur les avions, comme le PMDG 737, dont l'altimètre est calé en STD 1013 hPa sans signaler le mode STD à MSFS.
- METAR en direct : avec ce réglage, les pistes en service sont désormais choisies d'après l'observation actuelle, et non d'après celle, plus ancienne, du plan de vol SimBrief.
- Quand un METAR ne donne pas le vent (/////KT), le vent de sa tendance TEMPO ou BECMG n'est plus pris pour le vent actuel.
- Sécurité : un site web ouvert dans votre navigateur ne peut plus envoyer de commandes à NaviXav ni lire ses paramètres.
- Une seule valeur invalide dans le fichier de paramètres n'efface plus tous les réglages, compte SimBrief compris ; un fichier endommagé est mis de côté au lieu d'être écrasé.
- NaviXav n'écrit plus dans sa base de navigation toutes les trois secondes pendant son fonctionnement.
- Accès téléphone et tablette : les appareils du réseau local n'ont plus accès qu'à une liste précise de fonctions ; tout le reste est réservé au PC.
- Trafic injecté : les avions au roulage avancent désormais de façon continue entre deux relevés de position, au lieu de s'arrêter puis de bondir.
- Carte : les avions au roulage avancent désormais de façon continue entre deux relevés de position, au lieu de se figer puis de bondir, et ceux de VATSIM ne dérivent plus au-delà de leur position publiée.
- Guide d'utilisation : les réglages Turbulence, jusqu'ici absents, sont désormais décrits.

L'installateur est vérifié par sa somme de contrôle SHA-256 avant toute mise à jour automatique.
