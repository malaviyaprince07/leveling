/**
 * Lightweight privacy-safe error tracking.
 * - Captures uncaught runtime errors and unhandled promise rejections locally (ring buffer, max 25).
 * - Never sends user workouts, food logs, body stats, or chat prompts anywhere.
 * - Optional: set VITE_ERROR_WEBHOOK_URL to forward anonymized crash metadata to your own endpoint.
 */

const ERROR_LOG_KEY = "leveling_error_log_v1";
const MAX_ERRORS = 25;

function sanitizeMessage(value) {
    return String(value || "Unknown error").slice(0, 300);
}

export function recordClientError(source, error) {
    try {
        const entry = {
            ts: new Date().toISOString(),
            source: String(source || "runtime"),
            message: sanitizeMessage(error?.message || error),
        };
        const raw = localStorage.getItem(ERROR_LOG_KEY);
        const list = raw ? JSON.parse(raw) : [];
        const next = [entry, ...(Array.isArray(list) ? list : [])].slice(0, MAX_ERRORS);
        localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(next));

        const webhook = String(import.meta.env?.VITE_ERROR_WEBHOOK_URL || "").trim();
        if (webhook && typeof fetch === "function") {
            void fetch(webhook, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(entry),
            }).catch(() => undefined);
        }
    }
    catch { /* Error tracking must never crash the app. */ }
}

export function getRecentClientErrors() {
    try {
        const raw = localStorage.getItem(ERROR_LOG_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    }
    catch {
        return [];
    }
}

export function clearClientErrors() {
    try {
        localStorage.removeItem(ERROR_LOG_KEY);
    }
    catch { /* Ignore storage failures. */ }
}

let installed = false;
export function installErrorTracking() {
    if (installed || typeof window === "undefined")
        return;
    installed = true;
    window.addEventListener("error", event => {
        recordClientError("window.error", event.error || event.message);
    });
    window.addEventListener("unhandledrejection", event => {
        recordClientError("unhandledrejection", event.reason);
    });
}
