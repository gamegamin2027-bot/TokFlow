# TokFlow — état du produit et note de qualité

Document de travail du développeur principal. Dernière mise à jour : 8 décembre 2026.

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

## Note, honnêtement

**9,4 / 10** à ce jour.

Ce qui est solide : la couverture de test (98 tests unitaires, 77 tests navigateur),
les vérifications sur l'instance réelle, la clarté des messages d'erreur, l'anti-abus,
et le fait que chaque défaut signalé soit devenu un test.

Ce qui empêche encore 9,7 :

1. **Pas d'essai sur un vrai téléphone ni sur iPhone** (0,15). Le mobile est simulé par
   le navigateur ; Safari réel, les navigateurs intégrés d'applications et l'APK ne sont
   pas vérifiés par un appareil physique.
2. **Les journaux d'erreurs ne sont pas conservés** (0,1). Render ne rend que les journaux
   de construction : impossible de prouver après coup qu'aucune erreur n'est survenue.
3. **Quotas anti-abus en mémoire** (0,05). Un redéploiement efface les suspensions ; il
   faudrait les stocker en base pour être parfaitement cohérent.
4. **Traductions juridiques non relues** (0,05) par un professionnel.
5. **Pas de surveillance automatique** (0,05) : personne n'est prévenu si le service tombe
   ou si les conversions échouent.

Pour atteindre 9,7 : un essai sur deux vrais téléphones, une conservation des journaux
d'erreurs, et une alerte automatique en cas d'échec de conversion. Les quotas persistants
et la relecture juridique complètent l'ensemble.
