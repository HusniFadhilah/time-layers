/** IndexedDB persistence for saved views and local contributions. Nothing leaves the device. */
export type StoreName = "collections" | "contributions";
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("time-layers", 1);
    r.onupgradeneeded = () => { for (const s of ["collections", "contributions"]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: "id" }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
    tx.oncomplete = () => { db.close(); res(req.result as T); };
    tx.onerror = () => { db.close(); rej(tx.error); };
  });
}
export const listAll = <T>(s: StoreName) => run<T[]>(s, "readonly", (o) => o.getAll());
export const put = <T extends { id: string }>(s: StoreName, v: T) => run<void>(s, "readwrite", (o) => o.put(v));
export const remove = (s: StoreName, id: string) => run<void>(s, "readwrite", (o) => o.delete(id));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export interface SavedView { id: string; title: string; url: string; note: string; createdAt: string }
