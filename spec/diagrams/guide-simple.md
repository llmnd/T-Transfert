# Lire les diagrammes de T Transfert

Ces dessins expliquent le fonctionnement simple des transferts en espèces entre le Sénégal et le Tchad. Ils montrent qui intervient, ce qui se passe au guichet et quelles informations doivent être conservées.

> **Important :** la maquette propose un compte de démonstration au bénéficiaire, avec un QR et un solde correspondant aux transferts encore à payer. Ce solde n’est pas un portefeuille réel. L’agent vérifie toujours l’identité et remet les espèces ; aucun argent ne circule dans l’application.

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

Dans la maquette, les opérations sont conservées dans le navigateur. Dans le futur service réel, elles devront être enregistrées dans un registre central protégé. La maquette n’est pas encore ce service réel.

### D03-client — Que font l’expéditeur et le bénéficiaire ?

[Voir le diagramme source](./D03-client.mmd)

L’expéditeur remet les espèces et donne les informations nécessaires à l’agent. Le bénéficiaire peut montrer son QR de démonstration à l’agent. Celui-ci retrouve les transferts en attente liés à son nom, vérifie son identité, puis confirme la remise des espèces. Une fois les transferts payés, le solde d’attente revient à zéro.

### D03-agent — Quel est le rôle de l’agent ?

[Voir le diagramme source](./D03-agent.mmd)

L’agent de départ saisit les informations, calcule les frais et enregistre le dépôt. L’agent d’arrivée retrouve la référence, vérifie le bénéficiaire et confirme la remise des espèces.

### D03-admin — Quel est le rôle de l’administrateur ?

[Voir le diagramme source](./D03-admin.mmd)

L’administrateur gère les points de vente et les agents, suit l’activité et les frais, et peut annuler une opération qui n’a pas encore été payée en indiquant un motif.

### D03-compliance — Qui sont les personnes externes ?

[Voir le diagramme source](./D03-compliance.mmd)

L’expéditeur interagit avec l’agent au guichet. Le bénéficiaire dispose d’un espace de démonstration pour consulter son QR et le montant qu’il lui reste à retirer. Ce compte n’est pas sécurisé par une vraie authentification et ne contient pas d’argent.

### D03-support — À quoi sert le compte bénéficiaire ?

[Voir le diagramme source](./D03-support.mmd)

Le bénéficiaire peut montrer son QR pour aider l’agent à retrouver ses transferts non payés. Le solde visible correspond uniquement au montant encore à remettre. Il baisse après chaque paiement et atteint zéro lorsque tous les transferts sont payés. Ce n’est ni un compte bancaire ni un portefeuille électronique.

## Les données et leurs liens

### D04 — Quelles sont les principales informations ?

[Voir le diagramme source](./D04-domain.mmd)

Une opération relie les agents, le point de départ, le point d’arrivée et le reçu. Elle conserve aussi le montant, les frais et son statut.

### D04b — Quelles informations complètent une opération ?

[Voir le diagramme source](./D04-domain-operations.mmd)

Le schéma ajoute les affectations d’agents aux points de vente, les règles de frais et les événements qui expliquent ce qui a changé. L’expéditeur et le bénéficiaire sont des personnes mentionnées dans l’opération, pas des utilisateurs de l’application.

### D05 — Comment ranger les opérations et les reçus ?

[Voir le diagramme source](./D05-er-transfers.mmd)

Le registre futur aura une fiche opération et un reçu associé. **Une opération peut avoir zéro ou un reçu dans le registre ; un reçu ne peut concerner qu’une seule opération.** Une opération est rattachée à un point de départ, un point d’arrivée et un agent qui l’a enregistrée.

### D05b — Comment ranger les agents et les points de vente ?

[Voir le diagramme source](./D05-er-operations.mmd)

Un point de vente peut avoir plusieurs agents et un agent peut travailler dans différents points à des périodes différentes. Les événements gardent la trace des paiements et des annulations.

## Le déroulement d’une opération

### D06 — Comment un agent accède-t-il au service réel ?

[Voir le diagramme source](./D06-onboarding.mmd)

L’administration autorise un compte agent. Lorsqu’il se connecte, le système vérifie que son compte est actif et lui montre seulement les opérations permises par son rôle et son point de vente. Cette connexion sécurisée reste à construire.

