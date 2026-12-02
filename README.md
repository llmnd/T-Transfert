# T Transfert

Application T Transfert avec accès authentifié et espaces séparés par rôle. Un MVP de transfert en espèces relie les espaces admin, agent et client à l’API FastAPI.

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

Le backend fournit la connexion par téléphone/mot de passe, les sessions HttpOnly et la création admin des comptes de chaque rôle. Le tableau de bord admin expose des statistiques agrégées protégées par rôle; le menu Clients est distinct de la création des comptes d’équipe. L’admin gère les points de vente, les affectations et les tarifs; l’agent dispose d’une vue d’ensemble, enregistre un dépôt idempotent et confirme le retrait en espèces ou un envoi Wave manuel avec sa référence. Les clients retrouvent l’historique des transferts envoyés et reçus liés à leur numéro. Clients, agents et administrateurs peuvent générer et imprimer le reçu de dépôt ou de paiement depuis leurs pages d’historique; l’accès aux reçus est limité au client concerné, à l’agent autorisé ou à l’administration. L’expéditeur peut régler les frais au dépôt ou les laisser déduire à destination. Pour le trajet Tchad → Sénégal, le retrait Wave ajoute 1 % déduit du montant remis; aucun transfert Wave n’est déclenché par l’application. Aucun solde de portefeuille ni donnée de démonstration n’est utilisé.

### Schéma et migrations

Les modèles SQLAlchemy et les migrations Alembic sont dans `backend/app/models.py` et `backend/alembic/versions/`. La migration `0001_initial_schema` crée le schéma initial; `0002_cash_transfer_pricing` ajoute le taux de change et la clé d’idempotence; `0003_manual_wave_payouts` enregistre le choix du payeur des frais et les détails du retrait espèces/Wave. Les rôles `agent`, `admin` et `client` sont initialisés par la migration; aucun compte utilisateur, point de vente ou tarif n’est créé automatiquement. Les tables ne sont pas créées au démarrage de l’API.

Le VPS utilise actuellement la révision `0001_initial_schema`. Les migrations `0002_cash_transfer_pricing` et `0003_manual_wave_payouts` n’ont pas été exécutées et ne doivent être appliquées qu’après validation de la cible, sauvegarde PostgreSQL et instruction explicite. Pour préparer localement une migration, vérifier son SQL hors ligne; ne jamais pointer ces commandes vers la base de production par défaut :

```bash
source .venv/bin/activate
python -m alembic history
python -m alembic upgrade head --sql
```

Cette vérification génère le SQL sans se connecter à PostgreSQL. Pour appliquer une migration et démarrer un service, préparer séparément l’environnement cible, vérifier la sauvegarde et obtenir l’autorisation explicite; ne pas lancer de migration sur une base partagée sans confirmation de la cible.

Le script `app.bootstrap_admin` demande le téléphone et le mot de passe de l’administrateur sans les inscrire dans le dépôt. L’inscription publique des clients reste désactivée jusqu’à l’intégration d’un fournisseur OTP SMS; un administrateur peut provisionner manuellement un compte client, notamment pour les tests. Un compte créé ainsi n’a pas de vérification SMS.

En production, définir `AUTH_COOKIE_SECURE=true`, garder `JWT_SECRET_KEY` privé, configurer `FRONTEND_ORIGINS` avec l’origine HTTPS exacte du frontend et construire le frontend avec `NEXT_PUBLIC_API_URL` pointant vers l’API publique (ou l’origine du site si Nginx relaie `/api/` vers FastAPI). Ajouter une limite de requêtes Nginx sur `/api/auth/login` avant d’exposer l’API publiquement.

## Sources de spécification

- `spec/requirements/requirements.json` est la source des exigences filtrables.
- `spec/data/model.json`, `spec/data/roles.json`, `spec/api/openapi.yaml` et `spec/security/controls.json` documentent le schéma métier et les routes cibles. La documentation OpenAPI générée par FastAPI sur `/docs` décrit les routes effectivement exposées par le backend.
- `spec/diagrams/*.mmd` contient les sources Mermaid des vues D01 à D22. D03, D04 et D05 ont des vues séparées pour rester lisibles.
- `spec/diagrams/manifest.json` porte titres, descriptions, publics, exigences liées et dates de mise à jour.
- `spec/glossary.json` et `spec/open-questions.json` recensent le vocabulaire et les décisions encore ouvertes.

Les spécifications, diagrammes et exigences restent documentés dans `spec/`; les anciennes données de démonstration ne sont plus affichées dans les espaces authentifiés. L’interface s’adapte aux écrans mobiles.

## Suite du travail

Le MVP permet des essais locaux avec des comptes et points de vente configurés manuellement. Le taux de change doit être fourni par l’administrateur; les limites d’opération, les contrôles d’identité, les annulations, les rapports et la conformité restent à définir et valider avant tout transfert réel. Les migrations 0002 et 0003 ainsi que le code Wave ne sont pas déployés sur le VPS.
