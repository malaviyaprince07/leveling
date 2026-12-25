/** IndexedDB store for progress photos and binary media so large images never hit localStorage quotas (~5-10 MB). */

const DB_NAME = "levelup_media_v1";
const DB_VERSION = 1;
const STORE_NAME = "photos";

const memoryFallback = new Map();
let dbPromise = null;

function hasIndexedDB() {
    return typeof globalThis !== "undefined" && typeof globalThis.indexedDB !== "undefined" && globalThis.indexedDB !== null;
}

function openMediaDB() {
    if (!hasIndexedDB())
        return Promise.resolve(null);
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(STORE_NAME))
                    db.createObjectStore(STORE_NAME);
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => {
                dbPromise = null;
                reject(request.error || new Error("Could not open IndexedDB media store."));
            };
        }).catch(() => null);
    }
    return dbPromise;
}

export async function savePhotoBlob(id, data) {
    const key = String(id);
    if (!key)
        throw new Error("A photo id is required.");
    const db = await openMediaDB();
    if (!db) {
        memoryFallback.set(key, data);
        return key;
    }
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(data, key);
        tx.oncomplete = () => resolve(key);
        tx.onerror = () => reject(tx.error || new Error("Failed to save photo to IndexedDB."));
    });
}

export async function getPhotoBlob(id) {
    const key = String(id);
    const db = await openMediaDB();
    if (!db)
        return memoryFallback.get(key) ?? null;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const request = tx.objectStore(STORE_NAME).get(key);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error || new Error("Failed to read photo from IndexedDB."));
    });
}

export async function deletePhotoBlob(id) {
    const key = String(id);
    const db = await openMediaDB();
    if (!db) {
        memoryFallback.delete(key);
        return true;
    }
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error("Failed to delete photo from IndexedDB."));
    });
}

export async function listPhotoIds() {
    const db = await openMediaDB();
    if (!db)
        return [...memoryFallback.keys()];
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const request = tx.objectStore(STORE_NAME).getAllKeys();
        request.onsuccess = () => resolve((request.result || []).map(String));
        request.onerror = () => reject(request.error || new Error("Failed to list IndexedDB photo keys."));
    });
}

export async function clearPhotoBlobs() {
    const db = await openMediaDB();
    if (!db) {
        memoryFallback.clear();
        return true;
    }
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error || new Error("Failed to clear IndexedDB photo store."));
    });
}

/** Extract inline base64/dataURL payloads from legacy localStorage records into IndexedDB. */
export async function migrateLocalStoragePhotos(items = []) {
    const migrated = [];
    let movedCount = 0;
    for (const item of Array.isArray(items) ? items : []) {
        if (!item || typeof item !== "object")
            continue;
        const inlineData = item.photo || item.image || item.dataUrl;
        if (typeof inlineData === "string" && inlineData.startsWith("data:")) {
            const photoId = String(item.photoId || item.id || `photo-${Date.now()}-${movedCount}`);
            await savePhotoBlob(photoId, inlineData);
            const { photo: _p, image: _i, dataUrl: _d, ...metadata } = item;
            migrated.push({ ...metadata, id: item.id || photoId, photoId, storedIn: "indexeddb" });
            movedCount += 1;
        } else {
            migrated.push(item);
        }
    }
    return { items: migrated, movedCount };
}
