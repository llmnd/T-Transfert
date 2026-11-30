import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import type { Locale } from "@/lib/types";

export function generateStaticParams() {
  return [{ locale: "fr" }, { locale: "en" }];
}

export const instant = false;

export default async function LocalizedHome({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (locale !== "fr" && locale !== "en") notFound();

  return <AppShell initialLocale={locale as Locale} />;
}
