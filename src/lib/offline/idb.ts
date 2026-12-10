import type { AuditLog, EdmsDatabase, LoopCheck } from "@/lib/types/edms";

const DB_NAME = "spi_core_edms_offline_v1";
const DB_VERSION = 1;
const STORE_SNAPSHOT = "snapshot";
const STORE_OUTBOX = "outbox";
const SNAPSHOT_KEY = "edms_db_latest";
const USER_KEY = "edms_last_auth_user";

export interface CachedAuthUser {
  id: string;
  email: string;
  fullName: string;
}

export interface OfflineLoopCheckQueueItem {
  id: string;
  createdAt: string;
  type: "loop_check_save" | "loop_check_certify";
  projectId: string;
  instrumentId: string;
  instrumentTag: string;
  loopCheck: LoopCheck;
  signatureDataUrl: string | null;
  auditLog: AuditLog;
  attempts: number;
  lastError?: string | null;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SNAPSHOT)) {
        db.createObjectStore(STORE_SNAPSHOT);
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSaveSnapshot(data: EdmsDatabase): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOT, "readwrite");
      tx.objectStore(STORE_SNAPSHOT).put(data, SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal
  }
}

export async function idbLoadSnapshot(): Promise<EdmsDatabase | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openDb();
    const res = await new Promise<EdmsDatabase | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOT, "readonly");
      const req = tx.objectStore(STORE_SNAPSHOT).get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve((req.result as EdmsDatabase) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function idbSaveCachedUser(user: CachedAuthUser | null): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOT, "readwrite");
      if (user) {
        tx.objectStore(STORE_SNAPSHOT).put(user, USER_KEY);
      } else {
        tx.objectStore(STORE_SNAPSHOT).delete(USER_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal
  }
}

export async function idbLoadCachedUser(): Promise<CachedAuthUser | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openDb();
    const res = await new Promise<CachedAuthUser | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOT, "readonly");
      const req = tx.objectStore(STORE_SNAPSHOT).get(USER_KEY);
      req.onsuccess = () => resolve((req.result as CachedAuthUser) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function idbGetOutbox(): Promise<OfflineLoopCheckQueueItem[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openDb();
    const items = await new Promise<OfflineLoopCheckQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, "readonly");
      const req = tx.objectStore(STORE_OUTBOX).getAll();
      req.onsuccess = () => {
        const list = (req.result as OfflineLoopCheckQueueItem[]) ?? [];
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items;
  } catch {
    return [];
  }
}

export async function idbUpsertOutboxItem(item: OfflineLoopCheckQueueItem): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, "readwrite");
    tx.objectStore(STORE_OUTBOX).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function idbRemoveOutboxItem(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, "readwrite");
    tx.objectStore(STORE_OUTBOX).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
