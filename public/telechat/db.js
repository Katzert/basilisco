/**
 * TeleChat IndexedDB Persistence (`telechat_db`)
 * Stores per-room message histories and media attachments outside localStorage
 * to prevent QuotaExceededError, migrating any legacy localStorage room entries.
 */

const DB_NAME = 'telechat_db';
const DB_VERSION = 1;
const STORE_ROOMS = 'rooms';
const LEGACY_HISTORY_PREFIX = 'telechat_v1_history_';

let dbPromise = null;
const memoryFallback = new Map();

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_ROOMS)) {
          db.createObjectStore(STORE_ROOMS, { keyPath: 'roomCode' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (_err) {
      resolve(null);
    }
  });

  return dbPromise;
}

function migrateLegacyLocalStorage(roomCode) {
  try {
    const key = LEGACY_HISTORY_PREFIX + roomCode;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    localStorage.removeItem(key);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_err) {
    return null;
  }
}

export async function loadRoomHistory(roomCode) {
  const legacy = migrateLegacyLocalStorage(roomCode);
  const db = await openDatabase();

  if (!db) {
    if (legacy) {
      memoryFallback.set(roomCode, legacy);
      return legacy;
    }
    return memoryFallback.get(roomCode) || [];
  }

  const stored = await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_ROOMS, 'readonly');
      const store = tx.objectStore(STORE_ROOMS);
      const req = store.get(roomCode);
      req.onsuccess = () => resolve(req.result ? req.result.messages : null);
      req.onerror = () => resolve(null);
    } catch (_err) {
      resolve(null);
    }
  });

  if (Array.isArray(stored)) {
    if (legacy && legacy.length > 0) {
      const ids = new Set(stored.map((m) => m.id));
      const merged = [...stored];
      legacy.forEach((m) => {
        if (m && m.id && !ids.has(m.id)) merged.push(m);
      });
      merged.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      await saveRoomHistory(roomCode, merged);
      return merged;
    }
    return stored;
  }

  if (legacy) {
    await saveRoomHistory(roomCode, legacy);
    return legacy;
  }

  return [];
}

export async function saveRoomHistory(roomCode, messages) {
  const safeList = Array.isArray(messages) ? messages : [];
  memoryFallback.set(roomCode, safeList);

  const db = await openDatabase();
  if (!db) return;

  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_ROOMS, 'readwrite');
      const store = tx.objectStore(STORE_ROOMS);
      store.put({
        roomCode,
        messages: safeList,
        updatedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (_err) {
      resolve();
    }
  });
}

export async function clearRoomHistory(roomCode) {
  memoryFallback.delete(roomCode);
  try {
    localStorage.removeItem(LEGACY_HISTORY_PREFIX + roomCode);
  } catch (_err) {}

  const db = await openDatabase();
  if (!db) return;

  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_ROOMS, 'readwrite');
      tx.objectStore(STORE_ROOMS).delete(roomCode);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (_err) {
      resolve();
    }
  });
}
