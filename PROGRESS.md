# PROGRESS.md — Escadrille Jouet

## ➜ REPRENDRE ICI (24/11/2026 — grand chantier d'améliorations, priorité au jeu PC)
Sauvegarde locale : `npm run autosave` (instantané toutes les 2 min sur `refs/autosave/latest`,
restaurer avec `git checkout refs/autosave/latest -- .`). Commit + push à chaque étape.
Consigne : jeu PC d'abord (pas de priorité téléphone / tactile).

1. [x] Contrôles 100 % clavier (réglage « Clavier seul » : ZQSD diriger, ↑/↓ gaz) ; dans les deux modes
       Espace/Entrée tirer, Maj turbo, Ctrl objet spécial, A/E tonneaux ; LB/RB tonneaux à la manette ;
       aide à la visée légère ; réglages enregistrés ; confirmation avant de quitter la page en partie.
2. [x] Caméra : poursuite plus éloignée (et bornée par la vraie taille de la pièce) + vue cockpit (touche V ou
       Paramètres) : œil du pilote propre à chaque avion, verrière masquée, tableau de bord à son style
       (jet numérique, biplan laiton et bois, planeur mousse, bombardier acier riveté) avec horizon artificiel.
3. [x] Niveau des bots (Facile / Normal / Expert, réglé par l'hôte), bulle dorée de protection d'apparition,
       titres de fin de match (As du jour, Kamikaze, Ramasse-tout, Démolisseur, Increvable), bouton « Inviter »
       (lien ?salon=CODE qui rejoint directement), bandeau « Le serveur se réveille… ».
4. [x] Son : moteur propre à chaque avion (jet, biplan à ressort, planeur, bombardier) + whoosh de passage,
       son 3D (tirs, touches, explosions, décors des autres), sons tir dévié / bouclier / ruban / bulle qui éclate,
       musique synthétisée (boîte à musique au menu, marche des jouets en vol, accélère en mort subite) +
       lecteur de musiques externes (src/audio/musicTracks.ts, fichiers dans public/music/), volume « Musique ».
5. [x] Graphismes : traînées d'ailes, balles traçantes fluides, accessoires qui éclatent en morceaux, podium 3D,
       peintures/autocollants à débloquer (3 nouvelles peintures, Cœur et Couronne ; src/progression.ts).
6. [x] Modes : Course d'anneaux (2 tours, sans tir, record par pièce sur l'appareil) et Roi du ciel (zone tenue seul,
       40 s, zone qui bouge toutes les 30 s) ; règles dans shared/objectives.ts, repères 3D et HUD dédiés.
7. [x] Pièces : événements (chat qui traverse, panne de courant, frigo capricieux ; shared/roomEvents.ts) et
       4e pièce « Le grenier » (shared/maps/attic.ts + src/engine/maps/buildAtticScene.ts).
