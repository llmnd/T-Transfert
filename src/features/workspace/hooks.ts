"use client";

import { useEffect, useRef, useState } from "react";
import type { FeedbackNotification } from "@/features/workspace/core";

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const updateStatus = () => setOnline(navigator.onLine);
    updateStatus();
    window.addEventListener("online", updateStatus);
    window.addEventListener("offline", updateStatus);
    return () => {
      window.removeEventListener("online", updateStatus);
      window.removeEventListener("offline", updateStatus);
    };
  }, []);

  return online;
}

export function useFeedbackNotification(error: string, success: string) {
  const [notification, setNotification] = useState<FeedbackNotification | null>(null);
  const notificationSequence = useRef(0);

  useEffect(() => {
    const message = error || success;
    const id = message ? ++notificationSequence.current : null;
    const kind = error ? "error" : "success";
    let dismissTimeout: number | undefined;
    const showTimeout = window.setTimeout(() => {
      if (!message || id === null) {
        setNotification(null);
        return;
      }

      setNotification({ id, kind, message });
      dismissTimeout = window.setTimeout(
        () => setNotification((current) => current?.id === id ? null : current),
        kind === "success" ? 4500 : 6500,
      );
    }, 0);
    return () => {
      window.clearTimeout(showTimeout);
      if (dismissTimeout !== undefined) window.clearTimeout(dismissTimeout);
    };
  }, [error, success]);

  return { notification, dismiss: () => setNotification(null) };
}
