/** Úložiště v prohlížeči (IndexedDB). Local Storage se pro frontu nepoužívá: iOS ho maže agresivněji. */
import { createStore, del, get, set, values } from "idb-keyval";
import type { Catalog } from "@/lib/issue-types";
import type { QueuedIssue, QueueStore } from "@/lib/offline-queue";

const queueDb = () => createStore("sklad-fronta", "vydeje");
const catalogDb = () => createStore("sklad-katalog", "katalog");

export const idbQueueStore: QueueStore = {
  list: () => values<QueuedIssue>(queueDb()),
  put: (item) => set(item.id, item, queueDb()),
  remove: (id) => del(id, queueDb()),
};

export const loadCatalog = () => get<Catalog>("katalog", catalogDb());
export const saveCatalog = (catalog: Catalog) => set("katalog", catalog, catalogDb());
