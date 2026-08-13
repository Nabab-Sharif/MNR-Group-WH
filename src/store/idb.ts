import { openDB, IDBPDatabase } from "idb";

export const STORES = [
  "units",
  "buyers",
  "carton_entries",
  "carton_rows",
  "users",
  "user_buyers",
  "notifications",
  "meta",
  "outbox",
] as const;
export type StoreName = (typeof STORES)[number];

const DB_NAME = "mnr_warehouse";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            if (name === "outbox") {
              db.createObjectStore(name, {
                keyPath: "id",
                autoIncrement: true,
              });
            } else if (name === "meta") {
              db.createObjectStore(name);
            } else {
              db.createObjectStore(name, { keyPath: "id" });
            }
          }
        }
      },
    });
  }
  return dbPromise;
}

export async function idbGetAll<T = any>(
  store: Exclude<StoreName, "meta" | "outbox">,
): Promise<T[]> {
  try {
    const db = await getDB();
    return (await db.getAll(store)) as T[];
  } catch {
    return [];
  }
}

export async function idbBulkPut(
  store: Exclude<StoreName, "meta" | "outbox">,
  rows: any[],
) {
  if (!rows?.length) return;
  const db = await getDB();
  const tx = db.transaction(store, "readwrite");
  await Promise.all(rows.map((r) => tx.store.put(r)));
  await tx.done;
}

export async function idbPut(
  store: Exclude<StoreName, "meta" | "outbox">,
  row: any,
) {
  const db = await getDB();
  await db.put(store, row);
}

export async function idbDelete(
  store: Exclude<StoreName, "meta" | "outbox">,
  id: string,
) {
  const db = await getDB();
  await db.delete(store, id);
}

export async function idbClear(store: Exclude<StoreName, "meta" | "outbox">) {
  const db = await getDB();
  await db.clear(store);
}

export async function metaGet<T = any>(key: string): Promise<T | undefined> {
  const db = await getDB();
  return db.get("meta", key);
}

export async function metaSet(key: string, value: any) {
  const db = await getDB();
  await db.put("meta", value, key);
}

export async function outboxAdd(op: {
  table: string;
  action: string;
  payload: any;
  ts: number;
}) {
  const db = await getDB();
  await db.add("outbox", op);
}

export async function outboxAll(): Promise<any[]> {
  const db = await getDB();
  return db.getAll("outbox");
}

export async function outboxRemove(id: number) {
  const db = await getDB();
  await db.delete("outbox", id);
}
