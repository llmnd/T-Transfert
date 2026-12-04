"use client";

import { type FeedbackNotification, type Theme } from "@/features/workspace/core";
import { Moon, ShieldCheck, Sun, X } from "lucide-react";
import { type Locale } from "@/lib/types";
import styles from "@/features/workspace/styles";

export function FeedbackNotificationView({
  notification,
  onDismiss,
}: {
  notification: FeedbackNotification | null;
  onDismiss: () => void;
}) {
  if (!notification) return null;
  const isSuccess = notification.kind === "success";

  return (
    <div
      aria-atomic="true"
      aria-live={isSuccess ? "polite" : "assertive"}
      className={`${styles.feedbackToast} ${isSuccess ? styles.feedbackToastSuccess : styles.feedbackToastError}`}
      role={isSuccess ? "status" : "alert"}
    >
      <span className={styles.feedbackToastIcon}>
        {isSuccess ? <ShieldCheck size={19} /> : <X size={19} />}
      </span>
      <p>{notification.message}</p>
      <button aria-label="Fermer la notification" onClick={onDismiss} type="button">
        <X size={17} />
      </button>
    </div>
  );
}

export function ThemeToggle({
  locale,
  onToggle,
  theme,
}: {
  locale: Locale;
  onToggle: () => void;
  theme: Theme;
}) {
  const label = theme === "dark"
    ? locale === "fr" ? "Passer au thème clair" : "Switch to light theme"
    : locale === "fr" ? "Passer au thème sombre" : "Switch to dark theme";

  return (
    <button
      aria-label={label}
      className={styles.themeToggle}
      onClick={onToggle}
      title={label}
      type="button"
    >
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
