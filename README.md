# Escadrille Jouet

Jeu de combat aérien arcade en 3D, multijoueur en ligne, aux commandes d’avions jouets miniatures (envergure ~10 cm)
dans des pièces de la maison à taille géante. Pensé d’abord pour PC (clavier, souris ou manette).

---

## Sommaire

- [Jouer](#jouer)
- [Commandes](#commandes)
- [Paramètres du joueur](#paramètres-du-joueur)
- [Graphismes](#graphismes)
- [Ajouter tes propres musiques](#ajouter-tes-propres-musiques)
- [Régler l’équilibrage](#régler-léquilibrage)
- [Développement](#développement)
- [Mise en ligne sur Render](#mise-en-ligne-sur-render)

---

## Jouer

### Modes de jeu (choisis par l’hôte dans le salon)

| Mode | Principe |
|---|---|
| **Dernier avion en vol — Chacun pour soi** | Le dernier avion encore en vol gagne la manche. Au bout de 4 minutes, l’aspirateur géant (mort subite) rétrécit la zone. |
| **Dernier avion en vol — Équipes** | Rouges contre Bleus ; la dernière équipe en vol gagne. Les équipes vides sont rééquilibrées automatiquement. |
| **Course d’anneaux** | Passer dans les anneaux dans l’ordre (anneau doré), 2 tours, sans tir. Un crash ramène à l’anneau précédent. Jouable seul ; le meilleur temps de chaque pièce est gardé sur l’appareil, avec son **fantôme** : la course du record revole en avion translucide aux parties suivantes, et le panneau affiche le temps à battre. |
| **Roi du ciel** | Marquer dans la zone : plein tarif seul, **moitié si elle est disputée** (seul l’avion le plus proche du centre marque alors). Le premier à 30 s gagne. La zone, toujours en plein ciel, change de place toutes les 30 s ; réapparitions illimitées. |
| **Survie** | Tous ensemble (bots compris) contre **8 vagues** de mouches (rapides, en zigzag, elles piquent au contact) et de drones jouets (lents, font du surplace pour tirer). Les vagues grossissent avec leur numéro et le nombre de pilotes ; 50 points de bonus et un répit entre deux vagues, le temps de choisir **une carte d’amélioration sur trois** (touches 1, 2, 3 ou clic : tir plus rapide, grosses billes, canon ventilé, canon long, coque renforcée, vie de rechange qui ramène un pilote tombé, pièces détachées, anti-moustique, bulle de départ ; elles se cumulent). La **vague finale** est menée par le **Bourdon géant**, un boss énorme dont la coque grandit avec le nombre de pilotes : il appelle des mouches en renfort et, une fois blessé, lance des salves de dards tout autour de lui. Gagné quand il tombe (rejoué au ralenti), perdu quand plus personne n’a de vie. |
| **Contagion** | Un « patient zéro » (deux à partir de 9 joueurs) part en **mouche**. Les mouches n’ont ni canon ni objet : elles **piquent** en fonçant sur les pilotes. Un pilote abattu (ou écrasé) revient en mouche, avec une coque plus solide que celles de la Survie. Les pilotes ne se touchent pas entre eux. Les pilotes encore en vol au bout de **2 min 30** gagnent la manche ; s’il n’en reste plus, ce sont les patients zéro. Réapparitions illimitées ; chacun retrouve son avion à la manche suivante. |
| **Vole la chaussette** | Rouges contre Bleus, une **chaussette** à chaque base (les deux points dégagés les plus éloignés de la pièce). Traverser la chaussette adverse la prend ; la rapporter à sa base **pendant que la sienne y est** marque une capture. Le porteur n’a pas de turbo ; abattu, il lâche la chaussette : un avion de l’équipe qui l’a perdue la renvoie en la touchant, sinon elle revient seule au bout de 15 s. Première équipe à **3 captures** (ou la meilleure au bout de 4 minutes). Réapparitions illimitées près de sa base. |
| **Course armée** | La course d’anneaux en **3 tours**, mais tout est permis : tirs, objets posés le long du parcours (à mi-chemin entre les anneaux) et pouvoirs. Abattu, on repart de son dernier anneau. |
| **Escalade des jouets** | Chacun pour soi. Tout le monde part en **bombardier blindé** ; chaque avion abattu fait passer au suivant : biplan, hélicoptère, jet, planeur, puis l’**avion en papier**. Le premier qui abat quelqu’un avec l’avion en papier gagne la manche (sinon, le plus haut sur l’échelle au bout de 5 minutes). Réapparitions illimitées, on ne redescend jamais. |
| **Pétard à mèche** | Un pilote porte un **pétard allumé** (mèche de 18 à 30 s). Il le refile en **touchant** un autre avion ou en lui **tirant dessus** (les tirs ne font pas de dégâts) ; pas de retour immédiat à celui qui vient de le passer. Mèche au bout : le porteur explose et sort de la manche, les autres marquent 25 points, un nouveau pétard s’allume. Le **dernier pilote en lice** gagne. Les crashs ne coûtent qu’une réapparition. |

Les matchs se jouent en 3 manches (une seule en Survie). Le salon permet aussi de choisir la pièce, le nombre de vies,
le nombre de joueurs, les bots (et leur niveau : **Facile**, **Normal**, **Expert**) et le tir allié en équipes.

**Règles du jour** (au choix de l’hôte dans le salon, rappelées au compte à rebours et dans le panneau du joueur) :

| Règle | Effet |
|---|---|
| 🥛 **Coques en verre** | Un tiers de coque pour chaque pilote : deux ou trois plombs suffisent. |
| 🎁 **Pluie d’objets** | Un objet tombe du plafond toutes les 2 s (il se pose sur le sol ou le meuble en dessous et disparaît au bout de 20 s), et les points lumineux se rechargent en 3 s. |
| 🚀 **Que des missiles** | Pas de mitrailleuse : le tir (comme la touche d’objet) lance des missiles élastiques ; on en a 3, ils reviennent tout seuls et les objets ramassés n’en sont plus que des boîtes. |
| 🌑 **Nuit noire** | La pièce de nuit, lumières baissées : on se repère aux feux des avions. |
| 🐈 **Chat en folie** | Le chat traverse la pièce sans arrêt, dans un sens puis dans l’autre (pas d’autre événement). |
| 🎲 **Surprise** | Une de ces règles tirée au sort à chaque manche (jamais deux fois la même d’affilée). |

Le Premier vol n’a pas de règle du jour, et la Course d’anneaux pas de « Que des missiles »
([`shared/dayRules.ts`](shared/dayRules.ts)).

**Premier vol** (bouton de l’écran titre, mis en avant tant qu’il n’a pas été terminé) : vol guidé seul dans le
bureau, en 9 étapes qui avancent dès que le geste est fait (diriger, gaz, turbo, tonneau, casser la tirelire, ramasser
puis utiliser un objet, vue cockpit). Les consignes affichent tes propres touches.

### Les avions

| Avion | Caractère | Pouvoir (touche **G**) |
|---|---|---|
| **Jet en plastique** | polyvalent, vif et équilibré | 🔥 **Rafale** : 4 s de tir plus rapide, sans surchauffe (recharge 18 s) |
| **Biplan à remontoir** | ultra maniable, idéal dans les virages serrés | 🔑 **Remontoir** : canon refroidi, turbo plein et +15 de coque d’un coup (16 s) |
| **Planeur en mousse** | très rapide mais fragile aux chocs | 👻 **Mousse fantôme** : 2,5 s pendant lesquelles les tirs le traversent, à moitié transparent (20 s) |
| **Bombardier en métal** | lourd, blindé, canons lourds à billes | 💣 **Bombe lourde** : une grosse bombe qui tombe et explose autour d’elle (15 s) |
| **Hélicoptère jouet** | fait du **surplace** (frein à fond = immobile) et monte à la verticale : parfait pour tenir une zone | 🌀 **Rotor bouclier** : bouclier de 35 points pendant 4 s (18 s) |
| **Avion en papier** | le plus rapide de tous (turbo 160) mais le plus fragile (62 PV) | 🌬️ **Vent arrière** : 3,5 s à pleine vitesse sans vider le turbo (14 s) |

Le pouvoir se recharge tout seul (jauge en bas à droite, « Prêt · G » quand il est disponible) et revient plein à
chaque nouvelle vie ; les bots s’en servent aussi. Pas de pouvoir dans la course ni dans le Premier vol.

### Les objets

Missiles élastiques (à tête chercheuse, x2), bombe à eau, pétard, mine de colle, pile turbo, bulle bouclier, scotch
réparateur, aimant, et deux petits nouveaux :

- 🎯 **Fléchettes** (x3) : très rapides et tout droit, une piqûre sèche à qui se trouve dans le viseur.
- 🌀 **Toupie volante** : lente mais tenace, elle tourne en l’air et poursuit l’ennemi le plus proche pendant 10 s
  (le turbo permet de la semer).

### Les primes

Un avion abattu rapporte 100 points ; en plus :

| Prime | Quand | Gain |
|---|---|---|
| 🔥 **Série** | 3, 5, 8 avions abattus sans tomber (puis tous les 4) | +50 / +100 / +150 et un peu de coque (10 / 15 / 20) ; annoncée à tous |
| 🛑 **Fin de série** | abattre un pilote qui en était à 3 ou plus | +75 ; annoncée à tous |
| 🤝 **Aide** | avoir touché l’avion dans les 6 s avant qu’un autre l’abatte | +50 et une « aide » au tableau des scores |
| 🛟 **Sauvetage** | abattre l’ennemi qui venait (moins de 3 s) de toucher un coéquipier | +50 |

Chaque pilote voit ses propres primes au milieu de l’écran, avec un petit carillon.

### Les pièces

- **Le bureau** — clavier canyon, tiroir tunnel, tours de briques, ventilateur oscillant.
- **La cuisine** — îlot tunnel, frigo qui s’ouvre quand il veut, courant chaud des plaques, mixeur mortel, et un
  **grille-pain qui éjecte ses toasts** de temps en temps (ils cognent ; plus de toasts une fois le grille-pain cassé).
- **Le jardin** — arroseur rotatif, bac à sable, niche, nains de jardin, **balançoire dont les sièges se balancent**.
- **Le grenier** — charpente à slalomer, malle, cheval à bascule, courant d’air de la lucarne, toile d’araignée mortelle.
- **La chambre d’enfant** — un **mobile qui tourne** au plafond et un **petit train en marche** autour du tapis (des
  obstacles qui bougent : ils cognent), lit, armoire, nounours, coffre à jouets, brise de la fenêtre.
- **La salle de bain** — la **vapeur** du bain fait monter les avions, un **canard** en plastique flotte (il se casse), un
  **vrai miroir** reflète la partie, et gare aux **toilettes** : plonger dans la cuvette est fatal.
- **Le garage** — vélo **suspendu au plafond**, établi et panneau à outils, étagères en métal, et la **porte de garage**
  qui se ferme et s’ouvre grand toute seule : les **rafales** (et les feuilles) suivent son ouverture.
- **Le salon** — canapé sous les fenêtres (un **courant d’air** en descend), table basse sur le tapis, **télé** qui
  passe un dessin animé, **feu de cheminée** (l’air chaud fait monter les avions, mais les flammes sont fatales),
  bibliothèque, fauteuil, lampadaire et un **ventilateur au plafond** dont les pales tournent (elles cognent).

Des **événements** surviennent en cours de partie : un chat géant traverse la pièce (obstacle qui bouscule les avions,
et qui **donne des coups de patte** à ceux qui passent devant lui), ou le courant saute quelques secondes. Quatre
pièces ont en plus **leur propre événement** :
- salle de bain : la **chasse d’eau aspire** les avions vers la cuvette (fatale) ;
- jardin : une **averse** plaque les avions vers le sol et assombrit le ciel ;
- grenier : des **chauves-souris** sortent de la lucarne et volent sous le toit (elles mordent un peu) ;
- garage : la porte se relève et **la voiture rentre** se garer au milieu, puis ressort (attention au capot).

**Décor de Noël** (automatique du 1er décembre au 6 janvier, d’après la date de l’ordinateur) : guirlandes
lumineuses qui clignotent le long des murs (sous les combles au grenier, sur la clôture au jardin), cadeaux emballés
au sol, neige qui tombe sur le jardin avec des plaques blanches sur la pelouse et sur les meubles, et un bonnet de
Père Noël sur chaque avion ([`src/engine/christmasDecor.ts`](src/engine/christmasDecor.ts)). Pour le voir hors
saison : ajouter `?noel=1` à l’adresse (`?noel=0` pour l’enlever).

**Billes dorées** : trois billes dorées sont cachées dans chaque pièce (sous les meubles, derrière un carton, au
milieu du mobile…). Il suffit de passer dedans pour la ramasser ; trouver les 24 débloque la peinture **Bille d’Or**.
Le compte est dans le hangar.

**De jour ou de nuit** : dans le salon, l’hôte choisit le **moment** (Jour, Nuit ou Au hasard, tiré à chaque match ;
le salon public est « Au hasard »). La nuit, la lune éclaire par la même fenêtre que le soleil, le ciel des fenêtres
est étoilé, les lampes de la pièce s’allument (plafonnier, lampe de chevet, néons…) et les feux des avions brillent
davantage ; au jardin, la lune, les étoiles, des lucioles et une guirlande le long de la palissade. Seul le décor
change, pas les règles.

**Musique et jingles** : chaque pièce a son air en vol (« Marche des jouets » au bureau, « Polka des casseroles » à la
cuisine, « Brise du jardin », « Mystère au grenier », « Le petit train » dans la chambre, « Bulles et canards » à la
salle de bain, « Rock du garage », « Au coin du feu » au salon), un peu plus lent et feutré la nuit. De courts jingles marquent le compte à rebours,
le départ, une manche gagnée ou perdue, la fin du match, les vagues de la Survie et les objets débloqués.

### Pendant la partie

- **Viseur** : la croix suit le nez de l’avion (là où partent vraiment les balles) ; une **marque en X** s’allume à
  chaque touche (rouge et plus grande quand le coup abat l’adversaire).
- **Quand on est touché** : une **flèche rouge** au bord du viseur indique d’où vient le tir, l’écran rougit un
  instant, puis bat comme un cœur quand la coque passe sous 35 %.
- **Ombre sous chaque avion** : une tache sombre sur le meuble ou le sol juste en dessous, qui grossit et pâlit
  avec l’altitude, pour juger la hauteur et la distance d’un adversaire.
- **Caméra vivante** : en vue poursuite, l’image penche un peu avec l’avion et regarde dans le virage ; elle zoome
  d’un coup quand on abat quelqu’un et s’élargit au déclenchement du turbo (inclinaison à couper dans *Paramètres*).
- **Objets visibles** : chaque avion porte l’objet ramassé — missiles, pétards ou colle sous les ailes (un par usage
  restant), bombe à eau, pile, bulle, scotch, aimant, fléchettes ou toupie sous le ventre. Les objets lancés laissent leur trace (fumée du
  missile, mèche du pétard, gouttes) et leur fin se voit (pop, explosion et confettis, flaque de colle).
- **Bonus lisibles** : chaque bonus flottant montre son pictogramme (le même que dans la case objet du HUD), fait un
  « pop » coloré quand quelqu’un le prend et brille pendant la panne.
- **Feux de navigation** : rouge au bout de l’aile gauche, vert à droite, flash blanc à la queue — on voit de loin
  dans quel sens vole un avion ; ils s’allument fort quand le courant saute.
- **Messages rapides** partout (salon, vol, podium) : touches **1** à **4** pour toute la salle (« Bien joué ! »,
  « Oups ! », « À l’aide ! », « On y va ! »), **5** à **8** pour sa seule équipe (« Couvre-moi ! », « Je m’en
  occupe ! », « Regroupez-vous ! », « Attention derrière ! ») ; dans le salon et sur le podium, des boutons font
  la même chose. Affichés quelques secondes, au nom et à la couleur du pilote.
- **Signaler un ennemi** (touche **F**) : l’adversaire le plus proche du viseur est marqué « repéré » pendant
  5 secondes pour toute l’équipe (nom visible de loin, flèche jaune au bord de l’écran), avec un petit bip.
- **Klaxon** (touche **H**) : chaque avion a son klaxon de jouet (bip-bip du jet, sonnette du biplan, couinement du
  planeur, corne grave du bombardier, sirène de l’hélicoptère, langue de belle-mère de l’avion en papier), entendu
  par toute la salle depuis l’avion, avec un 📯 devant son nom (une fois toutes les 1,2 s au plus).
- **Revoir l’action** (touche **R** une fois abattu) : rediffusion des 5 secondes avant la chute, caméra derrière celui
  qui t’a abattu ; **R** pour revenir au direct.
- **Spectateur « réalisateur »** : une fois hors de la manche (ou en attendant de réapparaître), la caméra choisit
  toute seule le pilote le plus intéressant (un duel serré, un avion qui vient de toucher ou d’être touché, un autre à
  bout de coque), le garde au moins 4 secondes, passe à son vainqueur s’il tombe et change d’angle toutes les
  4,5 secondes (derrière, de côté, d’en haut, de face). **V** (touche caméra) ou **←** / **→** pour choisir soi-même
  le pilote suivi, **V** pour rendre la main au réalisateur.
- **Coup de grâce** : quand une manche se gagne en abattant le dernier adversaire, tout le monde revoit ce dernier
  tir au ralenti (de plus en plus lent autour de l’impact), caméra derrière le tireur, avant la manche suivante ;
  **R** pour passer.

### Salon, invitations

- **Partie rapide** : tout le monde arrive dans le même salon public, même en cours de match (on regarde la manche en
  cours, puis on rejoint le combat à la suivante ; en course et au roi du ciel, on vole tout de suite). S’il est plein, un second
  s’ouvre et les suivants s’y retrouvent. Ce salon
  **vit tout seul** : la partie démarre d’elle-même 25 secondes après l’arrivée du premier pilote (5 secondes dès que
  tous les invités sont prêts), et les pilotes **votent pour la pièce suivante** parmi trois (dans le salon avant la
  première partie, puis sur le podium, 16 secondes, avant un court retour au salon de 12 secondes) ; sans vote, la
  pièce est tirée au sort parmi les trois.
- **Salon privé** : un code à 5 lettres. Le bouton **Inviter** partage (ou copie) un lien `…/?salon=CODE` qui fait
  rejoindre directement.
- **En fin de match**, l’hôte choisit **Rejouer** (mêmes réglages) ou **Retour au salon** : tout le monde y revient
  ensemble pour changer de pièce, de mode, de bots ou d’avion, sans recréer de salon.
- **Victoires de la soirée** : le salon garde, tant qu’il est ouvert, les parties jouées et gagnées par chacun
  (l’équipe gagnante entière en équipes, les pilotes s’ils battent la Survie, sinon le premier du classement) et
  affiche le tableau dans le salon d’attente, médailles comprises ; un pilote qui recharge garde sa ligne.
- **Rechargement (F5) ou coupure** : on revient tout seul dans son salon, et en pleine partie dans son avion, avec
  ses vies et son score. Pendant la coupure, l’avion vole en **pilote automatique** (il évite les murs mais ne tire
  pas), son nom porte un ⏳ et le salon affiche « Reconnexion… » ; l’hôte garde son rôle 12 secondes, le temps de
  revenir. Au-delà de 30 secondes, le pilote quitte le salon.
- **Outils de l’hôte** (salon d’attente, sur la ligne de chaque pilote) : 👑 **passer la main** (donner le rôle
  d’hôte) et, en salon privé, ✕ **retirer** un pilote (il ne peut pas revenir avant 5 minutes). Le salon public n’a
  pas de propriétaire : seul le Maître du jeu y retire quelqu’un.

### Maître du jeu (propriétaire du site)

Un panneau réservé au propriétaire, ouvert par un **jeton secret** réglé sur Render (il n’est jamais dans le code ni
envoyé aux joueurs ; le serveur le compare en temps constant et bloque une adresse après 5 jetons faux en
15 minutes). Une fois connecté (Paramètres → **🎩 Maître du jeu**, puis le bouton 🎩 du salon) :

- tous les salons ouverts, en direct, avec leurs pilotes ;
- **retirer** un pilote de n’importe quel salon, ou le **bannir** 30 minutes ou 24 heures (son onglet et sa
  connexion ; les bannissements s’effacent à chaque nouvelle mise en ligne) et lever un bannissement ;
- **lancer** une partie, **renvoyer au salon** d’attente ou **fermer** un salon (tout le monde revient au menu) ;
- **prendre la main** dans son propre salon (devenir l’hôte, donc régler mode, pièce, bots, vies…) ;
- envoyer un **message à tous les pilotes** (une ligne en haut de l’écran, 140 caractères).

Mise en place, une seule fois :

1. Invente un jeton d’au moins 16 caractères (par exemple une phrase sans espaces, ou la sortie de
   `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`).
2. Sur [dashboard.render.com](https://dashboard.render.com), ouvre le service **escadron** → onglet **Environment** →
   **Add Environment Variable** : clé `MAITRE_DU_JEU_TOKEN`, valeur = ton jeton → **Save Changes** (Render
   redéploie tout seul, environ 2 minutes).
3. Sur le site : **Paramètres** → **🎩 Maître du jeu** → colle le jeton → **Se connecter** (« Se souvenir sur cet
   appareil » le garde dans ce navigateur ; **Oublier le jeton** l’efface).

Pour changer de jeton : modifie la variable sur Render (les anciens jetons ne marchent plus après le redéploiement).
Sans la variable (ou avec moins de 16 caractères), le panneau répond que le Maître du jeu n’est pas activé.

### Progression

Certaines peintures et autocollants se débloquent en jouant (progression enregistrée dans le navigateur, et en ligne
avec un code pilote, voir « Sauvegarde en ligne » ; le hangar affiche ce qu’il reste à faire pour chaque objet) :

| Objet | Condition |
|---|---|
| Peinture Orange Mandarine | 2 matchs joués |
| Autocollant Cœur | 3 matchs joués |
| Peinture Rose Bonbon | 5 matchs joués |
| Peinture Blanc Nacré | 10 avions abattus |
| Autocollant Flamme | 15 avions abattus |
| Peinture Violet Galaxie | 1 match gagné |
| Autocollant Couronne | 2 matchs gagnés |
| Peinture Or Trophée | 3 matchs gagnés |
| Peinture Bille d’Or | les 24 billes dorées cachées dans les pièces ([`src/goldenMarbles.ts`](src/goldenMarbles.ts)) |
| Autocollant Boussole | 6 défis du jour réussis |

**Carnet de vol** (bouton « Carnet » du menu) : trois **défis du jour** (les mêmes pour tout le monde, tirés d’après
la date et renouvelés à minuit : abattre 5 avions, jouer 3 parties, finir sur le podium, une partie de Survie…), la
série de jours avec au moins un défi réussi, les totaux et les 20 dernières parties. Tout reste dans le navigateur
([`src/flightLog.ts`](src/flightLog.ts)) ; un défi réussi s’affiche sur le podium.

**Photo et clip** : **C** télécharge une photo de la vue 3D (PNG, avec la pièce et la date dans un coin), **X**
démarre puis arrête un clip vidéo avec le son du jeu (15 secondes au plus, WebM ; MP4 sur Safari). Aussi depuis le
menu pause. L’interface (scores, jauges) n’apparaît pas sur les images.

En fin de match : podium 3D et titres (As du jour, Kamikaze, Ramasse-tout, Démolisseur, Increvable).
Les seuils se règlent dans [`src/progression.ts`](src/progression.ts).

### Sauvegarde en ligne (code pilote)

La progression vit d’abord **dans le navigateur** (`localStorage`) : un redémarrage ou un redéploiement du serveur
Render ne l’efface pas, mais vider les données du navigateur, la navigation privée ou un autre appareil repartent de
zéro. Pour l’éviter, **Paramètres → 💾 Sauvegarde en ligne → Créer mon code pilote** : un code de 12 caractères
(`ABCD-EFGH-JKMN`, sans O, I ni L) à noter. Sur un autre appareil : **J’ai déjà un code pilote** → **Récupérer**.

- Ce qui part en ligne : compteurs et objets débloqués, billes dorées, carnet de vol, records de course, avion
  choisi et pseudo. Les réglages (touches, son, graphismes) et les fantômes de course restent sur chaque appareil.
- Envoi automatique quelques secondes après chaque changement (fin de match, bille trouvée…), et à la fermeture de
  la page ; à l’ouverture, la sauvegarde en ligne est fusionnée avec celle de l’appareil (on garde le meilleur des
  deux : compteurs les plus hauts, toutes les billes, meilleur temps de chaque course, tout l’historique).
- Rien n’est écrasé à l’aveugle : chaque envoi indique la version en ligne sur laquelle l’appareil se base ; si un
  autre appareil a écrit entre-temps, le serveur la renvoie, la page fusionne puis renvoie.
- Le serveur ne garde qu’une empreinte (SHA-256) du code, jamais le code lui-même ; qui a le code peut lire et
  écraser la sauvegarde. Une sauvegarde non mise à jour pendant 13 mois s’efface toute seule.
- Limites : 20 lectures et 12 écritures par minute et par adresse, 5 nouvelles sauvegardes par jour et par adresse
  (200 en tout), 16 Ko par sauvegarde et 8 000 commandes Upstash par jour pour tout le jeu (de la marge pour les
  autres sites sur la même base) ; un envoi identique au précédent ne coûte rien. Sur Render, l’adresse est celle
  que donne Cloudflare (`CF-Connecting-IP`).

**Brancher Upstash Redis (offre gratuite), une seule fois :**

1. Sur [console.upstash.com](https://console.upstash.com) : la base Redis déjà utilisée par les autres sites convient
   (toutes les clés du jeu commencent par `escadron:`, aucun mélange). Sinon **Create Database** → Redis, offre
   **Free**, région proche de celle du service Render.
2. Dans la page de la base, partie **REST API** : copie **UPSTASH_REDIS_REST_URL** (adresse en `https://…upstash.io`)
   et **UPSTASH_REDIS_REST_TOKEN** (le jeton complet, pas le « read-only »).
3. Sur [dashboard.render.com](https://dashboard.render.com) : service **escadron** → **Environment** → **Add
   Environment Variable** deux fois, avec exactement ces deux noms et ces deux valeurs → **Save Changes** (Render
   redéploie tout seul).
4. Vérifier : `https://escadron.onrender.com/healthz` doit afficher `"sauvegarde":"upstash"` et `"upstash":"ok"`
   (`"injoignable"` : adresse ou jeton erroné). Dans le jeu, le bouton **Créer mon code pilote** apparaît.

Sans ces deux variables, la sauvegarde en ligne est désactivée sur Render (le panneau l’indique, le jeu marche comme
avant) ; en développement (`npm run dev`), elle utilise un stockage en mémoire perdu à l’arrêt du serveur. Code :
[`server/storage/kv.ts`](server/storage/kv.ts) (client REST Upstash, sans paquet supplémentaire),
[`server/cloudSave.ts`](server/cloudSave.ts) (routes `/api/sauvegarde`), [`src/cloudSave/`](src/cloudSave/) (page).

---

## Commandes

Touches physiques : la disposition **AZERTY** est indiquée, le QWERTY marche aux mêmes emplacements.
Le **mode de contrôle** se choisit dans *Paramètres* ou dans la fenêtre *Commandes*.

| Action | Clavier seul | Clavier + souris |
|---|---|---|
| Diriger | **Z / Q / S / D** | la souris (l’avion vise le curseur) |
| Gaz / frein | **↑ / ↓** | **Z / S** |
| Tirer | **Espace** ou **Entrée** | **clic gauche**, Espace ou Entrée |
| Turbo | **Maj** | **Maj** |
| Missile / objet spécial | **Ctrl** | **Ctrl** ou **clic droit** |
| Pouvoir de l’avion | **G** | **G** |
| Tonneau à gauche / à droite | **A / E** | **A / E** |
| Vue poursuite ↔ cockpit | **V** | **V** |
| Tableau des scores | **Tab** | **Tab** |
| Pause | **P** ou **Échap** | **P** ou **Échap** |
| Couper le son | **M** | **M** |
| Messages rapides (à tous / à l’équipe) | **1 à 4** / **5 à 8** | **1 à 4** / **5 à 8** |
| Signaler l’ennemi visé | **F** | **F** |
| Klaxon | **H** | **H** |
| Revoir l’action (une fois abattu) | **R** | **R** |
| Photo à télécharger | **C** | **C** |
| Clip vidéo de 15 s (démarrer / arrêter) | **X** | **X** |
| Spectateur : réalisateur ou pilote choisi | **V** | **V** |

**Toutes les touches se changent** dans la fenêtre *Commandes* : clic sur une action puis sur la nouvelle touche (une
touche déjà prise est échangée, Échap annule, « Touches par défaut » remet tout). Les noms affichés sont ceux de ton
clavier.

**Manette** : stick gauche pour diriger, gâchette droite pour tirer, A turbo, B objet, Y pouvoir de l’avion, LB / RB tonneaux.
Les commandes tactiles restent disponibles sur téléphone et tablette.

> En partie, quitter la page demande une confirmation : sur un clavier QWERTY, Ctrl (objet) + W (monter) forme le
> raccourci « fermer l’onglet », que le navigateur ne laisse pas désactiver.

---

## Paramètres du joueur

Dans **Paramètres** (enregistrés dans le navigateur) :

- volumes : général, effets, ambiance de la pièce, **musique** ;
- **mode de contrôle** (clavier + souris / clavier seul), sensibilité souris ou clavier, axe vertical inversé ;
- **aide à la visée légère** (corrige un peu la trajectoire quand un adversaire est presque dans le viseur) ;
- **vue de la caméra** : poursuite ou **cockpit** (tableau de bord propre à chaque avion, avec horizon artificiel),
  et **caméra qui penche dans les virages** (activée par défaut, à couper si ça donne mal au cœur) ;
- **qualité graphique** : *Auto* (choisie d’après la carte graphique), *Basse*, *Moyenne* ou *Haute* (voir ci-dessous) ;
- **accessibilité** ([`src/settings/accessibility.ts`](src/settings/accessibility.ts)) :
  - **couleurs pour daltoniens** : alliés en bleu avec des repères ronds, ennemis en orange avec des repères pointus
    (étiquettes, flèches au bord de l’écran, mini-carte), équipe rouge peinte en orange, zone du Roi du ciel et barre
    de coque sans rouge ni vert ;
  - **taille du texte** : *Normale*, *Grande* (+15 %) ou *Très grande* (+30 %), pour toute l’interface ;
  - **réduire les effets** : pas de secousses de caméra ni de flash quand on est touché, environ trois fois moins de
    particules, pas de traits de vitesse, éclairs adoucis (activé d’office si le système demande moins d’animations).

---

## Graphismes

Style dessin animé : contours noirs d’épaisseur égale sur tous les jouets, halos autour des balles traçantes et des
explosions, traits de vitesse au turbo. Les pièces ont des rayons de soleil par les fenêtres (et la lucarne du grenier)
avec de la poussière qui flotte dedans, des coins plus sombres, du bois veiné, du carrelage émaillé et, au jardin, de
l’herbe qui ondule au vent et l’arroseur qui projette de vraies gouttes. Chaque pièce a sa propre lumière du jour
(soleil qui entre par sa fenêtre, ombres dans le même sens que les rayons) et ses lampes s’éteignent pendant la panne. Les avions abîmés fument de plus en plus,
perdent des morceaux et prennent feu ; leurs gouvernes bougent quand ils manœuvrent. Les explosions finissent en
confettis de plastique, et un avion qui frôle un mur fait des étincelles. Chaque avion projette une ombre douce sur ce
qu’il survole (même en qualité Basse). La fumée s’efface quand elle passe tout près de la caméra.

**Sons** : chaque pièce a son ambiance (calme du bureau avec son tic-tac, brise et oiseaux au jardin, vent qui siffle
sous le toit du grenier, gouttes de la salle de bain, rue derrière la porte du garage) et ses bruits placés en 3D, là
où ils sont : frigo, ventilateur, plaques, mixeur, vapeur du bain, toilettes, machine à laver, arroseur, néons, rafales,
feu qui crépite et dessin animé de la télé au salon,
petit train qui fait tchou-tchou et siffle, carillon du mobile, chat qui ronronne et miaule en donnant ses coups de
patte. Les nouveaux effets ont leur son (étincelles, confettis, pièce qui casse, moteur en feu, éclaboussures). Tout cela
se règle avec le volume *Ambiance de la pièce* (les effets avec *Effets sonores*).

| Qualité | Pour qui | Ce qui change |
|---|---|---|
| **Basse** | rendu logiciel, très petites machines | pas d’ombres ni de contours sur les meubles, pas de rayons de soleil ni d’herbe, moins d’effets |
| **Moyenne** | puces intégrées (Intel, AMD) — choisie automatiquement sur ce genre de PC | ombres nettes peu coûteuses, 5 000 brins d’herbe, miroir en petite résolution |
| **Haute** | cartes graphiques dédiées, puces Apple | ombres douces et larges, image plus fine, relief du bois et du carrelage, 14 000 brins d’herbe |

*Auto* part du niveau suggéré par la carte graphique, puis **s’ajuste en jouant** : toutes les 3 secondes, il regarde
le temps que met la carte graphique à dessiner chaque image (Chrome, Edge) ou, à défaut, le nombre d’images par seconde.
Si le jeu est trop lourd quelques secondes, il descend d’un niveau ; s’il y a nettement de la marge, il essaie le niveau
au-dessus et le garde seulement s’il tient. Il retient le niveau trouvé pour cette carte graphique : la partie suivante
repart de là. Pendant un combat, seuls les réglages qui ne figent pas l’image changent tout de suite (ombres, finesse,
contours) ; l’herbe et les rayons de soleil suivent à la fin du match. Un niveau choisi à la main ne bouge jamais.
Le lissage des bords se décide au lancement : il change au prochain chargement de la page.

---

## Ajouter tes propres musiques

Le jeu joue des musiques synthétisées (« Boîte à musique » au menu, un air par pièce en vol, écrits dans
[`src/audio/musicPieces.ts`](src/audio/musicPieces.ts)). Pour ajouter les tiennes :

1. **Crée le dossier `public/music/`** et mets-y le fichier.
   Formats lus par les navigateurs : `.ogg`, `.mp3`, `.m4a`/`.aac`, `.wav`, `.flac`, `.opus`.
   Le plus sûr est de fournir **le même morceau en `.ogg` et en `.mp3`** : chaque navigateur prend le premier qu’il sait lire.
2. **Retire les métadonnées du fichier avant de le committer.** Le garde-fou du dépôt refuse les fichiers audio qui
   contiennent encore des étiquettes ID3, APE ou C2PA (titre, artiste, certificat d’origine…). Avec
   [FFmpeg](https://ffmpeg.org) :

   ```bash
   # OGG (recommandé : pas d’étiquette ID3)
   ffmpeg -i morceau.wav -map_metadata -1 -fflags +bitexact -c:a libvorbis -q:a 5 public/music/mon-titre.ogg

   # MP3 sans aucune étiquette (id3v2_version 0 = ne pas en écrire)
   ffmpeg -i morceau.mp3 -map_metadata -1 -fflags +bitexact -id3v2_version 0 -write_id3v1 0 -c:a copy public/music/mon-titre.mp3
   ```

   Si une étiquette reste, le commit est refusé : il suffit de refaire la conversion.
3. **Déclare le morceau** en ajoutant une ligne dans [`src/audio/musicTracks.ts`](src/audio/musicTracks.ts) :

   ```ts
   { id: 'mon-titre', title: 'Mon titre', moment: 'match', sources: ['/music/mon-titre.ogg', '/music/mon-titre.mp3'] },
   ```

   `moment` vaut `'menu'` (écran titre, salon) ou `'match'` (en vol). Ajoute `mapId: 'garden'` (ou `'desk'`,
   `'kitchen'`, `'attic'`, `'bedroom'`, `'bathroom'`, `'garage'`, `'living_room'`) pour réserver un morceau à une pièce ; sans `mapId`,
   il joue dans toutes les pièces qui n’ont pas le leur. Quand plusieurs morceaux existent pour un moment, ils
   s’enchaînent ; un seul morceau tourne en boucle. Si un fichier ne se lit pas, le jeu revient tout seul à la
   musique synthétisée de la pièce.
4. Le volume se règle dans *Paramètres → Musique*.

---

## Régler l’équilibrage

Les principaux réglages sont regroupés pour être modifiés sans chercher :

| Réglage | Fichier | Valeur actuelle |
|---|---|---|
| Taille des pièces (`ARENA_SCALE`) | [`shared/constants.ts`](shared/constants.ts) | 1,65 (pièces 65 % plus grandes) |
| Vitesse des avions (`PLANE_SPEED_SCALE`) | [`shared/constants.ts`](shared/constants.ts) | 0,72 (28 % plus lents) |
| Caractéristiques des 6 avions (et des mouches / drones de la Survie) | [`shared/planes.ts`](shared/planes.ts) | vitesse, virage, points de vie, cadence, dégâts… |
| Visée (courbe de la souris, aide à la visée, tolérance des balles) | [`src/input/flightControls.ts`](src/input/flightControls.ts), [`src/engine/aimAssist.ts`](src/engine/aimAssist.ts), [`server/loop/projectiles.ts`](server/loop/projectiles.ts) | courbe 1,45, aide 0,55 (souris) / 0,65 (clavier) dans un cône de 0,26 rad, balle qui touche à 2,2 unités du fuselage |
| Caméra poursuite (inclinaison, regard dans le virage, coups de zoom) | [`src/engine/cameraMotion.ts`](src/engine/cameraMotion.ts) | 30 % de l’inclinaison (25° au plus), 4° de zoom à l’abattage, 6° au turbo |
| Niveaux des bots (`BOT_SKILL`) | [`server/bots.ts`](server/bots.ts) | Facile / Normal / Expert |
| Course et roi du ciel (`RACE_LAPS`, `KING_TARGET`, `KING_ZONE_PERIOD`…) | [`shared/objectives.ts`](shared/objectives.ts) | 2 tours, 30 s, zone qui bouge toutes les 30 s |
| Survie (`SURVIVAL_WAVES`, `MAX_ENEMIES`, `STING_DAMAGE`, `WAVE_TIME_LIMIT`, `BOSS_HP_BASE`…) | [`server/survival.ts`](server/survival.ts) | 8 vagues, 14 ennemis au plus, piqûre 9 PV, vague arrêtée après 75 s (150 s pour le boss), Bourdon géant 260 + 170 PV par pilote |
| Cartes d’amélioration de la Survie (effets, nombre de fois cumulable) | [`shared/survivalUpgrades.ts`](shared/survivalUpgrades.ts) | +25 % de cadence ou de dégâts, +30 PV, piqûres ÷ 2… |
| Contagion (`CONTAGION_DURATION`, `CONTAGION_STING`, `CONTAGION_FLY_HP`, `patientZeroCount`) | [`shared/contagion.ts`](shared/contagion.ts) | 2 min 30, piqûre 22 PV, mouche 40 PV, un patient zéro par tranche de 6 joueurs |
| Vole la chaussette (`SOCK_TARGET`, `SOCK_GRAB_RADIUS`, `SOCK_RETURN_TIME`, points) | [`shared/sockSteal.ts`](shared/sockSteal.ts) | 3 captures, 4 min, retour seul après 15 s, capture 300 points |
| Événements de pièce (fréquence, durées, coups de patte du chat) | [`shared/roomEvents.ts`](shared/roomEvents.ts) | un événement toutes les ~70 s, un coup de patte toutes les 1,6 s |
| Sons de chaque pièce (fond, détails, sources placées) | [`src/audio/roomSounds.ts`](src/audio/roomSounds.ts) | un fond et des détails par pièce, une source par meuble bruyant |
| Niveaux de qualité graphique (ombres, herbe, poussière, effets…) | [`src/settings/graphicsQuality.ts`](src/settings/graphicsQuality.ts) | Basse / Moyenne / Haute, détection de la carte graphique |
| Qualité Auto en jeu (seuils, durées d’essai) | [`src/settings/autoQuality.ts`](src/settings/autoQuality.ts) | trop lourd au-delà de 13 ms par image, marge en dessous de 6,5 ms, fenêtres de 3 s |
| Meubles qui bougent (mobile, petit train) | [`shared/maps/movers.ts`](shared/maps/movers.ts) + la pièce | vitesse, rayon, nombre de wagons, dégâts au choc |
| Pièces (obstacles, apparitions, bonus) | [`shared/maps/`](shared/maps) | un fichier par pièce, en « unités de conception » |

Après un changement, `npm test` vérifie notamment que les apparitions, les anneaux et les zones restent dégagés
(ni sous une arche, ni au-dessus d’un courant chaud), puis fait jouer des bots : ils doivent finir une course et
une manche de Roi du ciel dans chaque pièce. Les meubles qui bougent comptent : les anneaux et les zones évitent tout
leur trajet.

---

## Développement

```bash
npm install
npm run dev        # serveur + client sur http://localhost:3000 (ouvre plusieurs onglets pour le multi)
```

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur Express + Socket.io + Vite (rechargement du client ; relancer après un changement côté serveur) |
| `npm run lint` | vérification TypeScript stricte |
| `npm test` | tests (physique, règles, cartes, modes, bots, réseau, progression) |
| `npm run build` | client dans `dist/`, serveur dans `dist-server/server.js` |
| `npm start` | serveur de production sur `process.env.PORT` (3000 par défaut) |

### Organisation

- `server.ts`, `server/` : serveur autoritaire à 30 Hz (salons, boucle de jeu, bots).
- `shared/` : code commun serveur / client (physique, règles, cartes, modes, événements, format réseau).
- `src/` : client React + moteur Three.js (`src/engine/`), interface (`src/components/`), sons (`src/audio/`),
  textes français (`src/i18n/fr.ts`).
- **Ajouter une pièce** : une carte dans `shared/maps/` (obstacles, apparitions, bonus, courants d’air…, déclarée dans
  `shared/maps/index.ts` et le type `MapId`) et sa scène 3D dans `src/engine/maps/` (déclarée dans
  `SCENE_LOADERS`, `src/engine/sceneSetup.ts`) ; `src/engine/maps/sceneKit.ts` fournit les briques communes. Les
  tests vérifient automatiquement toute nouvelle pièce de `MAP_ORDER`.
- Image d’aperçu des liens partagés (Discord, WhatsApp…) : `public/og-image.png`, dessinée dans
  [`scripts/og-image.html`](scripts/og-image.html) (la commande pour la régénérer est en tête du fichier). Le serveur
  complète les adresses de l’aperçu avec l’adresse publique du site (`APP_URL` si elle est définie, sinon celle de Render).
- Le réseau envoie des mises à jour binaires compactes (`shared/snapshotCodec.ts`). Si la forme d’un message change,
  incrémenter `PROTOCOL_VERSION` (`shared/constants.ts`) : les pages restées ouvertes se rechargent après un déploiement.

---

## Mise en ligne sur Render

Le projet se déploie en **un seul Web Service Node.js** (client, API et Socket.io sur la même adresse).

1. Sur [render.com](https://render.com) : **New +** → **Blueprint**, puis choisis ce dépôt : `render.yaml` configure tout.
2. Ou en création manuelle (**New +** → **Web Service**) :
   - **Runtime** : `Node` (version 22, fixée dans `package.json`)
   - **Build Command** : `npm ci --include=dev && npm run build`
   - **Start Command** : `npm start`
   - **Health Check Path** : `/healthz`
   - **Environment Variables** : `NODE_ENV` = `production` (et `MAITRE_DU_JEU_TOKEN`, voir « Maître du jeu » ;
     `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, voir « Sauvegarde en ligne »)
3. Une fois le service **Live**, ouvre son adresse : les joueurs se connectent automatiquement.

Sur l’offre gratuite, le serveur s’endort après ~15 minutes sans joueur et met jusqu’à une minute à repartir ; le jeu
affiche alors « Le serveur se réveille… » et se reconnecte tout seul.

Chaque push redéploie : le serveur prévient les joueurs (« Mise à jour du jeu… ») avant de s’arrêter, puis le premier
qui revient recrée le salon avec **le même code et les mêmes réglages** ; les autres le rejoignent tout seuls (après un
rechargement de page aussi). Une erreur dans un salon ne touche que ce salon : il revient au salon d’attente et les
autres parties continuent.
