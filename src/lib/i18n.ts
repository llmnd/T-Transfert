import type { Locale } from "@/lib/types";

const copy = {
  fr: {
    navHome: "Accueil",
    navSend: "Envoyer",
    navHistory: "Historique",
    navNotifications: "Notifications",
    navSecurity: "Sécurité",
    navSupport: "Assistance",
    navAgent: "Espace agent",
    navAdmin: "Administration",
    navTariffs: "Tarifs",
    welcome: "Bonjour, Amira",
    available: "Solde disponible",
    sendMoney: "Envoyer de l’argent",
    recentTransfers: "Vos derniers transferts",
    seeAll: "Tout voir",
    documentation: "Centre de documentation",
    prototype: "Maquette",
    requirements: "Cahier",
    split: "Split",
    simulated: "Démonstration — toutes les opérations sont simulées.",
    from: "Vous envoyez",
    to: "Le bénéficiaire reçoit",
    next: "Continuer",
    confirm: "Confirmer le transfert",
    cancel: "Annuler",
    paid: "Transfert effectué",
    close: "Fermer",
  },
  en: {
    navHome: "Home",
    navSend: "Send",
    navHistory: "Activity",
    navNotifications: "Notifications",
    navSecurity: "Security",
    navSupport: "Support",
    navAgent: "Agent workspace",
    navAdmin: "Administration",
    navTariffs: "Tariffs",
    welcome: "Good morning, Amira",
    available: "Available balance",
    sendMoney: "Send money",
    recentTransfers: "Recent transfers",
    seeAll: "View all",
    documentation: "Documentation centre",
    prototype: "Prototype",
    requirements: "Requirements",
    split: "Split",
    simulated: "Demo — all transactions are simulated.",
    from: "You send",
    to: "Recipient gets",
    next: "Continue",
    confirm: "Confirm transfer",
    cancel: "Cancel",
    paid: "Transfer complete",
    close: "Close",
  },
} satisfies Record<Locale, Record<string, string>>;

export type CopyKey = keyof typeof copy.fr;

export function getCopy(locale: Locale) {
  return copy[locale];
}

export function localized(text: { fr: string; en?: string }, locale: Locale) {
  return locale === "en" ? (text.en ?? text.fr) : text.fr;
}
