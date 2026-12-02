import type { Locale } from "@/lib/types";

export function localized(text: { fr: string; en?: string }, locale: Locale) {
  return locale === "en" ? (text.en ?? text.fr) : text.fr;
}
