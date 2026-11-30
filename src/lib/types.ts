export type Locale = "fr" | "en";
export type DisplayMode = "prototype" | "requirements" | "split";
export type DemoState = "normal" | "loading" | "empty" | "error" | "offline";
export type DemoActor = "client" | "agent" | "admin" | "support" | "compliance";
export type ScreenId =
  | "home"
  | "send"
  | "history"
  | "notifications"
  | "security"
  | "support"
  | "onboarding"
  | "agent"
  | "admin"
  | "supportDesk"
  | "compliance"
  | "tracking"
  | "receipt"
  | "dispute"
  | "documentation"
  | "tariffs";
export type DocTab =
  | "requirements"
  | "diagrams"
  | "tariffs"
  | "data"
  | "api"
  | "security"
  | "roles"
  | "glossary"
  | "questions"
  | "traceability"
  | "settings"
  | "export";

export interface LocalizedText {
  fr: string;
  en?: string;
}

export type RequirementPriority = "critical" | "high" | "medium" | "low";
export type RequirementStatus =
  | "proposed"
  | "validated"
  | "in_progress"
  | "done"
  | "blocked";

export interface Requirement {
  id: string;
  title: LocalizedText;
  description: LocalizedText;
  actor: string;
  priority: RequirementPriority;
  status: RequirementStatus;
  module: string;
  screenIds: ScreenId[];
  apiIds: string[];
  tableIds: string[];
  diagramIds: string[];
  updatedAt: string;
  notes?: LocalizedText;
}

export interface DiagramMetadata {
  id: string;
  title: string;
  description: string;
  audience: string;
  requirementIds: string[];
  updatedAt: string;
  file: string;
}

export interface TransferRecord {
  id: string;
  recipient: string;
  country: string;
  sendAmount: number;
  sendCurrency: string;
  receiveAmount: number;
  currency: string;
  status: "processing" | "paid" | "failed" | "refunded";
  date: string;
  receiptNumber: string;
}
