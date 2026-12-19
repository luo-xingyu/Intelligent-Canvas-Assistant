// Only unsent files and job metadata live here. Login sessions never leave the backend.
const opened = new Promise((resolve, reject) => {
  const req = indexedDB.open("zhike-transfers", 1);
  req.onupgradeneeded = () =>
    req.result.createObjectStore("pending", { keyPath: "key" });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function journal(job) {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pending", job ? "readwrite" : "readonly");
    const store = tx.objectStore("pending");
    let request;
    if (!job) request = store.getAll();
    else if (!job.file) store.delete(job.key);
    else {
      const { resolve, ...row } = job;
      store.put(row);
    }
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}
