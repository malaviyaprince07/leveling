import { runPythonCore, runPythonDatabase } from "@/lib/pythonRuntime";
import { deletePhotoBlob, getPhotoBlob, migrateLocalStoragePhotos, savePhotoBlob } from "@/lib/photoStore";

/** Python/SQLite owns repository rules; this file keeps the existing UI API stable. */
export const DB_VERSION = "2.0";
const call = (entity, action, data = {}) => runPythonDatabase(entity, action, data);

const collection = (entity) => ({
    getAll: () => call(entity, "getAll"),
    save: items => call(entity, "save", { items }),
    add: item => call(entity, "add", { item }),
    update: (id, updates) => call(entity, "update", { id, updates }),
    remove: id => call(entity, "remove", { id }),
    getByDate: date => call(entity, "getByDate", { date }),
});

export const habitDB = {
    ...collection("habits"),
    toggleCompletion: (id, date) => call("habits", "toggleCompletion", { id, date }),
};
export const workoutDB = collection("workouts");
export const workoutLogDB = {
    ...collection("workoutLogs"),
    getByDate: date => call("workoutLogs", "getByDate", { date }),
};
export const nutritionDB = {
    ...collection("nutrition"),
    getByDate: date => call("nutrition", "getByDate", { date }),
};
export const nutritionLogDB = {
    getAll: () => call("nutritionLog", "getAll"),
    add: entry => call("nutritionLog", "add", { entry }),
    update: (id, updates) => call("nutritionLog", "update", { id, updates }),
    remove: id => call("nutritionLog", "remove", { id }),
};
export const supplementDB = {
    ...collection("supplements"),
    getByDate: date => call("supplements", "getByDate", { date }),
    toggle: id => call("supplements", "toggle", { id }),
};
export function getSupplementTotals(date) {
    return runPythonCore("supplementTotals", { entries: supplementDB.getAll(), day: date });
}
export const transformDB = {
    ...collection("transformPhotos"),
    /** Store image payload in IndexedDB and persist only lightweight metadata in localStorage/SQLite. */
    async addWithPhoto({ id, data, ...metadata }) {
        const photoId = String(id || `photo-${Date.now()}`);
        await savePhotoBlob(photoId, data);
        return call("transformPhotos", "add", { item: { ...metadata, id: photoId, photoId, storedIn: "indexeddb" } });
    },
    getPhoto: photoId => getPhotoBlob(photoId),
    async removeWithPhoto(id) {
        await deletePhotoBlob(id);
        return call("transformPhotos", "remove", { id });
    },
    async migrateLegacyPhotos() {
        const existing = call("transformPhotos", "getAll");
        const { items, movedCount } = await migrateLocalStoragePhotos(existing);
        if (movedCount > 0)
            call("transformPhotos", "save", { items });
        return { movedCount };
    },
};
export const settingsDB = {
    get: () => call("settings", "get"),
    save: value => call("settings", "save", { value }),
    update: updates => call("settings", "update", { updates }),
};
export const notificationLogDB = {
    getAll: () => call("notificationLog", "getAll"),
    save: items => call("notificationLog", "save", { items }),
    add: item => call("notificationLog", "add", { item }),
    markRead: id => call("notificationLog", "markRead", { id }),
    getUnreadCount: () => call("notificationLog", "unreadCount"),
};
export const dailyStatsDB = {
    getAll: () => call("dailyStats", "getAll"),
    save: items => call("dailyStats", "save", { items }),
    getToday: () => call("dailyStats", "getToday", { today: localDate(new Date()) }),
    updateToday: updates => call("dailyStats", "updateToday", { today: localDate(new Date()), updates }),
};

export const chatDB = {
    getMessages: personaId => call("chats", "getMessages", { personaId }),
    saveMessages: (personaId, messages) => call("chats", "saveMessages", { personaId, messages }),
    clear: personaId => call("chats", "clear", { personaId }),
    getLastMessage: personaId => call("chats", "getLastMessage", { personaId }),
    getAllStore: () => call("chats", "getAllStore"),
    markOpened: personaId => call("chats", "markOpened", { personaId, timestamp: Date.now() }),
    getLastOpened: personaId => call("chats", "getLastOpened", { personaId }),
};

function localDate(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export const getQuestPeriod = (cadence, date = new Date()) => runPythonCore("questPeriod", { cadence, today: localDate(date) });
export const growthDB = {
    getState: () => call("growth", "getState"),
    saveGoals: goals => call("growth", "saveGoals", { goals }),
    addGoal: goal => call("growth", "addGoal", { goal }),
    completeGoal: id => call("growth", "completeGoal", { id, completedAt: new Date().toISOString() }),
    completeQuest: (template, date = new Date()) => call("growth", "completeQuest", { template, today: localDate(date), completedAt: date.toISOString() }),
    isQuestComplete: (template, date = new Date()) => call("growth", "isQuestComplete", { template, today: localDate(date) }),
};
export const wearableDB = {
    getAll: () => call("wearable", "getAll"),
    getForDate: date => call("wearable", "getForDate", { date }),
    save: stats => call("wearable", "save", { stats }),
};
export const wearableConnectionDB = {
    get: () => call("wearableConnection", "get"),
    save: value => call("wearableConnection", "save", { value }),
    clear: () => call("wearableConnection", "clear"),
};
export const bodyStatsHistoryDB = {
    getAll: () => call("bodyStats", "getAll"),
    save: items => call("bodyStats", "save", { items }),
    add: entry => call("bodyStats", "add", { entry }),
    getLatest: () => call("bodyStats", "getLatest"),
    getFirst: () => call("bodyStats", "getFirst"),
};

export const createLocalBackup = () => call("", "backup");
export const restoreLocalBackup = backup => call("", "restore", { backup });
export const getDBInfo = () => call("", "info");
