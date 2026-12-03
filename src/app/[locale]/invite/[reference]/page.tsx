import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { RecipientInvite } from "@/components/recipient-invite";
import type { Locale } from "@/lib/types";

export const metadata: Metadata = {
  title: "Invitation de retrait — T Transfert",
  robots: { index: false, follow: false },
};

type InviteParams = Promise<{ locale: string; reference: string }>;

async function InviteContent({ params }: { params: InviteParams }) {
  const { locale, reference } = await params;
  if (locale !== "fr" && locale !== "en") notFound();

  return <RecipientInvite key={reference} locale={locale as Locale} reference={reference} />;
}

export default function RecipientInvitePage({ params }: { params: InviteParams }) {
  return (
    <Suspense fallback={<main><p>Chargement de l’invitation…</p></main>}>
      <InviteContent params={params} />
    </Suspense>
  );
}