8. [x] Technique : chargement découpé (interface 123 Ko compressés d'abord, 3D ensuite, pièces à la demande) et
       mises à jour réseau binaires (3,5 Ko → 0,8 Ko, -78 %) avec version de protocole.
9. [x] Salon unique : « Partie rapide » mène toujours au même salon public, même en cours de match (spectateur
       jusqu'à la manche suivante en mode élimination, en vol tout de suite en course / roi du ciel).
10. [x] Vérification finale (25/11) : 56/56 tests, build de production, sondes réseau (messages piégés, reconnexion,
        course, roi du ciel), navigateur (grenier + cockpit), 14 CI vertes, scan garde-fou propre.

11. [x] README en français (25/11) : modes, pièces, commandes, paramètres, ajout de musiques (avec retrait des
        métadonnées pour le garde-fou), tableau des réglages d’équilibrage, déblocages, mise en ligne.
12. [x] Audit (25/11) : 56/56 tests, 0 vulnérabilité, 0 erreur console, 5-8 ms de calcul par image.
13. [x] Corrections de l’audit (25/11) :
        - course : plus d’anneau collé à un obstacle ni au-dessus d’un courant chaud (cuisine : robinet,
          plaques) ; bots alignés sur l’axe de l’anneau → la cuisine se boucle en 65 s (bloquée avant) ;
        - Roi du ciel : zones en plein ciel, plein tarif seul / moitié pour le plus proche du centre si
          disputée, objectif 30 s, bots qui tournent dans la zone (duel gagné en 75-112 s) ;
        - motion et autoprefixer retirés, outils de construction en devDependencies, metadata.json supprimé ;
        - image d’aperçu des liens (public/og-image.png, source scripts/og-image.html), adresses absolues
          remplies par le serveur ; /assets en cache un an, index.html jamais en cache ;
        - 60 tests dont des manches complètes jouées par des bots dans chaque pièce ; PROTOCOL_VERSION 3.
        Reste noté : en fenêtre étroite (< 600 px), le panneau du Roi du ciel passe sous celui des vies
        (pas prioritaire, jeu PC d’abord).

14. [x] Améliorations techniques (25/11) : tests côté navigateur (visée, touches, souris, manette,
        réglages, instruments, prédiction, textes du HUD — 90 tests) ; son 3D HRTF réservé aux sons proches
        (8 à la fois) ; découpage : server/gameLoop.ts 1 459 → 121 lignes (étapes dans server/loop/, empreinte
        de 6 matchs simulés identique avant/après), moteur 3D 1 771 → 1 004, App.tsx 994 → 406 (hooks dans
        src/hooks/), HudOverlay 969 → 648 (src/components/hud/) ; chrono de course corrigé (« 0:010.0 ») ;
        Express 5.3 et lucide-react 1.70.

15. [x] Nouvelles fonctionnalités (25-27/11, site en ligne : https://escadron.onrender.com/, chaque push déploie) :
        - [x] touches personnalisables (fenêtre Commandes) + messages rapides 1 à 4 ; touche M corrigée en AZERTY
        - [x] nouveaux avions : hélicoptère jouet (surplace) et avion en papier
        - [x] « Premier vol » guidé dans le bureau (src/tutorial/, mode serveur « tutorial »)
        - [x] fantôme du record en course d’anneaux (src/engine/raceGhost*.ts)
        - [x] « Revoir l’action » : touche R une fois abattu, 5 s avant + 0,9 s après, caméra sur le tireur
              (src/engine/replayBuffer.ts, côté client)
        - [x] mode « Survie » (server/survival.ts) : tous en équipe bleue contre 8 vagues de mouches (piquent au
              contact) et de drones (tirent) ; une seule manche ; vague limitée à 75 s ; PROTOCOL_VERSION 6
        - [x] meubles qui bougent (shared/maps/movers.ts : mobile en orbite, train sur une boucle), pris en compte
              par la physique, les bots, les anneaux et les zones ; briques communes des scènes (sceneKit.ts)
        - [x] chambre d’enfant (shared/maps/bedroom.ts) : mobile qui tourne, petit train en marche, nounours
        - [x] salle de bain (bathroom.ts) : vapeur du bain qui fait monter, canard qui flotte, vrai miroir
              (Reflector, surface claire en rendu logiciel), toilettes mortelles ; PROTOCOL_VERSION 7
        - [x] garage (garage.ts) : vélo suspendu, établi, étagères, porte entrouverte avec rafales et feuilles
        - [x] README complété (modes, avions, pièces, touches, messages, rediffusion, réglages), vérifié en ligne

16. [x] Mises à jour graphiques (27/11), un commit poussé par étape :
        - [x] réglage « Qualité graphique » Auto/Basse/Moyenne/Haute (src/settings/graphicsQuality.ts ; Auto = d'après
              la carte graphique : Intel/AMD intégrés → moyenne) ; contours à épaisseur constante (normales lissées)
        - [x] halos des billes et des explosions (glowFx.ts), lignes de vitesse au turbo (speedLines.ts)
        - [x] rayons de soleil + poussière (maps/sunShafts.ts) bureau, cuisine, lucarne, chambre, garage ; coins ombrés
        - [x] bois veiné et carrelage émaillé (richTextures.ts, relief en haute) ; herbe qui ondule (maps/grassField.ts)
        - [x] avions : gouvernes mobiles, pièces qui se détachent (fallingParts.ts), fumée douce (smokeFx.ts), feu
        - [x] confettis, étincelles de frottement (impactFx.ts, roomContact.ts), gouttes de l'arroseur (sprinklerWater.ts)
        - [x] chat vivant : coups de patte partagés (shared/roomEvents.ts, obstacle), tête qui suit les avions ;
              PROTOCOL_VERSION 8
        - [x] README (section Graphismes), vérifié en ligne

17. [x] Sons (30/11) : ambiance propre à chaque pièce et sources placées en 3D (src/audio/roomSounds.ts, testé ;
        lecture : src/audio/roomSoundscape.ts, bus « ambiance ») — frigo, ventilateur, plaques, mixeur, vapeur,
        toilettes, machine à laver, arroseur, néons, rafales, petit train (rythme selon sa vitesse + sifflet),
        mobile, chat (ronron, miaou au coup de patte) ; effets : étincelles, confettis, pièce cassée, feu,
        éclaboussures. Niveaux mesurés dans le navigateur (ambiance ≈ 12 dB sous les effets, pas de saturation).

18. [x] Qualité Auto qui s'ajuste en jouant (30/11, src/settings/autoQuality.ts, testé) : temps GPU par image
        (EXT_disjoint_timer_query_webgl2, dispo sur ce PC) sinon images/s ; descend si trop lourd 2 fenêtres de 3 s,
        essaie le niveau au-dessus s'il y a de la marge (gardé s'il tient, sinon interdit pour cette carte) ;
        mémoire ej_auto_quality ; herbe/rayons reconstruits au prochain moment calme (setMode).

19. [x] Correctifs (30/11), un commit poussé chacun :
        - [x] retard de commandes après le compte à rebours (rien simulé/envoyé en countdown, files vidées au
              départ, chaque commande avec son dt, retard borné à 2 commandes en gardant tirs/objets/tonneaux,
              attente d'un tick avant d'extrapoler) — server/loop/flight.ts stepHumanInputs, tests gameLoop
        - [x] billes et objets testés sur tout leur trajet (segmentHitsCollider) contre décor + train, mobile,
              chat et sa patte
        - [x] bots : restent dans le cercle de l'aspirateur, s'écartent de la buse vers le milieu, évitent le chat ;
              demi-tour franc quand la cible est derrière
        - [x] « Retour au salon » en fin de match (room:backToLobby, hôte)
        - [x] soleil propre à chaque pièce (src/engine/maps/roomLighting.ts), lampes des pièces éteintes en panne
        - [x] Auto ne baisse plus quand seul le navigateur ralentit ; bois moins noueux
20. [x] Serveur plus solide (30/11) : salons isolés (tickRoom + recoverRoom : erreur → retour au salon, fermé si
        ça boucle), messages des sockets protégés, uncaughtException journalisée ; SIGTERM → « server:restarting »,
        room:join avec « restore » recrée le salon (même code, réglages) ; dernier salon gardé en sessionStorage
        (retour après rechargement, 3 min) ; ping 8 s/7 s, reconnexion si 4 s sans mise à jour en match.
        Essai local : serveur redémarré en pleine partie → retour dans le même salon.
21. [x] Retours de joueurs + début de « Ressenti en combat » (8/12), un commit poussé chacun :
        - [x] avion qui volait et tirait en diagonale : la prédiction ne corrigeait que la position (et seulement
              au-delà de 16 cm), jamais le cap ni la vitesse → reconcileLocalSim reprend tout l'état serveur
              (position, orientation, vitesse, tonneau) et rejoue les commandes à leur heure ; l'écart est
              absorbé à l'image (corrPos/corrQuat, fondu exp(-9·dt)) ; avion local interpolé entre deux pas de
              30 Hz (fluide sur écran 144 Hz) ; horloge de pièce lissée (heure serveur + âge + ping/2)
        - [x] jeu plus accessible : ARENA_SCALE 1,4 → 1,65, PLANE_SPEED_SCALE 0,85 → 0,72, souris plus douce
              (courbe 1,45, demi-tour complet 0,4), aide à la visée 0,55 souris / 0,65 clavier dans un cône
              de 0,26 rad, balles plus tolérantes (+2,2 / +2,8 lourdes) ; PROTOCOL_VERSION 9
        - [x] retour de touche (HudOverlay) : viseur au nez projeté à 140 u, X de touche (rouge si fatal),
              4 flèches de dégâts façon radar (0,9 s), vignette rouge + battement sous 35 % de coque
        - [x] ombre sous chaque avion (src/engine/planeShadows.ts, testé) : surface la plus haute sous l'avion
              (boîtes, sphères, capsules), tache instanciée qui grossit et pâlit avec la hauteur
        Arrêt demandé après les ombres (repris à l'étape 22).
22. [x] Fin de « Ressenti en combat » (8/12), un commit poussé chacun :
        - [x] caméra (src/engine/cameraMotion.ts, testé) : roulis partiel 30 % / 25° max (lu à plat sur le dos),
              regard décalé dans le virage, zoom de 4° à l'abattage, +6° au turbo ; réglage « Caméra qui penche »
              (gameplay.cameraTilt) ; bombe à eau : l'éclaboussure a sa propre cible SPLASH_TARGET (plus de fausse
              marque d'abattage)
        - [x] objets portés sous les ailes / le ventre (heldItems.ts, d'après secondaryPowerUp du snapshot) ;
              objets en vol : traînées + fin visible repérée par ItemTracker (sans protocole) ; missile remis nez
              devant ; bonus = pastille pictogramme (powerUpIcons.ts, aussi dans le HUD) + anneau + pop
        - [x] feux de navigation (navLights.ts, testé) : rouge gauche, vert droite, strobe blanc décalé par pilote,
              forts pendant la panne

23. [ ] Grand chantier « jeu, contenu, entre amis, Maître du jeu » (8/12), un commit poussé par point :
        - [x] événements propres à chaque pièce (shared/roomEvents.ts, testé ; roomEventVisuals.ts ; sons) :
              chasse d'eau qui aspire vers la cuvette (salle de bain), averse qui plaque les avions vers le sol
              et assombrit le ciel (jardin), chauves-souris sorties de la lucarne = obstacles (grenier), voiture
              qui rentre au garage porte relevée puis ressort (garage) ; les bots fuient la cuvette ; PROTOCOL 10
        - [x] meubles mobiles (shared/maps/movers.ts, testé) : sièges de balançoire qui se balancent (jardin),
              toasts éjectés du grille-pain puis retombés, partis avec lui s'il est cassé (cuisine, « requires »),
              porte du garage qui se ferme / s'ouvre grand toute seule, les rafales suivent (getWindGate) ;
              grincement, « ding » ; PROTOCOL 11
        - [x] billes dorées (src/goldenMarbles.ts, testé) : 3 par pièce, cachées mais dégagées de tout obstacle,
              ramassées en passant dedans (côté client, progression locale « marbles »), or poli qui scintille,
              carillon + confettis + bandeau « Bille dorée trouvée ! n / 21 » ; les 21 → peinture « Bille d'Or »
              (nouvelle PaintId marble) ; compte affiché dans le hangar ; PROTOCOL 12
        - [x] variante de nuit (réglage hôte Jour / Nuit / Au hasard, salon public au hasard ; RoomState.night ;
              src/engine/nightLook.ts + maps/nightTags.ts : ciel étoilé aux fenêtres, rayons de lune, lampes allumées,
              lune / étoiles / lucioles / guirlande au jardin ; nightLighting dans roomLighting.ts, testé), un air par
              pièce (src/audio/musicPieces.ts, testé : notes dans la tonalité ; harmonie au 2e passage ; plus lent et
              feutré la nuit ; fichiers par pièce avec mapId), jingles (src/audio/jingleScores.ts : compte à rebours,
              départ, manche gagnée/perdue, fin de match, vagues de Survie, déblocage ; la musique baisse dessous) ;
              PROTOCOL 13
        - [x] coup de grâce au ralenti (RoomState.finalBlow, posé par round.ts si la manche se finit par une
              élimination ; pause de fin de manche portée à 6,4 s ; chaque client le rejoue depuis son propre
              enregistrement : finalBlowClipTime dans replayBuffer.ts, testé, 0,6× puis 0,28× autour du tir, avion
              prolongé sur sa trajectoire après la dernière mise à jour, explosion rejouée ; R pour passer) ;
              PROTOCOL 14
        - [x] Survie : cartes d'amélioration (shared/survivalUpgrades.ts, testé : 9 cartes cumulables, effets
              appliqués par le serveur seulement : tir, dégâts, chauffe, portée, coque, vie de rechange, soin par
              ennemi abattu, piqûres, bulle de départ) proposées à chaque pilote entre deux vagues (touches 1-3 ou
              clic, survival:pick ; les bots choisissent seuls ; répit coupé à 3 s quand tout le monde a choisi,
              carte tirée au hasard sinon) ; boss final « Bourdon géant » (avion bumblebee, enemyKind boss : coque
              260 + 170 par pilote, renforts de mouches, salves de 12 dards sous 60 %, égratigné seulement par les
              murs, barre de vie en haut de l'écran, jingle « boss », coup de grâce rejoué quand il tombe) ;
              PROTOCOL 15
        - [x] messages rapides partout (salon, podium : touches et boutons repliables), messages d'équipe
              (5 à 8, envoyés aux seuls sockets de l'équipe), touche F « signaler un ennemi » (chat:signal :
              adversaire en vol vérifié par le serveur, marqué « repéré » 5 s pour l'équipe) ; PROTOCOL 16
        - [x] reprise après F5 : l'hôte garde son rôle 12 s (HOST_DROP_GRACE_MS, passé ensuite par tickRoom),
              l'avion d'un pilote déconnecté vole en pilote automatique (computeBotInput sans tir ni objet),
              ⏳ sur son nom, « Reconnexion… » au salon ; tableau « Victoires de la soirée » (server/evening.ts,
              matchWinnerIds dans shared/rules.ts, testés ; humains suivis par leur jeton de session, bots par
              leur nom ; RoomState.evening ; panneau EveningBoard dans le salon) ; PROTOCOL 17
        - [x] salon public autonome (server/publicRoom.ts, testé : départ seul 25 s après le premier pilote, 5 s
              si tous les invités sont prêts, nouvel essai si le départ échoue ; vote pour la pièce parmi 3 au
              salon avant la 1re partie puis sur le podium 16 s, retour au salon 12 s sans second vote ; égalité
              tirée au sort ; room:voteMap ; RoomState.autoStartIn / mapVote ; MapVote.tsx) ; PROTOCOL 18
        - [x] spectateur réalisateur (src/engine/director.ts, testé : intérêt = action récente + duel proche +
              coque basse ; tenu 4 s à 14 s, coupe vers le vainqueur si le pilote tombe, angle changé toutes les
              4,5 s : poursuite / côté / haut / face via cameraRig.directorShot) ; V ou ← → pour choisir soi-même,
              V pour rendre la main ; vote du podium remonté au-dessus du détail
        - [x] carnet de vol (src/flightLog.ts, testé ; bouton « Carnet » du menu, FlightLogModal) : 3 défis du jour
              tirés d'après la date (jamais deux du même genre), série de jours, totaux, 20 dernières parties ;
              défis réussis annoncés au podium ; autocollant « Boussole » à 6 défis (PROTOCOL 19)
        - [x] photo (C, PNG de la vue 3D copiée juste après le rendu + légende pièce / date) et clip (X, MediaRecorder
              sur canvas.captureStream + le son du jeu, 15 s max, WebM / MP4) : src/capture/, aussi au menu pause
        - [x] outils de l'hôte (👑 passer la main, ✕ retirer en salon privé, retour bloqué 5 min) + « Maître du jeu »
              (server/gameMaster.ts, testé : jeton MAITRE_DU_JEU_TOKEN ≥ 16 car., comparaison en temps constant,
              5 essais faux / 15 min par adresse, bannis par onglet + adresse hachée, en mémoire ; panneau
              GameMasterModal depuis Paramètres et le 🎩 du salon : salons en direct, retirer / bannir / lever,
              lancer / retour au salon / fermer, prendre la main, message à tous) ; PROTOCOL 20

➜ REPRENDRE ICI (8/12) : chantier 23 repris, points 4 (nuit, musiques, jingles), 5 (coup de grâce) et 6 (cartes
  et boss de la Survie), 7 (messages partout, équipe, signaler), 8 (F5, victoires de la soirée), 9 (salon public
  autonome + vote), 10 (réalisateur, carnet de vol + défis du jour, photo / clip), 11 (outils de l'hôte + Maître du
  jeu, manip Render dans le README), décor de Noël (src/season.ts + src/engine/christmasDecor.ts : guirlandes,
  cadeaux, neige au jardin, bonnets ; 1/12 → 6/1, ?noel=1 pour tester), « Règles du jour » (shared/dayRules.ts :
  coques en verre, pluie d'objets, que des missiles, nuit noire, chat en folie, surprise ; RoomSettings.dayRule,
  RoomState.dayRule), accessibilité (src/settings/accessibility.ts : daltoniens bleu/orange + formes, taille du
  texte en rem, réduire les effets), 8e pièce « Le salon » (shared/maps/livingRoom.ts +
  src/engine/maps/buildLivingRoomScene.ts : cheminée, télé, ventilateur de plafond ; musique « Au coin du feu »,
  3 billes) et klaxons de jouets (touche H, chat:honk, un son par avion), pouvoir propre à chaque avion
  (shared/planePowers.ts + server/loop/planePower.ts, touche G / Y manette, jauge HUD, hangar), objets
  « Fléchettes » et « Toupie volante » (dart, spinning_top) et primes (shared/bounties.ts +
  server/loop/bounties.ts : séries, fin de série, aides, sauvetages ; game:bonus, colonne « Aides ») et modes
  « Contagion » (shared/contagion.ts + server/contagion.ts + server/loop/infection.ts : patients zéro, piqûres,
  abattus changés en mouches, pilotes gagnants au bout de 2 min 30) et « Vole la chaussette » (shared/sockSteal.ts +
  server/sockSteal.ts + src/engine/sockVisuals.ts : bases = getSockBases, prise, capture, chute, retour ; RoomState.socks)
  branchés par server/modes.ts ; isTeamMode (shared/rules.ts) remplace les tests « last_plane_teams » : faits.
  Toute la liste du 9/12 est faite. Le message final doit redonner la manip Render (variable MAITRE_DU_JEU_TOKEN).
  8 pièces, 6 avions, 10 objets, 7 modes + Premier vol ; 223 tests ; PROTOCOL 25.
  Ensuite (demandé le 9/12, dans cet ordre) : décor de Noël (jusqu'au 6/1), « Règles du jour », accessibilité
  (daltoniens, texte plus grand, moins d'effets), 8e pièce « le salon » + klaxons, pouvoir propre à chaque avion
  + nouveaux objets + primes de série / d'aide, modes « Contagion » et « Vole la chaussette ».
  Pas encore essayé à plusieurs sur le site : vérifier le vol (plus de diagonale), la difficulté, la caméra
  qui penche. Hors chantier : décor de Noël (1/12 → 6/1), « Règles du jour » (mutateurs).

Pistes (30/11, revue par 5 agents : jeu, graphismes, multijoueur, technique, contenu) — rien n'est lancé :
  Défauts réels vérifiés :
  [tous corrigés, étapes 19-20]
  - retard de ~200 ms des commandes après chaque compte à rebours (file d'entrées serveur coupée à 6 sans être
    vidée, server/loop/flight.ts ~101 ; entrées acceptées en countdown, roomManager.ts ~293) ;
  - billes qui traversent poutres, fil d'ampoule, chat, train, mobile (test du point d'arrivée seulement) ;
  - soleil/ombres identiques dans toutes les pièces : à contre-sens des rayons au grenier, chambre, garage ;
    lampes des pièces qui ignorent la panne ;
  - bots qui ignorent l'aspirateur et le chat ; pas de « Retour au salon » après un match (texte FR inutilisé) ;
  - une exception dans un salon fait tomber tout le serveur ; un déploiement disperse les joueurs.
  Ressenti : [tout fait le 8/12, étapes 21-22]
  Jeu : mutateurs « Règles du jour », événements propres à chaque pièce (chasse d'eau, averse…), coup de grâce
    rejoué en fin de manche, Survie (cartes d'amélioration, boss), pouvoir par avion, modes Contagion /
    Vole la chaussette, nouveaux objets, séries et assistances.
  Contenu : Noël automatique (1/12 → 6/1), billes dorées cachées, variante nuit, musique par pièce + jingles,
    balançoire/toasts/porte de garage mobiles, 8e pièce « le salon », klaxons.
  Entre amis : messages partout + messages d'équipe + « Marquer », tableau de la série du salon, salon public
    autonome avec vote, reprise après F5, accessibilité, spectateur réalisateur, carnet de vol et défis.
  Pistes si l’utilisateur en redemande : essais à plusieurs sur le site, réglages (niveaux des bots, Survie).

### Chantier précédent (terminé) : correctifs d'audit + arènes ×1,4 / avions ×0,85
1. [x] Tir à la souris rétabli sur les PC à écran tactile (interface tactile seulement si le pointeur principal
       est un doigt, ou dès qu'on touche l'écran ; la souris la masque).
2. [x] Mode équipes : une équipe qui se vide en cours de match ne bloque plus la manche suivante
       (`ensureBothTeams` : on déplace le moins de pilotes possible, bots d'abord ; seul pilote → fin de match).
3. [x] Détails : commandes tactiles masquées en spectateur, tirs absorbés (protection d'apparition, bouclier,
       ruban) sans son ni secousse, favicon, config Vite sans `__dirname`, esbuild 0.28.2 (0 vulnérabilité).
4. [x] Arènes agrandies ×1,4 (700 × 518 au lieu de 500 × 370) et avions ralentis ×0,85 (croisière 58 au lieu de 68) :
       traversée ~11 s au lieu de ~6,7 s. Réglages dans `shared/constants.ts` (`ARENA_SCALE`, `PLANE_SPEED_SCALE`).
5. [x] Vérification complète : lint, 41/41 tests, build, CI GitHub verte, sondes réseau (21 messages piégés,
       reconnexion, anti-triche, équipes), navigateur bureau + format iPhone 13 (portrait), scan garde-fou propre.

➜ Mise en ligne sur Render (Blueprint `render.yaml`) : à faire par l'utilisateur.

## Completed Milestones
- **Milestone 1**: Core flight physics (`shared/flightPhysics.ts`), 3D desk arena (`Le bureau`), Socket.io room manager, client-side prediction & reconciliation.
- **Milestone 2**: 4 toy plane archetypes, paints & stickers, Hangar 3D preview, procedural Web Audio sound effects.
- **Milestone 3**: Destructible household props, 8 toy power-ups (`rubber_missile`, `water_bomb`, `firecracker`, `glue_mine`, `turbo_battery`, `bubble_shield`, `repair_tape`, `magnet`), Sudden Death vacuum cleaner, best-of-3 rounds, Teams mode & bots.
- **Milestone 4**: Additional arenas (`La cuisine` with hinged fridge door, stove updraft & blender hazard; `Le jardin` with spinning lawn sprinkler & sandbox).
- **Audit Hardening & Fixes**:
  - Aligned `esbuild` with Vite 8, generated `package-lock.json`, fixed Render `NODE_ENV=production` build, cross-platform `npm start`.
  - Hardened Socket.io payloads, CORS origin validation, per-socket rate limiting, `Object.hasOwn` lookups, and mid-match plane switch prevention.
  - Added client auto-rejoin on reconnect, lobby-to-engine cosmetics sync, real server-measured RTT lag compensation, glue mine TTL expiry, vacuum killfeed credit, team bot balancing, dt-budget anti-speed-cheat, and packet-loss input smoothing.
  - Optimized 20 Hz snapshot payload size and added server unit tests + CI workflow.
