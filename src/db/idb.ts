// Tiny IndexedDB wrapper that persists the exported sql.js SQLite binary
// (`delta.sqlite`) locally in the browser with no backend server.

const IDB_NAME = 'project-delta-sqlite'
const IDB_VERSION = 1
const STORE_NAME = 'files'
const DB_KEY = 'delta.sqlite'

let cachedDbPromise: Promise<IDBDatabase | null> | null = null

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (cachedDbPromise) return cachedDbPromise

  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return cachedDbPromise
}

export async function loadDbBytes(): Promise<Uint8Array | null> {
  const idb = await openIdb()
  if (!idb) return null
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(DB_KEY)
      req.onsuccess = () => {
        const result = req.result
        if (result instanceof Uint8Array) resolve(result)
        else if (result instanceof ArrayBuffer) resolve(new Uint8Array(result))
        else resolve(null)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function saveDbBytes(bytes: Uint8Array): Promise<void> {
  const idb = await openIdb()
  if (!idb) return
  await new Promise<void>((resolve, reject) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(bytes, DB_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write SQLite binary to IndexedDB'))
    } catch (err) {
      reject(err)
    }
  })
}

export async function clearDbBytes(): Promise<void> {
  const idb = await openIdb()
  if (!idb) return
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(DB_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}
