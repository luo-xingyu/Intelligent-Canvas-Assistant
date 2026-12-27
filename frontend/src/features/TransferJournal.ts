// Only unsent files and job metadata live here. Login sessions never leave the backend.
export type TransferResult = { dest?: string; error?: string };
export type TransferRecord = {
  key: string;
  profile: string;
  name: string;
  folder: string;
  space: string;
  file: File | { id: string } | null;
  upload: boolean;
  status: string;
  error?: string;
  dest?: string;
  resolve?: ((result: TransferResult) => void) | null;
};
const opened = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("zhike-transfers", 1);
  req.onupgradeneeded = () =>
    req.result.createObjectStore("pending", { keyPath: "key" });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function journal(job?: TransferRecord): Promise<TransferRecord[]> {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pending", job ? "readwrite" : "readonly");
    const store = tx.objectStore("pending");
    let request: IDBRequest<TransferRecord[]> | undefined;
    if (!job) request = store.getAll();
    else if (!job.file) store.delete(job.key);
    else {
      const { resolve, ...row } = job;
      store.put(row);
    }
    tx.oncomplete = () => resolve(request?.result ?? []);
    tx.onabort = () => reject(tx.error);
  });
}
