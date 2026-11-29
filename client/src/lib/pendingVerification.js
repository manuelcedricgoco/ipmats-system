/** Keep an ID image only on this device while an applicant confirms their email. */
const DB = 'dpwh360-verification';
const STORE = 'pending-documents';

function open() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function transact(mode, action) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result?.result ?? null);
    tx.onerror = () => reject(tx.error);
  }));
}

export const savePendingVerification = (id, file) => transact('readwrite', (store) => store.put(file, id));
export const getPendingVerification = (id) => transact('readonly', (store) => store.get(id));
export const removePendingVerification = (id) => transact('readwrite', (store) => store.delete(id));
