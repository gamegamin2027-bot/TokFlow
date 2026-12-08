# TokFlow — état du produit et note de qualité

Document de travail du développeur principal. Dernière mise à jour : 13 novembre 2026.

## Ce que fait TokFlow, fonction par fonction

| Fonction | État | Vérification réelle |
| --- | --- | --- |
| Coller un lien et récupérer la vidéo | bon | parcours navigateur ordinateur et téléphone, 4 liens réels |
| Télécharger la vidéo MP4 sans filigrane | bon | fichier reçu, 1,5 à 2,1 Mo, h264/aac vérifié |
| Télécharger le son MP3 | bon | fichier ID3 valide, durées contrôlées (60, 62, 122 s) |
| Extraire le son d'une piste inhabituelle | bon | piste 5.1 et piste corrompue converties, repli par WAV |
| Lire la vidéo dans la page | bon | aperçu relayé, 2,95 Mo, refus hors TikTok vérifié |
| Mode Bannières (carrousels) | bon | 14 et 25 bannières, animations, ZIP, images |
| Distinguer vidéo et carrousel | **corrigé le 8/12** | tests navigateur dédiés, sens unique garanti |
| Conversion d'un fichier importé | bon | MP3 et MP4 réduit produits par le site en ligne |
| Six langues | bon | parcours complet dans chaque langue |
| Assistance et espace fondateur | bon | création, réponse, historique, déconnexion |
| Anti-abus et quotas | bon | 13e téléchargement bloqué, voisin non bloqué |
| Sécurité des liens (SSRF, liens piégés) | bon | 10 cas d'erreur refusés proprement |
| Référencement (sitemap, robots, canonique) | **ajouté le 7/12** | réponses 200 vérifiées |

## Le défaut corrigé aujourd'hui

Le navigateur décidait seul de la nature d'un lien : dès que la vidéo n'avait pas
de flux exploitable, il interrogeait le mode Bannières. Résultat, une vidéo pouvait
afficher un chargement « bannières » et parfois une grille de bannières vide.

Désormais le serveur tranche et le dit (`kind`, `linkUnavailableCode`, `reason`).
Le navigateur ne bascule vers les bannières que dans trois cas légitimes : lien
`/photo/`, réponse serveur « carrousel », ou contenu sans aucun flux vidéo (diaporama
publié sous une adresse vidéo). Une vidéo dont le flux est momentanément indisponible
reste une vidéo, avec un bouton « Réessayer ».

## Journal des incidents et quotas persistants

Deux manques de la version précédente sont corrigés.

**Les erreurs laissent une trace durable.** Chaque échec serveur (conversion, extraction
audio, délai dépassé, service occupé, base indisponible, e-mail refusé, incident inattendu)
est écrit dans la table `incidents` de PostgreSQL : code, message, contexte technique,
date. Rien de personnel n'y figure — ni adresse IP, ni lien complet, ni identifiant
d'appareil. Un même code n'est écrit qu'une fois par minute, ce qui évite de saturer la
base quand un défaut se répète, et le journal est purgé au-delà de 30 jours. L'écriture
ne bloque jamais la réponse : si la base refuse, le service répond quand même.

**Un tableau de bord le montre.** La page `/fondateur/sante` (réservée au fondateur,
non indexée) affiche le nombre d'incidents de la dernière heure, la répartition par code,
et une alerte rouge dès que **dix échecs du même type** surviennent en une heure. S'y
ajoutent les cent derniers incidents, avec leur date et leur contexte. `/api/health`
expose les mêmes compteurs (`incidentsLastHour`, `incidentsAlarming`), ce qui permet
d'y brancher une surveillance externe (UptimeRobot, Better Uptime) sans code
supplémentaire.

**Les suspensions survivent aux redéploiements.** L'état anti-abus (compteurs, strikes,
fin de blocage) est désormais écrit dans la table `abuse_state` et relu à la première
visite d'un appareil. Un appareil suspendu le reste après une mise en ligne. La mémoire
reste le chemin rapide ; la base est la mémoire longue. Si elle est indisponible, le
service continue de fonctionner avec la mémoire seule, sans erreur visible.

## Note, honnêtement

**9,6 / 10** à ce jour.

Ce qui est solide : la couverture de test (102 tests unitaires, 79 tests navigateur),
les vérifications sur l'instance réelle, la clarté des messages d'erreur, l'anti-abus,
le journal d'incidents consultable et les quotas persistants, et le fait que chaque
défaut signalé soit devenu un test.

Ce qui empêche encore 9,7 :

1. **Pas d'essai sur un vrai téléphone ni sur iPhone** (0,15). Le mobile est simulé par
   le navigateur ; Safari réel, les navigateurs intégrés d'applications et l'APK ne sont
   pas vérifiés par un appareil physique. C'est le seul point lourd qui reste.
2. **Traductions juridiques non relues** (0,05) par un professionnel.
3. **Surveillance externe non branchée** (0,05). Le service expose désormais tout ce
   qu'il faut (`/api/health` avec alerte) et le fondateur voit les incidents, mais aucun
   service tiers n'envoie encore de message : il reste à créer un compte de surveillance
   pointé sur `/api/health`. Le code est prêt, l'abonnement ne l'est pas.

Pour atteindre 9,7 : un essai sur deux vrais téléphones (Android et iPhone) et une
surveillance externe branchée sur `/api/health`. La relecture juridique complète
l'ensemble.
