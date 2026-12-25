/** Local subscription state & Razorpay Checkout test-mode integration.
 *
 * IMPORTANT:
 * - Razorpay is a proprietary payment gateway (not open source) with a free Test Mode.
 * - Never place a Razorpay key_secret in frontend code. Production payments MUST
 *   create orders and verify HMAC-SHA256 signatures on a backend server.
 * - When VITE_RAZORPAY_KEY_ID is unset, checkout runs as a clearly labeled local prototype.
 */

const SUBSCRIPTION_KEY = "leveling_subscription_v1";

export const PLANS = {
    pro_daily: {
        id: "pro_daily",
        name: "Real-Life Coach · Daily",
        priceLabel: "₹1",
        cadence: "/ day",
        amountPaise: 100,
        durationDays: 1,
        description: "Try the full Pro coach experience for 1 day at a time.",
    },
    pro_yearly: {
        id: "pro_yearly",
        name: "Real-Life Coach · Yearly",
        priceLabel: "₹365",
        cadence: "/ year",
        amountPaise: 36500,
        durationDays: 365,
        badge: "Best value",
        description: "Full year of Pro coaching & neural AI access (₹1/day).",
    },
};

export function getSubscription() {
    try {
        const raw = localStorage.getItem(SUBSCRIPTION_KEY);
        if (!raw)
            return { tier: "free", active: false, planId: null, expiresAt: null, paymentId: null, mode: "local" };
        const parsed = JSON.parse(raw);
        const expiresMs = parsed.expiresAt ? new Date(parsed.expiresAt).getTime() : null;
        const active = parsed.tier === "pro" && (expiresMs === null || (Number.isFinite(expiresMs) && expiresMs > Date.now()));
        if (!active) {
            localStorage.removeItem(SUBSCRIPTION_KEY);
            return { tier: "free", active: false, planId: null, expiresAt: null, paymentId: null, mode: "local" };
        }
        return { ...parsed, active: true };
    }
    catch {
        return { tier: "free", active: false, planId: null, expiresAt: null, paymentId: null, mode: "local" };
    }
}

export function getDaysRemaining(sub = getSubscription()) {
    if (!sub?.active || !sub.expiresAt)
        return 0;
    const msLeft = new Date(sub.expiresAt).getTime() - Date.now();
    return msLeft > 0 ? Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000))) : 0;
}

export function isProActive() {
    return getSubscription().active === true;
}

export function activateProSubscription(planId, paymentId = `proto_${Date.now()}`, mode = "prototype") {
    if (!Object.prototype.hasOwnProperty.call(PLANS, planId))
        throw new Error(`Unknown subscription plan: ${planId}`);
    const plan = PLANS[planId];
    const expiresAt = new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000).toISOString();
    const record = {
        tier: "pro",
        active: true,
        planId: plan.id,
        planName: plan.name,
        amountPaise: plan.amountPaise,
        paymentId,
        mode,
        activatedAt: new Date().toISOString(),
        expiresAt,
    };
    localStorage.setItem(SUBSCRIPTION_KEY, JSON.stringify(record));
    return record;
}

export function cancelSubscription() {
    localStorage.removeItem(SUBSCRIPTION_KEY);
    return getSubscription();
}

function loadRazorpayScript() {
    if (typeof window === "undefined")
        return Promise.resolve(false);
    if (window.Razorpay)
        return Promise.resolve(true);
    return new Promise(resolve => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.async = true;
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

export function getRazorpayKeyId() {
    return String(import.meta.env?.VITE_RAZORPAY_KEY_ID || "").trim();
}

/**
 * Starts Razorpay Test Mode Checkout when VITE_RAZORPAY_KEY_ID is configured;
 * otherwise resolves with { fallbackToPrototype: true } so local preview works offline.
 */
export async function startRazorpayCheckout({ planId, userName = "Gym Member", userEmail = "" }) {
    const key = getRazorpayKeyId();
    const plan = PLANS[planId] || PLANS.pro_yearly;
    if (!key)
        return { fallbackToPrototype: true, plan };

    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay)
        throw new Error("Could not load Razorpay Checkout. Check your internet connection or use prototype mode.");

    return new Promise((resolve, reject) => {
        const rzp = new window.Razorpay({
            key,
            amount: plan.amountPaise,
            currency: "INR",
            name: "Leveling",
            description: plan.name,
            prefill: { name: userName, email: userEmail },
            theme: { color: "#111827" },
            handler: response => {
                const sub = activateProSubscription(plan.id, response?.razorpay_payment_id || `rzp_${Date.now()}`, "razorpay-test");
                resolve({ fallbackToPrototype: false, subscription: sub });
            },
            modal: {
                ondismiss: () => reject(new Error("Payment cancelled.")),
            },
        });
        rzp.open();
    });
}
