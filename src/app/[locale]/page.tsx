import { notFound } from "next/navigation";
import { AuthWorkspace } from "@/features/auth/auth-workspace";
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

  return <AuthWorkspace initialLocale={locale as Locale} />;
}