### D07 — Comment enregistrer un dépôt ?

[Voir le diagramme source](./D07-transfer-activity.mmd)

L’expéditeur remet l’argent à l’agent. Celui-ci saisit les informations, choisit le point de retrait et vérifie le montant net affiché après calcul des frais. Le dépôt enregistré reste en attente jusqu’au paiement au bénéficiaire.

### D08 — Comment remettre les espèces ?

[Voir le diagramme source](./D08-cashout.mmd)

L’agent du pays d’arrivée retrouve l’opération. Il vérifie l’identité du bénéficiaire et s’assure que l’opération est toujours en attente. Si tout est correct, il remet les espèces et confirme le paiement. Sinon, il ne paie pas.

### D09 — Comment annuler une opération ?

[Voir le diagramme source](./D09-dispute.mmd)

L’administrateur vérifie le statut. Si l’opération n’est pas encore payée, il saisit un motif et l’annule. Si elle est déjà payée, cette annulation est refusée.

### D10 — Quelles traces garder pour une annulation ?

[Voir le diagramme source](./D10-refund.mmd)

Le dossier conserve le motif de l’annulation, la personne qui l’a faite et la date. Cela permet de comprendre plus tard pourquoi l’opération a été arrêtée.

### D11 — D’où viennent les espèces remises ?

[Voir le diagramme source](./D11-fraud.mmd)

L’application enregistre et suit les opérations, mais ne transporte pas l’argent. Les espèces utilisées pour le paiement sont déjà disponibles au point de vente d’arrivée.

### D12 — Que montre le tableau de bord ?

[Voir le diagramme source](./D12-reconciliation.mmd)

L’administrateur choisit une période et consulte les opérations, les frais et leur statut. Les sommes en XOF et en XAF restent séparées : le tableau de bord ne suppose pas de conversion entre les deux.

### D13 — Comment les droits d’accès sont-ils vérifiés ?

[Voir le diagramme source](./D13-auth-sequence.mmd)

À la connexion, le futur service vérifiera le compte, le rôle et le point de vente. Il autorisera les actions prévues pour cette personne ou refusera l’accès si le compte est inactif.

### D14 — Comment les deux agences se coordonnent-elles ?

[Voir le diagramme source](./D14-transfer-sequence.mmd)

L’agent de départ crée une opération et remet un reçu à l’expéditeur. L’agent d’arrivée retrouve la même référence, vérifie le bénéficiaire, puis confirme le paiement. Les deux agents mettent à jour le même dossier.

### D15 — Que prouve le QR code du reçu ?

[Voir le diagramme source](./D15-webhook.mmd)

Dans la maquette, le QR code contient seulement la référence de l’opération. Pour prouver qu’un reçu est authentique, il faudra un service sécurisé qui vérifie cette référence. Le QR de démonstration ne suffit pas.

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

Une opération en attente passe à l’état « annulée » après une décision de l’administrateur. Son motif et sa trace doivent rester consultables ; elle ne revient pas automatiquement à l’état en attente.

### D20 — Le compte d’un agent peut-il être désactivé ?

[Voir le diagramme source](./D20-account-state.mmd)

Oui. L’administration pourra désactiver le compte d’un agent qui ne doit plus accéder au service, puis le réactiver si nécessaire. Cette gestion réelle des comptes n’est pas fournie par la maquette.

### D21 — Comment protéger les opérations ?

[Voir le diagramme source](./D21-data-security.mmd)

Le service réel devra contrôler les connexions, limiter les actions selon les rôles, protéger les informations et garder l’historique. La maquette stocke des données dans le navigateur et ne fournit pas ces garanties de production.

### D22 — Quelles actions sont réservées à chaque rôle ?

[Voir le diagramme source](./D22-risk-auth.mmd)

Un agent enregistre les dépôts, paie les bénéficiaires et consulte les opérations de son point de vente. L’administrateur gère les points, les agents, les rapports et les annulations autorisées. Les expéditeurs et les bénéficiaires n’ont pas de connexion.

## À retenir

Le processus est un échange d’espèces organisé entre deux agences. L’application enregistre le dépôt, calcule les frais, permet à l’agent d’arrivée de confirmer le paiement et donne à l’administration une vue de l’activité. Les règles de conversion XOF/XAF, l’authentification réelle et la vérification sécurisée des reçus restent à confirmer ou à construire.
