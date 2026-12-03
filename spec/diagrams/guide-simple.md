# Lire les diagrammes de T Transfert

Ces dessins expliquent le fonctionnement simple des transferts en espèces entre le Sénégal et le Tchad. Ils montrent qui intervient, ce qui se passe au guichet et quelles informations doivent être conservées.

> **Important :** la connexion, les espaces admin/agent/client, les opérations et les reçus sont disponibles. L’inscription publique reste fermée jusqu’à l’intégration OTP SMS. Le QR du reçu permet à l’agent d’arrivée de retrouver un transfert.

## Lire les liens entre les données

Dans les diagrammes D04, D04b, D05 et D05b, les nombres indiquent combien d’éléments peuvent être liés :

| Écriture | En mots simples |
| --- | --- |
| `1` | Un seul, obligatoire |
| `0..1` | Aucun ou un seul |
| `0..*` | Aucun, un ou plusieurs |
| `1..*` | Un ou plusieurs, au minimum un |

**Exemple : un agent peut enregistrer zéro ou plusieurs opérations. Chaque opération est enregistrée par un seul agent.** De même, un point de vente peut être lié à plusieurs opérations, mais chaque opération a un point de départ et un point d’arrivée.

## Les acteurs

### D01 — Qui intervient ?

[Voir le diagramme source](./D01-context.mmd)

L’expéditeur remet l’argent à l’agent du pays de départ. L’agent enregistre le dépôt. Au pays d’arrivée, un autre agent vérifie le bénéficiaire et lui remet les espèces. L’administration supervise l’application et ses points de vente.

### D02 — Où sont gardées les informations ?

[Voir le diagramme source](./D02-architecture.mmd)

Les sessions de caisse et opérations sont gérées par FastAPI et PostgreSQL. La migration 0004 ajoute les remboursements contrôlés et l’audit; la migration 0005 ajoute les sessions de caisse attribuées à un agent et les liens avec les mouvements espèces. L’utilisateur applique les migrations manquantes et redémarre l’API.

### D03-client — Que font l’expéditeur et le bénéficiaire ?

[Voir le diagramme source](./D03-client.mmd)

L’expéditeur remet les espèces à l’agent de départ. Le bénéficiaire suit l’opération et son reçu; à l’arrivée, l’agent vérifie visuellement son identité puis confirme la remise.

### D03-agent — Quel est le rôle de l’agent ?

[Voir le diagramme source](./D03-agent.mmd)

L’agent de départ saisit les informations, calcule les frais et enregistre le dépôt. L’agent d’arrivée retrouve la référence, vérifie le bénéficiaire et confirme la remise des espèces.

### D03-admin — Quel est le rôle de l’administrateur ?

[Voir le diagramme source](./D03-admin.mmd)

L’administrateur gère les points de vente, tarifs, rapports et événements d’audit. Dans la liste des points de vente, il voit aussi les sessions de caisse ouvertes, l’agent responsable, l’heure d’ouverture et les principaux montants. Il peut annuler avant paiement avec motif; le remboursement reste en attente jusqu’à confirmation physique par l’agent.

### D03-compliance — Qui sont les personnes externes ?

[Voir le diagramme source](./D03-compliance.mmd)

L’expéditeur interagit avec l’agent au guichet. Un administrateur peut créer un compte client de test sans SMS; l’inscription publique reste désactivée jusqu’à l’intégration OTP. Ce compte n’a pas de numéro vérifié.

### D03-support — À quoi sert le compte bénéficiaire ?

[Voir le diagramme source](./D03-support.mmd)

Le client consulte les transferts associés à son numéro de téléphone, comme expéditeur ou bénéficiaire, et peut télécharger leur reçu. Le QR est propre au reçu d’un transfert et sert à l’agent pour retrouver celui-ci; il n’existe pas de QR de compte ni de portefeuille ou solde électronique.

## Les données et leurs liens

### D04 — Quelles sont les principales informations ?

[Voir le diagramme source](./D04-domain.mmd)

Une opération relie les agents, le point de départ, le point d’arrivée et le reçu. Elle conserve aussi le montant, les frais et son statut.

### D04b — Quelles informations complètent une opération ?

[Voir le diagramme source](./D04-domain-operations.mmd)

Le schéma ajoute les affectations d’agents aux points de vente, les règles de frais et les événements qui expliquent ce qui a changé. L’expéditeur et le bénéficiaire sont des personnes mentionnées dans l’opération, pas des utilisateurs de l’application.

### D05 — Comment ranger les opérations et les reçus ?

[Voir le diagramme source](./D05-er-transfers.mmd)

Le registre PostgreSQL contient une fiche opération et zéro ou un reçu associé. **Une opération peut avoir zéro ou un reçu ; un reçu ne concerne qu’une seule opération.** Une opération est rattachée à un point de départ, un point d’arrivée et un agent qui l’a enregistrée.

### D05b — Comment ranger les agents et les points de vente ?

[Voir le diagramme source](./D05-er-operations.mmd)

Un point de vente peut avoir plusieurs agents et un agent peut travailler dans différents points à des périodes différentes. Les événements gardent la trace des paiements et des annulations.

## Le déroulement d’une opération

### D06 — Comment un agent accède-t-il au service réel ?

[Voir le diagramme source](./D06-onboarding.mmd)

L’administration autorise un compte agent et l’affecte à un point. À la connexion, le backend vérifie le compte, le rôle et les affectations avant d’autoriser les opérations correspondantes.

### D07 — Comment enregistrer un dépôt ?

[Voir le diagramme source](./D07-transfer-activity.mmd)

