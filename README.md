# T Transfert

Application T Transfert avec accès authentifié et espaces séparés par rôle. Le MVP relie les espaces admin, agent et client à une API FastAPI et PostgreSQL; il inclut les dépôts, retraits, remboursements contrôlés, clôtures de caisse et rapports financiers.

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

Le backend fournit la connexion par téléphone/mot de passe, les sessions HttpOnly et la création admin des comptes de chaque rôle. L’admin gère les points de vente, les affectations et les frais; dans la liste des points, il voit aussi les sessions de caisse ouvertes, l’agent responsable, l’heure d’ouverture et les principaux montants. La parité est fixée à 1 XOF = 1 XAF, sans modifier les taux historiques des opérations existantes. Aucune limite métier additionnelle de montant n’est appliquée. Les opérations en espèces nécessitent une session de caisse ouverte par l’agent au point concerné; un point ne peut avoir qu’une session active et l’agent qui l’a ouverte la clôture avant le relais. À chaque relève, le comptage d’ouverture est comparé au dernier solde clôturé et l’écart est tracé. Les dépôts, paiements espèces, remboursements et ajustements motivés sont rattachés à la session; Wave reste hors caisse espèces. L’annulation est réservée à l’admin avant paiement et exige un motif; elle laisse les espèces en caisse et passe en « remboursement en attente » jusqu’à confirmation de l’agent.

Les rapports admin sont filtrables par période, point et agent; l’export CSV reprend les mêmes filtres. Les alertes de caisse, visibles dans l’espace admin, couvrent les écarts et les sessions ouvertes trop longtemps; les seuils sont configurables (par défaut, tout écart non nul et 12 heures). Les changements de seuil et les actions sensibles sont consignés dans le journal d’audit, consultable avec recherche et pagination. Les clients retrouvent l’historique des transferts envoyés et reçus liés à leur numéro, peuvent le rechercher et réimprimer un reçu sans refaire l’opération. En cas d’échec réseau pendant un dépôt, la reprise réutilise la même clé d’idempotence et les mêmes données tant que la demande reste en attente; l’interface indique aussi l’état hors ligne et permet de réessayer. Clients, agents et administrateurs peuvent générer et imprimer les reçus autorisés. Pour le trajet Tchad → Sénégal, le retrait Wave ajoute 1 % déduit du montant remis; aucun transfert Wave n’est déclenché par l’application. Aucun solde de portefeuille ni donnée de démonstration n’est utilisé.

### Schéma et migrations

Les modèles SQLAlchemy et les migrations Alembic sont dans `backend/app/models.py` et `backend/alembic/versions/`. La migration `0001_initial_schema` crée le schéma initial; `0002_cash_transfer_pricing` ajoute le taux historique et la clé d’idempotence; `0003_manual_wave_payouts` ajoute le choix du payeur des frais et les détails du retrait espèces/Wave; `0004_cash_controls_and_audit` ajoute les remboursements contrôlés, clôtures quotidiennes et événements d’audit; `0005_cash_sessions` ajoute les sessions de caisse séquentielles par point/agent et relie chaque mouvement espèces à sa session; `0006_cash_alert_config` ajoute la configuration persistante des seuils d’alerte. Les rôles `agent`, `admin` et `client` sont initialisés par la migration; aucun compte utilisateur, point de vente ou tarif n’est créé automatiquement. Les tables ne sont pas créées au démarrage de l’API.

L’utilisateur gère lui-même l’application des migrations et le déploiement. Aucun accès au VPS ou à sa base n’est utilisé ici. Pour vérifier localement une migration, générer son SQL hors ligne sans connexion PostgreSQL :

```bash
source .venv/bin/activate
python -m alembic history
python -m alembic upgrade head --sql
```

Cette vérification génère le SQL sans se connecter à PostgreSQL. La migration `0005_cash_sessions` dépend de `0004_cash_controls_and_audit`; appliquer uniquement les migrations manquantes à l’environnement voulu, avec sauvegarde vérifiée.

Le script `app.bootstrap_admin` demande le téléphone et le mot de passe de l’administrateur sans les inscrire dans le dépôt. L’inscription publique des clients reste désactivée jusqu’à l’intégration d’un fournisseur OTP SMS; un administrateur peut provisionner manuellement un compte client, notamment pour les tests. Un compte créé ainsi n’a pas de vérification SMS.

En production, définir `AUTH_COOKIE_SECURE=true`, garder `JWT_SECRET_KEY` privé, configurer `FRONTEND_ORIGINS` avec l’origine HTTPS exacte du frontend et construire le frontend avec `NEXT_PUBLIC_API_URL` pointant vers l’API publique (ou l’origine du site si Nginx relaie `/api/` vers FastAPI). Ajouter une limite de requêtes Nginx sur `/api/auth/login` avant d’exposer l’API publiquement.

## Sources de spécification

- `spec/requirements/requirements.json` est la source des exigences filtrables.
- `spec/data/model.json`, `spec/data/roles.json`, `spec/api/openapi.yaml` et `spec/security/controls.json` documentent le schéma métier et les routes cibles. La documentation OpenAPI générée par FastAPI sur `/docs` décrit les routes effectivement exposées par le backend.
- `spec/diagrams/*.mmd` contient les sources Mermaid des vues D01 à D22. D03, D04 et D05 ont des vues séparées pour rester lisibles.
- `spec/diagrams/manifest.json` porte titres, descriptions, publics, exigences liées et dates de mise à jour.
- `spec/glossary.json` et `spec/open-questions.json` recensent le vocabulaire et les décisions métier confirmées.

Les spécifications, diagrammes et exigences restent documentés dans `spec/`; les anciennes données de démonstration ne sont plus affichées dans les espaces authentifiés. L’interface s’adapte aux écrans mobiles. Après déploiement du code, appliquer la migration `0006_cash_alert_config` à la base cible avant d’utiliser les alertes configurables; cette étape n’est pas exécutée par l’application.

## Suite du travail

Les décisions métier sur la parité, les limites, la vérification visuelle, les annulations/remboursements, les sessions de caisse et les rapports sont enregistrées dans `spec/open-questions.json`. Restent à préparer avant usage réel : validation opérationnelle des flux de remboursement et de relève, OTP SMS, sécurité/monitoring, sauvegardes et conformité réglementaire applicable. Redémarrer l’API après la mise à jour du code; les sessions de caisse nécessitent la migration 0005 et les alertes configurables la migration 0006.
