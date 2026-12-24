import { openDB } from 'idb';

const DB_NAME = 'ultron_chat_db';
const STORE_NAME = 'chats';
const KEY = 'history';

async function getDB() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    }
  });
}

export async function loadChats() {
  try {
    const db = await getDB();
    const data = await db.get(STORE_NAME, KEY);
    if (Array.isArray(data)) return data;
  } catch {
    // Fallback to localStorage if IndexedDB is unavailable
  }

  try {
    const raw = localStorage.getItem('ultron_chats_backup');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveChats(chats) {
  try {
    const db = await getDB();
    await db.put(STORE_NAME, chats, KEY);
  } catch {
    // Fallback to localStorage
  }

  try {
    localStorage.setItem('ultron_chats_backup', JSON.stringify(chats));
  } catch {
    // Ignore storage quota errors
  }
}