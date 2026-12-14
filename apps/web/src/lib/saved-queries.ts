import type { Value } from "convex/values";

import { SAVED_QUERIES_DB as DB_NAME, SAVED_QUERIES_STORE as STORE } from "@/lib/boot-script";

const PREFIX = "neram:q:";
const GLOBAL_QUERIES = new Set(["workspaces:listMine", "users:me"]);
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const READY_TIMEOUT = 500;

type SavedRecord = { value: Value; savedAt: number };
type SavedEntries = Array<[IDBValidKey, SavedRecord]>;

declare global {
  interface Window {
    __neramSaved?: Promise<SavedEntries>;
    __neramSavedEntries?: SavedEntries;
  }
}

const memory = new Map<string, Value>();
const pendingWrites = new Map<string, Value>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let database: Promise<IDBDatabase | null> | undefined;

function openDatabase() {
  database ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return database;
}

async function withStore(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void) {
  const db = await openDatabase();
  if (!db) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(STORE, mode);
      run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readAll(): Promise<SavedEntries> {
  if (window.__neramSaved) {
    return window.__neramSaved;
  }
  let keys: IDBRequest<Array<IDBValidKey>> | undefined;
  let values: IDBRequest<Array<SavedRecord>> | undefined;
  await withStore("readonly", (store) => {
    keys = store.getAllKeys();
    values = store.getAll();
  });
  const allValues = values?.result ?? [];
  return (keys?.result ?? []).map((key, index) => [key, allValues[index]]);
}

function isSavedRecord(value: unknown): value is SavedRecord {
  return typeof value === "object" && value !== null && "savedAt" in value && "value" in value;
}

function dropLegacyEntries() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // No storage, nothing to clear.
  }
}

function apply(entries: SavedEntries) {
  const now = Date.now();
  const stale: Array<IDBValidKey> = [];
  for (const [key, record] of entries) {
    if (typeof key !== "string" || !isSavedRecord(record) || now - record.savedAt > MAX_AGE) {
      stale.push(key);
      continue;
    }
    memory.set(key, record.value);
  }
  dropLegacyEntries();
  if (stale.length > 0) {
    void withStore("readwrite", (store) => {
      for (const key of stale) {
        store.delete(key);
      }
    });
  }
  settled = true;
}

let loaded: Promise<void> | undefined;
let settled = typeof window === "undefined";

export function savedQueriesReady(): Promise<void> | undefined {
  if (!loaded && !settled && window.__neramSavedEntries) {
    apply(window.__neramSavedEntries);
  }
  if (settled) {
    return undefined;
  }
  loaded ??= readAll()
    .then(apply)
    .catch(() => {
      settled = true;
    });
  return Promise.race([
    loaded,
    new Promise<void>((resolve) => {
      setTimeout(resolve, READY_TIMEOUT);
    }),
  ]);
}

export function savedQueryKey(scope: string, name: string, args: unknown) {
  const scoped = GLOBAL_QUERIES.has(name) ? "_" : scope;
  return `${PREFIX}${scoped}:${name}:${JSON.stringify(args ?? {})}`;
}

export function readSavedQuery(key: string): Value | undefined {
  return memory.get(key);
}

function flushWrites() {
  flushTimer = undefined;
  const now = Date.now();
  const entries = [...pendingWrites];
  pendingWrites.clear();
  void withStore("readwrite", (store) => {
    for (const [key, value] of entries) {
      try {
        store.put({ value, savedAt: now }, key);
      } catch {
        store.delete(key);
      }
    }
  });
}

export function saveQuery(key: string, value: Value) {
  memory.set(key, value);
  pendingWrites.set(key, value);
  flushTimer ??= setTimeout(flushWrites, 300);
}

export function clearSavedQueries() {
  memory.clear();
  pendingWrites.clear();
  void withStore("readwrite", (store) => store.clear());
  dropLegacyEntries();
}
