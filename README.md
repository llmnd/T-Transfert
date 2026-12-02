# T Transfert

Application T Transfert avec accès authentifié et espaces séparés par rôle. Les opérations de transfert ne sont pas encore reliées à une API métier.

## Démarrer l’interface

```powershell
npm install
npm run dev
```

Ouvrir `http://localhost:3000/fr`. `npm run build` valide la version de production et `npm run lint` exécute ESLint.

## Backend FastAPI et PostgreSQL

Le backend est dans `backend/`. Il remplace les anciennes routes API Next.js, sert le contrat OpenAPI et les diagrammes, et expose `/health` pour vérifier la connexion PostgreSQL. L’interface Next.js reste séparée et appelle l’API FastAPI.

1. Démarrer PostgreSQL et créer la base `t_transfert`.
2. Depuis `backend/`, préparer Python et les dépendances :

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   Copy-Item .env.example .env
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

   Copier la valeur générée dans `JWT_SECRET_KEY`, puis adapter `DATABASE_URL` dans `.env`.
3. Pour activer la connexion en local, appliquer la migration à la base locale avec `python -m alembic upgrade head`, puis créer le premier compte admin avec `python -m app.bootstrap_admin`. Ne lance ces commandes que contre la base locale voulue.
4. Toujours depuis `backend/`, lancer `uvicorn app.main:app --reload`. La documentation interactive est disponible sur `http://localhost:8000/docs`.
5. Dans un autre terminal, démarrer l’interface avec `npm run dev`. Par défaut, elle appelle `http://localhost:8000`. Pour une autre adresse, définir `NEXT_PUBLIC_API_URL` avant de lancer/build l’interface.

Le backend fournit la connexion par téléphone/mot de passe, les sessions HttpOnly et la création admin des comptes agent/admin. Les opérations de transfert ne sont pas encore reliées à PostgreSQL.

### Schéma et migrations

Les modèles SQLAlchemy et la migration Alembic initiale sont prêts dans `backend/app/models.py` et `backend/alembic/versions/`. Le schéma crée les rôles, utilisateurs, points de vente et affectations, règles de frais, opérations, reçus et événements d’audit. Les rôles `agent`, `admin` et `client` sont initialisés par la migration; aucun compte utilisateur ni point de vente n’est créé. Les tables ne sont pas créées au démarrage de l’API.

La migration est destinée au VPS; elle n’a pas été exécutée sur cette machine. Après avoir déployé le code backend et configuré `backend/.env` avec l’URL PostgreSQL du VPS, vérifier la sauvegarde de la base, puis depuis `backend/` :

```bash
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m alembic current
python -m alembic upgrade head
python -m alembic current
python -m app.bootstrap_admin
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Le premier `current` peut indiquer qu’aucune révision n’est encore appliquée. Vérifier ensuite que la révision `0001_initial_schema` apparaît. Ne pas lancer cette migration sur une base partagée sans sauvegarde et confirmation de la cible.

Le script `app.bootstrap_admin` demande le téléphone et le mot de passe de l’administrateur sans les inscrire dans le dépôt. L’inscription publique des clients reste désactivée jusqu’à l’intégration d’un fournisseur OTP SMS; un administrateur peut provisionner manuellement un compte client, notamment pour les tests. Un compte créé ainsi n’a pas de vérification SMS.

En production, définir `AUTH_COOKIE_SECURE=true`, garder `JWT_SECRET_KEY` privé, configurer `FRONTEND_ORIGINS` avec l’origine HTTPS exacte du frontend et construire le frontend avec `NEXT_PUBLIC_API_URL` pointant vers l’API publique (ou l’origine du site si Nginx relaie `/api/` vers FastAPI). Ajouter une limite de requêtes Nginx sur `/api/auth/login` avant d’exposer l’API publiquement.

## Sources de spécification

- `spec/requirements/requirements.json` est la source des exigences filtrables.
- `spec/data/model.json`, `spec/data/roles.json`, `spec/api/openapi.yaml` et `spec/security/controls.json` documentent le schéma métier et les routes cibles. Les routes de transfert ne sont pas encore connectées.
- `spec/diagrams/*.mmd` contient les sources Mermaid des vues D01 à D22. D03, D04 et D05 ont des vues séparées pour rester lisibles.
- `spec/diagrams/manifest.json` porte titres, descriptions, publics, exigences liées et dates de mise à jour.
- `spec/glossary.json` et `spec/open-questions.json` recensent le vocabulaire et les décisions encore ouvertes.

Les spécifications, diagrammes et exigences restent documentés dans `spec/`; les anciennes données de démonstration ne sont plus affichées dans les espaces authentifiés. L’interface s’adapte aux écrans mobiles.

## Suite du travail

La connexion, les rôles et les modèles sont en place. Il reste à exécuter la migration sur le VPS, configurer Nginx et le fournisseur SMS, puis implémenter les routes métier des transferts et les connecter aux espaces client/agent/admin.