L’expéditeur remet l’argent à l’agent. Celui-ci saisit les informations, choisit le point de retrait et vérifie le montant net affiché après calcul des frais. Le dépôt enregistré reste en attente jusqu’au paiement au bénéficiaire.

### D08 — Comment remettre les espèces ?

[Voir le diagramme source](./D08-cashout.mmd)

L’agent du pays d’arrivée retrouve l’opération. Il vérifie l’identité du bénéficiaire et s’assure que l’opération est toujours en attente. Si tout est correct, il remet les espèces et confirme le paiement. Sinon, il ne paie pas.

### D09 — Comment annuler une opération ?

[Voir le diagramme source](./D09-dispute.mmd)

Seul l’administrateur peut annuler avant paiement et doit indiquer un motif. Les espèces encaissées restent en caisse; aucun remboursement automatique n’est effectué. Un agent du point de dépôt confirme ensuite la remise physique du montant exact.

### D10 — Quelles traces garder pour une annulation ?

[Voir le diagramme source](./D10-refund.mmd)

Le dossier conserve le motif, l’administrateur, la date d’annulation, puis l’agent, le montant et la date du remboursement. L’état passe de « remboursement en attente » à « remboursé » seulement après confirmation de l’agent.

### D11 — D’où viennent les espèces remises ?

[Voir le diagramme source](./D11-fraud.mmd)

L’application enregistre et suit les opérations, mais ne transporte pas l’argent. Les espèces utilisées pour le paiement sont déjà disponibles au point de vente d’arrivée.

### D12 — Que montre le tableau de bord ?

[Voir le diagramme source](./D12-reconciliation.mmd)

L’administrateur choisit une période, un point ou un agent et consulte dépôts, frais réalisés, paiements, annulations, remboursements et opérations en attente. Les devises restent séparées; un export CSV est disponible.

### D13 — Comment les droits d’accès sont-ils vérifiés ?

[Voir le diagramme source](./D13-auth-sequence.mmd)

À chaque requête, le backend vérifie la session, le rôle et, pour les opérations d’agent, l’affectation au point concerné. Les accès non autorisés sont refusés.

### D14 — Comment les deux agences se coordonnent-elles ?

[Voir le diagramme source](./D14-transfer-sequence.mmd)

L’agent de départ crée une opération et remet un reçu à l’expéditeur. L’agent d’arrivée retrouve la même référence, vérifie le bénéficiaire, puis confirme le paiement. Les deux agents mettent à jour le même dossier.

### D15 — Que prouve le QR code du reçu ?

[Voir le diagramme source](./D15-webhook.mmd)

Le QR du reçu contient une référence non prévisible. L’agent authentifié du point de destination peut la scanner pour retrouver l’opération et son état; le backend vérifie son affectation avant d’afficher les informations.

### D16 — Comment affecter un agent à une agence ?

[Voir le diagramme source](./D16-maker-checker.mmd)

L’administrateur crée ou modifie un point de vente, puis y associe les agents qui y travaillent. Une affectation peut ensuite être changée sans effacer l’historique des opérations déjà enregistrées.

## Les états et la protection

### D17 — Quels états peut prendre une opération ?

[Voir le diagramme source](./D17-transfer-state.mmd)

Après l’enregistrement du dépôt, l’opération attend le paiement. Elle devient « payée » quand l’agent d’arrivée confirme la remise des espèces. Elle peut devenir « annulée » si l’administrateur l’arrête avant le paiement.

### D18 — Un point de vente peut-il être fermé ?

[Voir le diagramme source](./D18-kyc-state.mmd)

Oui. L’administrateur peut désactiver un point de vente, puis le réactiver. Les opérations déjà enregistrées restent dans l’historique.

### D19 — Que devient une opération annulée ?

[Voir le diagramme source](./D19-dispute-state.mmd)

Une opération en attente passe à « annulation — remboursement en attente » après décision de l’administrateur. Après remboursement physique confirmé, elle passe à « annulation — remboursé ». Elle ne revient pas à l’état en attente.

### D20 — Le compte d’un agent peut-il être désactivé ?

[Voir le diagramme source](./D20-account-state.mmd)

L’administrateur peut créer manuellement des comptes admin, agent et client; le compte client n’est pas vérifié par SMS. La désactivation et la réactivation depuis l’interface restent à implémenter.

### D21 — Comment protéger les opérations ?

[Voir le diagramme source](./D21-data-security.mmd)

Les connexions utilisent des mots de passe hachés, des cookies HttpOnly et une protection CSRF; les routes vérifient le rôle et les points affectés. Annulations, remboursements, vérifications visuelles, clôtures et changements de tarifs sont journalisés. La limitation de tentatives de connexion et le durcissement de production restent à finaliser.

### D22 — Quelles actions sont réservées à chaque rôle ?

[Voir le diagramme source](./D22-risk-auth.mmd)

Les espaces sont séparés selon les rôles client, agent et admin. Les opérations et reçus sont reliés aux espaces; l’inscription publique reste désactivée jusqu’à l’intégration SMS OTP. Un compte client créé manuellement n’a pas de vérification SMS.

## À retenir

Le MVP permet les dépôts, paiements, reçus, annulations avec remboursement confirmé par l’agent, sessions de caisse séquentielles et rapports CSV. Une seule session peut être ouverte à la fois sur un point; elle est ouverte et clôturée par un agent identifié, et chaque mouvement espèces y est rattaché. À la relève, le nouveau comptage est rapproché du précédent et l’écart est tracé. La parité est fixe à 1:1, sans limite métier additionnelle de montant; la vérification d’identité est visuelle et aucune donnée de pièce n’est conservée. La migration 0005 dépend de 0004 et doit être appliquée avant d’utiliser les routes de session.
