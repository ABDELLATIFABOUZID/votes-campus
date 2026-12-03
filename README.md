# TP 6 · Votes campus UM6P

Cette application permet aux étudiants de créer un compte, de confirmer leur adresse universitaire, puis de voter **Yes** ou **No** pour chaque événement. Deux étudiants connectés voient les mêmes compteurs évoluer en direct.

## 1. Comprendre le code

| Fichier | Rôle |
| --- | --- |
| `public/index.html` | Formulaires et composant d’affichage d’un événement |
| `public/app.js` | État Vue 3, inscription, connexion et actions de vote |
| `public/firebase.js` | Connexion à Firebase, écoute Firestore et transaction de vote |
| `public/config.js` | Paramètres de l’application Web Firebase et domaine universitaire |
| `firestore.rules` | Contrôle des lectures et des écritures directement dans Firestore |
| `firebase.json` | Configuration de Firebase Hosting et chemin des règles |

### Inscription et connexion

Vue relie les champs e-mail et mot de passe à des variables avec `v-model`. Le formulaire vérifie le domaine `@uca.ac.ma`. Firebase Authentication crée le compte et envoie un lien de confirmation. Après avoir cliqué sur le lien, l’étudiant clique sur **J’ai vérifié mon adresse**. L’application recharge son profil et force le renouvellement de son jeton pour que Firestore puisse vérifier la nouvelle valeur de `email_verified`.

Le domaine est un paramètre du TP. Si ton enseignant te donne un autre domaine universitaire, modifie-le dans **public/config.js** et dans la fonction **isStudent** de **firestore.rules**, puis redéploie Hosting et les règles.

### Organisation de Firestore

| Chemin d’un document | Champs |
| --- | --- |
| `events/concert` | `title`, `description`, `date`, `yesVotes`, `noVotes`. Champs facultatifs `img`, `isFree`, `Price`. |
| `events/concert/votes/<uid>` | `vote` (`yes` ou `no`) et `createdAt` (horodatage serveur). |

Chaque vote se trouve sous son événement et son identifiant est l’UID de l’étudiant. Firestore n’autorise que la création du document de vote, jamais sa modification ou sa suppression par l’étudiant.

### Vote et synchronisation

1. `runTransaction()` vérifie que `events/{eventId}/votes/{uid}` n’existe pas.
2. Dans la même transaction, le code enregistre le choix et ajoute 1 au compteur correspondant.
3. Les règles Firestore vérifient avec `getAfter()` que les deux écritures correspondent. Si deux tentatives concurrentes partent du même compte, la transaction relancée trouve le vote déjà enregistré.
4. `onSnapshot()` reçoit les nouveaux compteurs. Vue met automatiquement à jour l’affichage des étudiants connectés.

Par exemple, avec 4 Yes et 2 No, un étudiant qui choisit **No** fait passer le résultat à 4 Yes et 3 No. Un second vote du même compte pour le même événement laisse les compteurs inchangés.

## 2. Configurer Firebase

1. Dans la [console Firebase](https://console.firebase.google.com/), crée un projet et ajoute une application **Web** (icône **</>**).
2. Dans **Paramètres du projet → Général → Tes applications**, copie l’objet `firebaseConfig` dans **public/config.js**. Garde la ligne `export const universityDomain` à la fin du fichier.
3. Dans **Authentication → Mode de connexion**, active **E-mail/Mot de passe**.
4. Dans **Firestore Database**, crée la base par défaut en **mode production**.
5. Dans **Firestore → Données**, crée la collection `events` et les documents `concert` et `atelier-ia`. Utilise les valeurs ci-dessous. Choisis le type **timestamp** pour `date` et **number** pour les compteurs.

| Champ | Type | `concert` | `atelier-ia` |
| --- | --- | --- | --- |
| `title` | string | Concert de fin d’année | Atelier d’initiation à l’IA |
| `description` | string | Une soirée musicale proposée par les clubs du campus. | Une séance pratique pour découvrir les bases de l’intelligence artificielle. |
| `date` | timestamp | 23/01/2027 à 18:00 | 16/01/2027 à 14:00 |
| `yesVotes` | number | 0 | 0 |
| `noVotes` | number | 0 | 0 |
| `isFree` | boolean | true | true |

La sous-collection `votes` apparaîtra au premier vote. Les documents d’événements se créent dans la console Firebase avec un compte autorisé à administrer le projet.

## 3. Lancer et déployer

Vue et Firebase sont chargés depuis leurs CDN. L’application utilise des modules JavaScript et doit être ouverte via HTTP ou HTTPS.

**Aperçu local.** Ouvre PowerShell dans ce dossier et exécute la commande suivante, puis ouvre [http://localhost:8000](http://localhost:8000).

```powershell
py -m http.server 8000 --directory public
```

Si Firebase signale que le domaine local n’est pas autorisé, ajoute `localhost` dans **Authentication → Paramètres → Domaines autorisés**.

**Déploiement Firebase.** Installe la [CLI Firebase](https://firebase.google.com/docs/cli#install_the_firebase_cli). Sous Windows, la CLI autonome est utilisable si npm est absent. Exécute les commandes suivantes dans le dossier du TP, en remplaçant `TON_ID_PROJET` par l’identifiant affiché dans la console Firebase.

```powershell
firebase login
firebase deploy --only firestore:rules,hosting --project TON_ID_PROJET
```

Le fichier `firebase.json` est fourni. Après le déploiement, ouvre l’adresse Hosting affichée par la CLI. Elle correspond généralement à `https://TON_ID_PROJET.web.app`.

## 4. Démontrer le TP

1. Crée un compte avec une boîte universitaire à laquelle tu as accès, confirme l’e-mail et connecte-toi. Vérifie les titres, descriptions, dates et compteurs.
2. Ouvre le même site dans une fenêtre privée avec un second compte universitaire vérifié. Vote **Yes** dans la première session et vérifie que le compteur change dans les deux fenêtres sans actualisation.
3. Actualise la première fenêtre et vérifie que le choix reste affiché et que les boutons ont disparu pour cet événement.
4. Vote **No** avec le deuxième compte et vérifie que seul le compteur No augmente. Essaie aussi un autre événement avec le premier compte.
5. Réduis la largeur de la fenêtre pour vérifier la présentation sur mobile.
