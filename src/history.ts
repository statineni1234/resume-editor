import { uid } from './store';
import { activeJob, jobLabel, type ResumeDoc } from './types';

export interface Snapshot {
  id: string;
  time: number;
  name: string;
  job: string;
  doc: ResumeDoc;
  archive?: Blob;
  filename?: string;
  automatic: boolean;
}

function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('resume-versions', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('versions', { keyPath: 'id' }).createIndex('time', 'time');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('versions', mode);
      const req = action(tx.objectStore('versions'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export const listVersions = () => transaction<Snapshot[]>('readonly', store => store.index('time').getAll()).then(rows => rows.reverse());
export const deleteVersion = (id: string) => transaction('readwrite', store => store.delete(id));

export async function remember(doc: ResumeDoc, name: string, automatic = false, archive?: Blob, filename?: string) {
  const snapshot: Snapshot = {
    id: uid('version'), time: Date.now(), job: jobLabel(activeJob(doc)), name, doc, automatic, archive, filename,
  };
  await transaction('readwrite', store => {
    const add = store.add(snapshot);
    if (automatic) {
      let count = 0;
      const rows = store.index('time').openCursor(null, 'prev');
      rows.onsuccess = () => {
        const cursor = rows.result;
        if (!cursor) return;
        if (cursor.value.automatic && ++count > 30) cursor.delete();
        cursor.continue();
      };
    }
    return add;
  });
}
