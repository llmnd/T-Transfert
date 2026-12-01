import type { CountryCode, OperationRecord, PointOfSale } from "@/lib/types";

export const demoClientAccount = {
  code: "TT-CLIENT-AMIRA-0001",
  name: "Amira Benali",
} as const;

export const initialPointsOfSale: PointOfSale[] = [
  { id: "sn-dakar-plateau", name: "Agence Plateau", city: "Dakar", country: "SN", active: true, agents: ["Mamadou Ndiaye"] },
  { id: "sn-thies-centre", name: "Agence Centre", city: "Thiès", country: "SN", active: true, agents: ["Awa Diop"] },
  { id: "td-ndjamena-centre", name: "Agence Centre", city: "N'Djamena", country: "TD", active: true, agents: ["Mahamat Saleh"] },
  { id: "td-moundou-marche", name: "Agence du Marché", city: "Moundou", country: "TD", active: true, agents: ["Fatimé Ali"] },
];

export function createInitialOperations(): OperationRecord[] {
  function daysAgo(days: number) {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return date.toISOString();
  }

  return [
  {
    id: "OP-000128",
    receiptNumber: "TT-2026-000128",
    senderName: "Aminata Fall",
    senderPhone: "+221 77 000 01 28",
    recipientName: "Amira Benali",
    recipientPhone: "+235 66 000 01 28",
    sourceCountry: "SN",
    destinationCountry: "TD",
    sourceCurrency: "XOF",
    destinationCurrency: "XAF",
    amountSent: 100000,
    feeRate: 0.02,
    feeAmount: 2000,
    amountToReceive: 98000,
    sourcePointId: "sn-dakar-plateau",
    sourcePointName: "Agence Plateau, Dakar",
    destinationPointId: "td-ndjamena-centre",
    destinationPointName: "Agence Centre, N'Djamena",
    recordedBy: "Mamadou Ndiaye",
    paidBy: null,
    status: "awaiting_payout",
    createdAt: daysAgo(0),
    paidAt: null,
  },
  {
    id: "OP-000127",
    receiptNumber: "TT-2026-000127",
    senderName: "Mahamat Djarma",
    senderPhone: "+235 66 000 01 27",
    recipientName: "Ibrahima Ba",
    recipientPhone: "+221 77 000 01 27",
    sourceCountry: "TD",
    destinationCountry: "SN",
    sourceCurrency: "XAF",
    destinationCurrency: "XOF",
    amountSent: 200000,
    feeRate: 0.07,
    feeAmount: 14000,
    amountToReceive: 186000,
    sourcePointId: "td-ndjamena-centre",
    sourcePointName: "Agence Centre, N'Djamena",
    destinationPointId: "sn-dakar-plateau",
    destinationPointName: "Agence Plateau, Dakar",
    recordedBy: "Mahamat Saleh",
    paidBy: null,
    status: "awaiting_payout",
    createdAt: daysAgo(0),
    paidAt: null,
  },
  {
    id: "OP-000126",
    receiptNumber: "TT-2026-000126",
    senderName: "Moussa Diop",
    senderPhone: "+221 77 000 01 26",
    recipientName: "Moussa Saleh",
    recipientPhone: "+235 66 000 01 26",
    sourceCountry: "SN",
    destinationCountry: "TD",
    sourceCurrency: "XOF",
    destinationCurrency: "XAF",
    amountSent: 50000,
    feeRate: 0.02,
    feeAmount: 1000,
    amountToReceive: 49000,
    sourcePointId: "sn-thies-centre",
    sourcePointName: "Agence Centre, Thiès",
    destinationPointId: "td-moundou-marche",
    destinationPointName: "Agence du Marché, Moundou",
    recordedBy: "Awa Diop",
    paidBy: "Fatimé Ali",
    status: "paid",
    createdAt: daysAgo(1),
    paidAt: daysAgo(1),
  },
  ];
}

export function feeRateFor(sourceCountry: CountryCode) {
  return sourceCountry === "SN" ? 0.02 : 0.07;
}

export function countryName(country: CountryCode) {
  return country === "SN" ? "Sénégal" : "Tchad";
}

export function currencyFor(country: CountryCode) {
  return country === "SN" ? "XOF" as const : "XAF" as const;
}

export function isOperationRecord(value: unknown): value is OperationRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string"
    && typeof record.receiptNumber === "string"
    && typeof record.senderName === "string"
    && typeof record.senderPhone === "string"
    && typeof record.recipientName === "string"
    && typeof record.recipientPhone === "string"
    && (record.sourceCountry === "SN" || record.sourceCountry === "TD")
    && (record.destinationCountry === "SN" || record.destinationCountry === "TD")
    && (record.sourceCurrency === "XOF" || record.sourceCurrency === "XAF")
    && (record.destinationCurrency === "XOF" || record.destinationCurrency === "XAF")
    && typeof record.amountSent === "number"
    && typeof record.feeRate === "number"
    && typeof record.feeAmount === "number"
    && typeof record.amountToReceive === "number"
    && typeof record.sourcePointId === "string"
    && typeof record.sourcePointName === "string"
    && typeof record.destinationPointId === "string"
    && typeof record.destinationPointName === "string"
    && typeof record.recordedBy === "string"
    && (typeof record.paidBy === "string" || record.paidBy === null)
    && (record.status === "awaiting_payout" || record.status === "paid" || record.status === "cancelled")
    && typeof record.createdAt === "string"
    && (typeof record.paidAt === "string" || record.paidAt === null)
    && (record.cancellationReason === undefined || typeof record.cancellationReason === "string")
    && (record.cancelledBy === undefined || typeof record.cancelledBy === "string")
    && (record.cancelledAt === undefined || typeof record.cancelledAt === "string")
    && (record.status !== "cancelled" || (
      typeof record.cancellationReason === "string"
      && typeof record.cancelledBy === "string"
      && typeof record.cancelledAt === "string"
    ));
}

export function isPointOfSale(value: unknown): value is PointOfSale {
  if (!value || typeof value !== "object") return false;
  const point = value as Record<string, unknown>;
  return typeof point.id === "string"
    && typeof point.name === "string"
    && typeof point.city === "string"
    && (point.country === "SN" || point.country === "TD")
    && typeof point.active === "boolean"
    && Array.isArray(point.agents)
    && point.agents.every((agent) => typeof agent === "string");
}
