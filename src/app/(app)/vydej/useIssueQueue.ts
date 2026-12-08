"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { idbQueueStore } from "@/lib/browser-storage";
import { flushQueue, sendIssue, type FlushReport, type QueuedIssue } from "@/lib/offline-queue";

const RETRY_MS = 20_000;

/** Stav offline fronty a automatické odesílání po obnovení sítě. */
export function useIssueQueue(userId: string, onFlushed: (report: FlushReport) => void) {
  const [items, setItems] = useState<QueuedIssue[]>([]);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [needsLogin, setNeedsLogin] = useState(false);
  const flushing = useRef<Promise<void> | null>(null);
  const onFlushedRef = useRef(onFlushed);

  useEffect(() => {
    onFlushedRef.current = onFlushed;
  }, [onFlushed]);

  const refresh = useCallback(async () => {
    const all = await idbQueueStore.list();
    setItems(all.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt)));
  }, []);

  const flush = useCallback(async () => {
    if (flushing.current) return flushing.current;
    flushing.current = (async () => {
      try {
        const report = await flushQueue(idbQueueStore, userId, (item) => sendIssue(item));
        setNeedsLogin(report.stoppedBy === "unauthorized");
        if (report.stoppedBy === "network") setOnline(false);
        else if (report.sent.length > 0) setOnline(true);
        await refresh();
        onFlushedRef.current(report);
      } finally {
        flushing.current = null;
      }
    })();
    return flushing.current;
  }, [refresh, userId]);

  const enqueue = useCallback(
    async (item: QueuedIssue) => {
      await idbQueueStore.put(item);
      await refresh();
      await flush();
    },
    [flush, refresh],
  );

  const discard = useCallback(
    async (id: string) => {
      await idbQueueStore.remove(id);
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      void flush();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    // Načtení fronty z IndexedDB je asynchronní (setState až po await), pravidlo je zde planý poplach.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh().then(() => flush());
    const timer = window.setInterval(() => {
      if (navigator.onLine) void flush();
    }, RETRY_MS);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.clearInterval(timer);
    };
  }, [flush, refresh]);

  return {
    online,
    needsLogin,
    pending: items.filter((i) => i.status === "pending" && i.userId === userId),
    failed: items.filter((i) => i.status === "failed" && i.userId === userId),
    otherUsers: items.filter((i) => i.userId !== userId),
    enqueue,
    discard,
    flush,
  };
}
