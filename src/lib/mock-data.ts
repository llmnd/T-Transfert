import type { TransferRecord } from "@/lib/types";

export const initialTransfers: TransferRecord[] = [
  {
    id: "TT-2048",
    recipient: "Amina Mahamat",
    country: "Tchad",
    sendAmount: 240000,
    sendCurrency: "XAF",
    receiveAmount: 240000,
    currency: "XAF",
    status: "paid",
    date: "2026-11-28T14:18:00.000Z",
    receiptNumber: "TT-2026-00482",
  },
  {
    id: "TT-2047",
    recipient: "Moussa Saleh",
    country: "Tchad",
    sendAmount: 85000,
    sendCurrency: "XAF",
    receiveAmount: 85000,
    currency: "XAF",
    status: "processing",
    date: "2026-11-26T09:42:00.000Z",
    receiptNumber: "TT-2026-00471",
  },
  {
    id: "TT-2046",
    recipient: "Fatime Hassan",
    country: "Tchad",
    sendAmount: 120000,
    sendCurrency: "XAF",
    receiveAmount: 120000,
    currency: "XAF",
    status: "paid",
    date: "2026-11-21T17:05:00.000Z",
    receiptNumber: "TT-2026-00453",
  },
];

export function isTransferRecord(value: unknown): value is TransferRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.recipient === "string" &&
    typeof record.country === "string" &&
    typeof record.sendAmount === "number" &&
    typeof record.sendCurrency === "string" &&
    typeof record.receiveAmount === "number" &&
    typeof record.currency === "string" &&
    ["processing", "paid", "failed", "refunded"].includes(String(record.status)) &&
    typeof record.date === "string" &&
    typeof record.receiptNumber === "string"
  );
}
