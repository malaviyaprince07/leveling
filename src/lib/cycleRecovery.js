import { getLocalDateKey } from "@/lib/foodDatabase";

const STORAGE_KEY = "leveling_cycle_private_v1";

const DEFAULT_SETTINGS = {
    enabled: false,
    manualDates: [],
    lastStartDate: "",
    cycleLength: 28,
    periodDuration: 5,
};

export function getCycleSettings() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw)
            return { ...DEFAULT_SETTINGS };
        const parsed = JSON.parse(raw);
        return {
            enabled: Boolean(parsed?.enabled),
            manualDates: Array.isArray(parsed?.manualDates) ? parsed.manualDates.filter(Boolean) : [],
            lastStartDate: typeof parsed?.lastStartDate === "string" ? parsed.lastStartDate : "",
            cycleLength: Math.min(45, Math.max(20, Number(parsed?.cycleLength) || 28)),
            periodDuration: Math.min(10, Math.max(2, Number(parsed?.periodDuration) || 5)),
        };
    }
    catch {
        return { ...DEFAULT_SETTINGS };
    }
}

export function saveCycleSettings(updates) {
    const next = { ...getCycleSettings(), ...updates };
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    catch { /* Keep app functional if storage is restricted. */ }
    return next;
}

export function togglePeriodDate(dateKey = getLocalDateKey()) {
    const current = getCycleSettings();
    const exists = current.manualDates.includes(dateKey);
    const manualDates = exists
        ? current.manualDates.filter(d => d !== dateKey)
        : [...current.manualDates, dateKey].slice(-60);
    return saveCycleSettings({ enabled: true, manualDates });
}

function isDateInPredictedWindow(dateKey, lastStartDate, cycleLength, periodDuration) {
    if (!lastStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(lastStartDate) || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey))
        return false;
    const start = new Date(`${lastStartDate}T00:00:00`);
    const target = new Date(`${dateKey}T00:00:00`);
    const diffDays = Math.floor((target.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays < 0)
        return false;
    const dayInCycle = diffDays % cycleLength;
    return dayInCycle < periodDuration;
}

/** Strictly on-device check: marks today as a gentle rest/recovery day if enabled by the user. */
export function isPeriodRestDay(dateKey = getLocalDateKey(), profile = null) {
    const settings = getCycleSettings();
    if (!settings.enabled)
        return { isPeriodDay: false, enabled: false, source: null };
    if (profile?.gender && String(profile.gender).toLowerCase() !== "female")
        return { isPeriodDay: false, enabled: settings.enabled, source: null };
    if (settings.manualDates.includes(dateKey))
        return { isPeriodDay: true, enabled: true, source: "manual" };
    if (isDateInPredictedWindow(dateKey, settings.lastStartDate, settings.cycleLength, settings.periodDuration))
        return { isPeriodDay: true, enabled: true, source: "predicted" };
    return { isPeriodDay: false, enabled: true, source: null };
}
