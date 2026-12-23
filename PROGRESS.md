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

16/12 : « Sauvegarde en ligne » faite (code pilote de 12 caractères, Paramètres → 💾) : progression, billes, carnet,
  records, avion et pseudo envoyés dans Upstash Redis (server/storage/kv.ts, client REST sans paquet ; routes
  server/cloudSave.ts sous /api/sauvegarde ; page src/cloudSave/ + src/components/CloudSavePanel.tsx). Clés
  « escadron: » + empreinte SHA-256 du code, 13 mois sans écriture = effacée. Sans UPSTASH_REDIS_REST_URL et
  UPSTASH_REDIS_REST_TOKEN sur Render : désactivée (mémoire en développement). /healthz indique « sauvegarde » et
  « upstash ». Écriture conditionnelle (base = savedAt vu par la page, 409 + fusion sinon), plafonds par jour
  (nouvelles sauvegardes, commandes Upstash), adresse via CF-Connecting-IP sur Render.
  Les deux variables sont posées sur Render (vérifié le 23/12 : /healthz répond « upstash: ok »).
  Couvre la piste « Sauvegarde transportable » du point 9.

23/12 : revue complète puis 9 bugs corrigés (tests : server/matchFlow.test.ts, server/clientAddress.test.ts,
  src/countedMatch.test.ts ; PROTOCOL 32) :
  - un match compte une seule fois, même après F5 sur le podium (matchId dans l'état du salon, src/countedMatch.ts) ;
    qui arrive sur le podium n'est ni au tableau ni au classement de la soirée (flewInMatch) ; vainqueur calculé
    comme sur le serveur (matchWinnerIds) ;
  - bots : délai avant le premier tir compté à chaque manche (roundElapsed, plus l'horloge du salon) ;
  - pouvoir, objet et tonneau pressés au compte à rebours ou une fois abattu : oubliés (dropQueuedActions) ;
  - « Rejouer » remet le bon nombre de bots ; un seul hôte même si quelqu'un entre pendant son F5 ;
  - dernier adversaire parti sans bots : fin du match, victoire de celui qui reste (lastPilotInRoom ; pas en Survie,
    ni en vol seul voulu) ;
  - musique revenue à son tempo après une mort subite ;
  - salons publics pleins : les suivants se retrouvent ensemble dans un second (publicRoomFor) ;
  - adresse du visiteur : CF-Connecting-IP partout sur Render (server/clientAddress.ts) ;
  - une page ne peut plus prendre une seconde place dans son salon avec un autre jeton.
  Proposé ensuite, au choix de l'utilisateur : lisibilité de la salle de bain et des avions lointains, prendre la
  place d'un bot en arrivant, classements en ligne (Upstash), Coupe de la maison.

➜ REPRENDRE ICI (9/12, suite) : chantier « Go pour » du 9/12 arrêté à la demande de l'utilisateur après le point
  « S : objets, modes et règles du jour » ; on reprendra une prochaine fois au point 7 ci-dessous.
  Fait et en ligne : souris capturée (trait de visée, virage selon l'écart, Clavier seul / Clavier + souris dans la
  pause) d812829 ; scores seuls après un abattage fb82b45 ; meubles fixes regroupés par matériau 47fabee ; matériaux
  d'avions partagés + pièces fixes fusionnées e49ccd9 ; ressenti en combat (onomatopées, épaves, doublés, alerte
  missile, catapulte, vibrations manette) f0690a0 ; six règles du jour (lune, mini-avions, turbo infini, avion
  surprise, ventilateurs à fond, aimants) 2cbc284 ; objets paillettes leurres, tonneau d'esquive, boomerang en carton
  3fb13e0 ; modes « Course armée » (armed_race, isRaceMode/raceLaps dans shared/objectives.ts), « Escalade des jouets »
  (toy_escalation : shared/escalation.ts + server/escalation.ts) et « Pétard à mèche » (firecracker_tag :
  shared/firecracker.ts + server/firecracker.ts + src/engine/firecracker3d.ts, RoomState.firecracker).
  235 tests, PROTOCOL 31. 12 objets, 10 modes + Premier vol, 13 réglages de règle du jour.
  Reste à faire, dans cet ordre (détail de chaque piste : « Pistes (9/12 soir) » plus bas) :
  7. S bots : Bots Auto, Bots à caractère, Nouvelles personnalités, L'As ennemi.
  8. S entre amis / spectateurs : Revanche, Pronostics, Carte souvenir, Saluts en vol, Coup de pouce, Vote du mode
     au salon public, Lien de partie préréglée, Équipes à la carte, Vue d'ensemble, Bandeaux du réalisateur.
  9. S progression : Trois étoiles par pièce, Médailles de course + fantôme de l'auteur, Maîtrise des avions, Défi
     de la semaine, Bilan de match enrichi, Sauvegarde transportable.
  10. S son, prise en main, saisons, divers : Speaker jouet, Musiques de saison, Impacts qui sonnent juste, Radio
      dans la pièce, Jingle de victoire personnel, Stand de tir, Astuces selon ta chute, Sous-titres sonores, La fève
      des rois, Week-ends à thème, Événements en direct du MJ, Quoi de neuf ?, Album photo du Carnet, Souffle au ras
      du sol, Éclairs de lumière, Klaxon / traînée / explosion au choix.
  11. Graphismes : crépuscule doré, effet maquette (tilt-shift), traces de bataille sur les meubles, fenêtres où il
      se passe quelque chose, avions qui s'usent pendant le match.
  12. Personnalisation : motifs de peinture, chapeaux et accessoires, blason d'escadrille dessiné au pixel (12×12).
  Le message final doit redonner la manip Render (variable MAITRE_DU_JEU_TOKEN).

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
  9/12 (soir) : repasse fluidité / robustesse faite (005fce9 : tonneau en ligne, plafond de salons, fermeture propre,
  second onglet ; f82d654 : avions distants sur l'heure du serveur, détail des avions lointains, HUD allégé,
  ombres et lampes de nuit, Three.js hors du premier chargement). 229 tests, PROTOCOL 26. Propositions et
  optimisations restantes : « Pistes (9/12 soir) » ci-dessous ; attendre le choix de l'utilisateur.
  8 pièces, 6 avions, 10 objets, 7 modes + Premier vol ; 229 tests ; PROTOCOL 26.
  Ensuite (demandé le 9/12, dans cet ordre) : décor de Noël (jusqu'au 6/1), « Règles du jour », accessibilité
  (daltoniens, texte plus grand, moins d'effets), 8e pièce « le salon » + klaxons, pouvoir propre à chaque avion
  + nouveaux objets + primes de série / d'aide, modes « Contagion » et « Vole la chaussette ».
  Pas encore essayé à plusieurs sur le site : vérifier le vol (plus de diagonale), la difficulté, la caméra
  qui penche. Hors chantier : décor de Noël (1/12 → 6/1), « Règles du jour » (mutateurs).

Pistes (9/12 soir, repasse par 2 agents : fluidité / robustesse, puis propositions) — rien n'est lancé :
  Optimisations restantes (mesurées, non faites) :
  - RoomState complet (~8 Ko) renvoyé à chaque abattage (6 à 8,6 Ko/s par joueur, re-rendu de toute l'App) :
    un petit message « room:score » (scores seulement) et React.memo sur le HUD.
  - Pièces : 104 à 276 meshes non fusionnés, jusqu'à 191 porteurs d'ombre (chambre, salon) : fusionner
    les meubles fixes par matériau et réserver les ombres aux grosses pièces (gros chantier).
  - Avions : textures d'autocollant et matériaux communs (verrière, garnitures) partagés entre avions ;
    fusion des pièces fixes d'un avion (6 à 10 appels de dessin au lieu de 16 à 37).
  - Snapshot : ids, décors cassables et bonus quasi fixes renvoyés à chaque envoi (~33 % du paquet).
  - Mesures : le serveur a plus de 10 fois de marge (0,1 à 0,55 ms par tick et par salon de 16 avions).
  Graphismes :
  - [M] Crépuscule doré : Un troisième moment au salon : Jour / Crépuscule / Nuit / Au hasard.
  - [M] Effet maquette (tilt-shift) : Flou de profondeur en haut et en bas de l'image et couleurs un peu poussées : la pièce a l'air d'une vraie maquette photographiée.
  - [S] Souffle au ras du sol : Voler bas soulève de la poussière sur le bureau, des feuilles au jardin, du sable dans le bac, des rides et des gouttes sur l'eau du bain, de la neige à Noël ; plus on est bas et rapide, plus le nuage est fort.
  - [M] Traces de bataille : Les bombes à eau laissent des auréoles mouillées, la colle des flaques, les explosions des marques noires, les billes de petits impacts sur les meubles, les confettis s'accumulent au sol.
  - [S] Éclairs de lumière : Chaque explosion, pétard, bombe lourde ou rafale éclaire un instant les meubles alentour ; spectaculaire la nuit, en Nuit noire et pendant la panne, où l'on repère un combat à ses flashs.
  - [M] Fenêtres vivantes : Dehors, ça bouge : nuages qui passent, oiseaux, branches qui oscillent ; la nuit, des phares de voiture balaient le plafond ; gouttes sur les vitres pendant l'averse du jardin, flocons derrière les vitres à Noël.
  - [M] Jouets qui réagissent : Le nounours tourne la tête vers l'avion le plus proche, les nains de jardin tremblent quand on les frôle, les pages des livres se soulèvent au passage, les rideaux ondulent au souffle, le canard tangue dans les remous.
  - [M] Avions qui s'usent : Pendant le match, la carlingue se raye, la peinture s'écaille et noircit, les autocollants se décollent et des impacts de billes apparaissent selon les dégâts ; un scotch réparateur laisse une vraie bande de scotch sur…
  Modes de jeu :
  - [S] Pétard à mèche : Un pilote tiré au sort porte un pétard allumé (mèche qui grésille, compte à rebours au-dessus de lui).
  - [M] Domination : trois zones : Rouges contre Bleus, trois bulles A, B et C fixes dans la pièce.
  - [L] Ballon de plage : Un grand ballon gonflable au centre et deux paniers à linge en guise de buts.
  - [M] Château fort : Une équipe défend un château en briques (tours, remparts, donjon avec barre de vie), l'autre l'attaque ; on inverse à la deuxième manche ; l'équipe qui rase le château le plus vite gagne.
  - [L] Escorte du petit train : Un petit train jouet (ou un bateau en papier tiré par une ficelle au jardin) avance sur un circuit à travers la pièce tant qu'un pilote de l'équipe escorte vole près de lui ; l'autre équipe doit l'arrêter avant le…
  - [M] Cache-cache dans le noir : Pièce en nuit noire : les cacheurs, feux éteints, se planquent dans les recoins (surplace autorisé) ; les chercheurs ont un phare et tirent.
  - [M] Tirelire : Chaque avion abattu lâche ses pièces de monnaie ; on les ramasse et il faut les rapporter à la tirelire de son équipe.
  - [M] Le roi de l'arène : Duels à 1 contre 1 pendant que les autres regardent : le gagnant reste, le suivant de la file entre.
  - [S] Course armée : La course d'anneaux en 3 tours, mais avec tirs, objets posés le long du parcours et pouvoirs.
  - [S] Escalade des jouets : Chaque abattage te fait passer à l'avion suivant, du bombardier blindé jusqu'à l'avion en papier fragile ; le premier qui abat quelqu'un avec le dernier avion gagne.
  - [S] Nouvelles règles du jour : Six variantes de plus au choix de l'hôte : Gravité lunaire (avions flottants), Mini-avions (cibles deux fois plus petites), Turbo infini, Avion surprise (un avion au hasard à chaque vie), Ventilateurs à fond, Tout le…
  Pièces, événements et décor :
  - [L] La cage d'escalier : Première pièce verticale : marches géantes, rampe à descendre en piqué, lustre qui se balance, tableaux, chaussons sur les marches, courant d'air de la porte d'entrée en bas, palier en haut.
  - [L] La cave : Casiers à bouteilles en tunnels, chaudière (courant chaud et flammes fatales), ampoule nue qui se balance et fait bouger les ombres, pots de confiture, vieux vélo, toiles d'araignée ; événement : une souris traverse, la…
  - [L] La salle de jeux : Piscine à balles (y plonger freine fort et cache l'avion), château gonflable qui fait rebondir au lieu d'abîmer, toboggan, voitures télécommandées qui roulent sur un circuit.
  - [M] Un événement pour chaque pièce : Bureau : l'imprimante crache des feuilles qui volent (obstacles légers).
  - [M] Variantes de pièces : Chaque pièce a une seconde disposition : bureau « veille d'examen » (piles de livres, tiroirs ouverts), cuisine « dîner de famille » (table mise), jardin « goûter d'anniversaire » (ballons, gâteau), garage «…
  - [M] Raccourcis secrets : Chaque pièce cache un passage : tuyau sous l'évier, trou de souris dans la plinthe, intérieur du piano, conduit d'aération du garage, cheminée qui débouche ailleurs.
  - [L] Deux pièces reliées : Pour les grosses parties (10-12) : la cuisine et le salon réunis par une porte ouverte, ou le garage et le jardin ; on se poursuit d'une pièce à l'autre.
  Avions et personnalisation :
  - [M] Fusée à eau : Pas de moteur continu : on pompe (gaz maintenus) pour monter la pression, puis la fusée part comme une flèche ; la jauge de pression remplace le turbo.
  - [M] Montgolfière jouet : Lente, énorme coque, monte et descend au brûleur, lâche des sacs de sable.
  - [M] Soucoupe en plastique : Un frisbee volant qui glisse de côté au lieu de virer, en tournant sur lui-même.
  - [M] Motifs de peinture : En plus de la couleur : damier, rayures de course, flammes, pois, camouflage, dents de requin, nuages, avec une seconde couleur au choix.
  - [S] Chapeaux et accessoires : Généraliser le bonnet de Noël : casquette, couronne, hélice sur la tête, lunettes d'aviateur, moustache, antennes, écharpe qui flotte au vent.
  - [M] Blason d'escadrille : Un petit éditeur de pixels (12×12, 4 couleurs) dans le hangar pour dessiner son emblème, peint sur l'aile et la dérive ; on peut copier le blason d'un ami pour former une escadrille.
  - [S] Klaxon, traînée et explosion au choix : Choisir son klaxon parmi ceux débloqués, la couleur de ses traînées d'ailes et de sa fumée, et le style de son explosion (confettis, plumes, bulles, étoiles).
  - [M] Atelier : réglages d'avion : Trois réglages par avion, chacun avec un prix : hélice à grand pas (+vitesse, -virage), blindage (+coque, -turbo), canon à grande cadence (+cadence, -dégâts).
  Objets et pouvoirs :
  - [S] Paillettes leurres et tonneau d'esquive : Nouvel objet : un nuage de paillettes qui fait changer de cible les missiles élastiques et la toupie qui te suivent.
  - [M] Nuage de farine : Un sac de farine qui éclate en gros nuage blanc pendant 6 s : on ne voit plus à travers, les bots perdent leur cible ; parfait pour s'échapper ou tendre une embuscade.
  - [M] Bulle de savon piège : Un tir lent : l'avion touché est enfermé 1,5 s dans une bulle qui flotte vers le haut (on peut lui tirer dessus), puis elle éclate.
  - [M] Ailier à remontoir : Un mini-avion mécanique t'accompagne 10 s, se place derrière toi et tire sur ce que tu vises.
  - [S] Boomerang en carton : Il part en arc de cercle et revient vers toi ; il touche à l'aller comme au retour.
  - [M] Objets propres à chaque pièce : Cuisine : sachet de pop-corn (rafale de grains).
  - [M] Deux pouvoirs au choix : Chaque avion propose deux pouvoirs (touche G), choisis au hangar : Jet = Rafale ou Postcombustion ; Planeur = Mousse fantôme ou Vol silencieux (moteur muet, absent de la mini-carte) ; Bombardier = Bombe lourde ou…
  Bots et IA :
  - [M] Ordres aux bots coéquipiers : Les messages d'équipe 5-8 commandent aussi les bots : « Couvre-moi !
  - [M] Bots qui se servent de la pièce : Les bots montent dans les courants chauds pour reprendre de la hauteur, se cachent derrière les meubles quand ils sont touchés, attirent leur poursuivant vers le ventilateur, la cuvette ou les flammes, passent sous le…
  - [S] Bots au niveau « Auto » : Un quatrième niveau qui s'adapte à chaque pilote : les bots visent plus souvent les meilleurs et ménagent ceux qui galèrent (moins précis contre eux).
  - [S] Bots à caractère : Chaque bot nommé a son avion, sa peinture, son style et ses réactions : Capitaine Brique (bombardier, chasseur, klaxonne quand il abat), Punaise (avion en papier, fuyard, « Oups !
  - [S] Nouvelles personnalités : En plus de chasseur / fuyard / embusqué : chasseur de primes (vise le pilote en série), ramasseur (fonce sur les objets et les utilise vite), garde du corps (protège le coéquipier le plus faible), casse-cou (rase-mottes…
  - [L] Survie : un boss par pièce et vagues sans fin : Le boss final change selon la pièce : araignée géante au grenier (descend au bout de son fil, tisse des toiles qui collent), corbeau au jardin (attaques en piqué), canard géant à la salle de bain (crache de l'eau),…
  - [S] L'As ennemi : De temps en temps (salon public, ou option de l'hôte), un bot d'élite au nom annoncé surgit avec une peinture unique : niveau au-dessus d'Expert, prime de 300 points et un autocollant pour qui l'abat.
  Progression et récompenses :
  - [M] Galons de pilote : De l'expérience à chaque partie (abattages, objectifs, aides, défis), 30 grades aux noms de jouets (Pilote en papier → As du coffre à jouets), galon visible à côté du nom au salon et au tableau ; chaque grade donne une…
  - [M] Exploits : 40 exploits dans le Carnet : abattre quelqu'un avec la toupie, gagner une manche sans tirer, passer le tiroir-tunnel au turbo, survivre à la chasse d'eau, coup de grâce au pétard, sauver 3 coéquipiers… chacun avec son…
  - [S] Trois étoiles par pièce : Chaque pièce a sa fiche : une étoile pour un match gagné ici, une pour ses 3 billes dorées, une pour un défi propre (casser toutes les tirelires du bureau, battre l'or en course…).
  - [S] Médailles de course et fantôme de l'auteur : Chaque circuit a ses temps bronze, argent, or et « auteur » ; le fantôme de référence du créateur est fourni pour chaque pièce, à battre.
  - [S] Maîtrise des avions : Chaque avion a son niveau (1 à 10) gagné en volant avec lui ; récompenses propres : tableau de bord doré, hélice chromée, traînée spéciale, titre « Spécialiste du biplan ».
  - [S] Défi de la semaine : En plus des 3 défis du jour, un gros défi hebdomadaire identique pour tous (30 abattages au biplan, argent sur 3 circuits, Survie en Expert…) avec un autocollant daté de la semaine.
  - [S] Bilan de match enrichi : Précision du tir, dégâts infligés, objet favori, distance volée, plus longue série ; nouveaux titres : Tireur d'élite, Pacifiste (gagne sans abattre), Chasseur de primes, Ange gardien (sauvetages).
  - [S] Sauvegarde transportable : Un bouton du Carnet exporte toute la progression (billes, déblocages, carnet, records et fantômes) dans un petit fichier ou un code, à recharger sur un autre PC ou navigateur.
  Entre amis :
  - [S] Revanche ! : Le jeu repère ta « bête noire » (celui qui t'a le plus abattu ce soir) : une petite icône la marque pour toi, et l'abattre rapporte une prime « Revanche » annoncée à tous.
  - [S] Pronostics des spectateurs : Abattu ou spectateur, tu paries des jetons fictifs sur le vainqueur de la manche (touches 1-4 sur les pilotes proposés) ; les meilleurs pronostiqueurs apparaissent au tableau de la soirée.
  - [S] Carte souvenir de la soirée : En quittant le salon (ou par un bouton), une belle image : les pilotes, leurs victoires de la soirée, les titres gagnés, la plus belle photo prise automatiquement pendant un coup de grâce.
  - [S] Saluts en vol : Des touches de salut : battement d'ailes, looping avec traînée en cœur, tonneau à confettis, pouce au-dessus de l'avion ; visibles par tous, et les avions du podium saluent aussi.
  - [S] Coup de pouce : Option de l'hôte « Équilibrer » : un peu plus de coque ou une bulle d'apparition pour ceux qui gagnent rarement ce soir, un léger handicap pour le vainqueur de la manche précédente ; une icône le signale.
  - [S] Vote du mode au salon public : Le salon public vote déjà pour la pièce ; on vote aussi pour le mode parmi trois propositions (Contagion, Chaussette, Roi du ciel, Survie…), adaptées au nombre de pilotes.
  - [S] Lien de partie préréglée : Le lien d'invitation peut emporter les réglages (mode, pièce, bots, règle du jour) : la bande garde en favori « notre partie du vendredi » et retombe toujours sur les mêmes réglages.
  - [S] Équipes à la carte : L'hôte nomme les équipes (« Les Chaussettes » contre « Les Torchons ») et peut lancer un tirage équilibré selon les victoires de la soirée ; un capitaine voit les signalements en plus grand.
  - [M] Défi par fantôme : « Bats mon temps au garage » : un fichier ou un lien contient ton fantôme de course ; l'ami le charge et court contre lui, puis renvoie le sien.
  Spectateur et rediffusions :
  - [M] Meilleurs moments du match : Au podium, un montage de 20 s des 3-4 plus belles actions détectées automatiquement (doublé, abattage de loin, sauvetage, frôlement du ventilateur, coup de grâce), avec ralentis et nom du pilote.
  - [L] Rediffusion complète : Enregistrer tout le match (option) et le revoir depuis le Carnet : timeline, pause, ralenti, caméra sur n'importe quel pilote, réalisateur ; fichier à partager.
  - [M] Caméra libre et mode photo : En spectateur ou en solo : caméra drone (ZQSD + souris), temps figé en solo, profondeur de champ, filtres (sépia, BD), puis C pour la photo.
  - [S] Vue d'ensemble : Pour les spectateurs, une vue plongeante sur toute la pièce, avec noms, coques et traînées des 5 dernières secondes ; une touche pour basculer.
  - [S] Bandeaux du réalisateur : En spectateur, des bandeaux façon télé : « Duel serré entre Léa et Capitaine Brique », « Tom n'a plus que 10 % de coque », « Série de 5 pour Punaise !
  Son et musique :
  - [M] Musique qui suit l'action : L'air de la pièce a trois couches : calme (on se cherche), combat (ennemi proche, tirs : percussions et basse), danger (coque sous 35 %, aspirateur : tempo et notes plus tendus) ; transitions à la mesure.
  - [S] Speaker jouet : Une voix d'annonceur (option) : « Doublé !
  - [S] Musiques de saison : Pendant le décor de Noël, chaque air de pièce passe en version grelots, célesta et cloches ; plus tard orgue et clavecin pour Halloween.
  - [S] Impacts qui sonnent juste : Une bille ne sonne pas pareil sur le bois du bureau, le métal des étagères, le carrelage, la peluche du nounours ou l'eau du bain ; particules assorties (copeaux, étincelles, gouttes, duvet).
  - [S] Radio dans la pièce : La musique sort vraiment d'un objet : radio-réveil de la chambre, poste du garage, télé du salon, transistor du jardin ; tirer dessus change de morceau ou la casse jusqu'à la manche suivante.
  - [S] Jingle de victoire personnel : Chacun choisit (parmi ceux débloqués) l'air qui joue quand il gagne une manche ou monte sur le podium.
  Ressenti en combat :
  - [S] Onomatopées de BD : À l'impact surgissent de grands mots dessinés : « PAF !
  - [S] Chute en vrille et épaves : Un avion abattu ne disparaît plus d'un coup : il part en vrille en fumant une seconde, s'écrase sur le meuble en dessous dans une gerbe de confettis, et son épave grise reste posée jusqu'à la fin de la manche.
  - [S] Micro-arrêt et flash de touche : Quand tu abats quelqu'un, l'image se fige 60 ms ; l'avion touché clignote en blanc à chaque bille reçue.
  - [M] Rase-mottes récompensé : Voler tout près d'un meuble, du sol ou entre deux obstacles recharge le turbo plus vite et affiche « Rase-mottes !
  - [S] Vibrations de la manette : Secousses dosées : tir léger, touché fort, abattage en double, explosion proche, ronronnement au turbo.
  - [S] Doublé, triplé ! : Abattre 2 ou 3 avions en moins de 4 s déclenche une annonce à tous et une prime (+50 / +100), avec un jingle.
  - [S] Alerte de verrouillage : Un bip qui s'accélère quand un missile élastique ou une toupie te suit, une flèche dédiée au bord de l'écran, et un voyant qui clignote sur le tableau de bord en vue cockpit.
  - [S] Départ en catapulte : Pendant le compte à rebours, chaque avion est tendu sur une catapulte à élastique ou un ressort ; au « Partez !
  - [S] Chiffres de dégâts : Option : de petits chiffres (« -12 ») s'envolent de l'adversaire touché, plus gros et rouges sur un coup critique ou fatal.
  Prise en main et accessibilité :
  - [M] École de pilotage : Après le Premier vol, 8 leçons courtes avec médailles : esquiver un missile en tonneau, monter dans un courant chaud, viser en anticipation une cible qui bouge, semer la toupie au turbo, utiliser le pouvoir de chaque…
  - [S] Stand de tir : Vol libre seul dans n'importe quelle pièce, avec n'importe quel avion et sans chrono : ballons-cibles qui bougent, mannequins d'avions, objets à volonté, compteur de précision.
  - [M] Pilote assisté : Option pour les débutants et les enfants : l'avion évite tout seul murs et meubles (correction douce), garde son altitude quand on lâche les touches et règle ses gaz.
  - [S] Astuces selon ta chute : À la réapparition, une astuce liée à ce qui vient d'arriver : crash → « le frein resserre les virages » ; missile → « un tonneau au dernier moment le fait décrocher » ; aspirateur → « reste dans le cercle » ; plus une…
  - [S] Sous-titres sonores : Pour jouer sans le son : petits pictogrammes au bord de l'écran pour le chat qui arrive, la chasse d'eau, un missile, un klaxon, un avion qui approche par derrière.
  Événements et saisons :
  - [M] Calendrier des saisons : Généraliser le décor de Noël : Halloween (citrouilles qui s'allument, toiles, fantômes en drap, bonbons à ramasser), Pâques (œufs cachés comme les billes), été (piscine gonflable au jardin, glaçons, ventilateurs),…
  - [S] La fève des rois : Du 6 au 31 janvier, une fève est cachée chaque jour dans une pièce.
  - [S] Week-ends à thème : Chaque week-end, une règle du jour est imposée dans le salon public (« Week-end Pluie d'objets », « Week-end des missiles ») avec un défi et un autocollant datés.
  - [S] Événements en direct du Maître du jeu : Le Maître du jeu peut déclencher dans un salon : le chat, la panne, une pluie d'objets d'une minute, l'As ennemi, le boss de Survie en invité surprise, ou faire tomber la nuit.
  Autres : envie de revenir :
  - [S] Quoi de neuf ? : Après une mise à jour, l'écran titre montre un petit panneau illustré des nouveautés (nouvelle pièce, nouvel objet), avec un bouton « Essayer » qui prépare directement la bonne pièce ou le bon mode.
  - [S] Album photo du Carnet : Les photos (C) et clips (X) sont aussi rangés dans un album du Carnet, avec la date, la pièce et les pilotes présents ; on les revoit et on les télécharge plus tard.
  Top 10 (valeur / effort) :
  1.
  2.
  3.
  4.
  5.
  6.
  7.
  8.
  9.
  10.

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
