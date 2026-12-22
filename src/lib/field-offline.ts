const DB = "oswal-field";
const QUEUE = "queue";
const VISITS = "visits";

export type QueuedUpdate = {
  id: string;
  key: string;
  path: string;
  body: unknown;
  at: number;
  attempts: number;
};

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(QUEUE)) db.createObjectStore(QUEUE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(VISITS)) db.createObjectStore(VISITS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheVisits(visits: { id: string }[]) {
  const db = await openDb();
  const tx = db.transaction(VISITS, "readwrite");
  const store = tx.objectStore(VISITS);
  store.clear();
  for (const visit of visits) store.put(visit);
  await txDone(tx);
}

export async function readCachedVisits<T>() {
  const db = await openDb();
  return new Promise<T[]>((resolve, reject) => {
    const request = db.transaction(VISITS).objectStore(VISITS).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

export async function enqueueUpdate(path: string, body: unknown) {
  const item: QueuedUpdate = { id: crypto.randomUUID(), key: crypto.randomUUID(), path, body, at: Date.now(), attempts: 0 };
  const db = await openDb();
  const tx = db.transaction(QUEUE, "readwrite");
  tx.objectStore(QUEUE).put(item);
  await txDone(tx);
  return item;
}

export async function queuedUpdates() {
  const db = await openDb();
  return new Promise<QueuedUpdate[]>((resolve, reject) => {
    const request = db.transaction(QUEUE).objectStore(QUEUE).getAll();
    request.onsuccess = () => resolve((request.result as QueuedUpdate[]).sort((a, b) => a.at - b.at));
    request.onerror = () => reject(request.error);
  });
}

async function removeUpdate(id: string) {
  const db = await openDb();
  const tx = db.transaction(QUEUE, "readwrite");
  tx.objectStore(QUEUE).delete(id);
  await txDone(tx);
}

async function bumpAttempt(item: QueuedUpdate) {
  const db = await openDb();
  const tx = db.transaction(QUEUE, "readwrite");
  tx.objectStore(QUEUE).put({ ...item, attempts: item.attempts + 1 });
  await txDone(tx);
}

export async function syncQueue() {
  const items = await queuedUpdates();
  let synced = 0;
  for (const item of items) {
    try {
      const response = await fetch(item.path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": item.key },
        body: JSON.stringify(item.body),
      });
      if (!response.ok) {
        await bumpAttempt(item);
        break;
      }
      await removeUpdate(item.id);
      synced += 1;
    } catch {
      await bumpAttempt(item);
      break;
    }
  }
  return { synced, remaining: (await queuedUpdates()).length };
}
