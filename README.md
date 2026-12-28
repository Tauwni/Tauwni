# Carnet Detailing

Suivi des clients, des prestations, des formules et des échéances pour un detailer automobile.

## Mettre en ligne sur Netlify

1. Sur Netlify : **Add new project > Import an existing project**, puis choisir ce dépôt GitHub.
2. Ne rien changer aux réglages (`netlify.toml` s'en charge) et lancer le déploiement.

La base de données se crée toute seule au premier déploiement et ses tables sont installées automatiquement.
Elle demande une offre Netlify « à crédits ». Le glisser-déposer du dossier ne suffit pas : il ne publierait ni l'API ni la base.

## Essayer sur son ordinateur

Avec Node.js 22 ou plus récent :

```sh
npm install
npm run dev    # http://localhost:8888, base locale dans .netlify/
npm test
```

## Mot de passe oublié

Il n'y a pas d'e-mail, donc pas de renvoi automatique. `npm run mot-de-passe -- "nouveau mot de passe"` affiche une valeur
à coller dans la colonne `password_hash` de la table `users`, sur la ligne du compte (Netlify > Database).

## Organisation

- `public/` : l'écran, en JavaScript sans étape de compilation
- `netlify/functions/api.mjs` : l'API (comptes, données)
- `netlify/database/migrations/` : les tables. Ne jamais modifier un fichier déjà déployé, en ajouter un nouveau.
