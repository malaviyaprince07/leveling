import { beforeEach, describe, expect, it } from "vitest";
import {
    PLANS,
    activateProSubscription,
    cancelSubscription,
    getDaysRemaining,
    getSubscription,
    isProActive,
} from "@/lib/subscription";

describe("subscription lifecycle", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it("defaults to free inactive plan", () => {
        const sub = getSubscription();
        expect(sub.tier).toBe("free");
        expect(sub.active).toBe(false);
        expect(isProActive()).toBe(false);
    });

    it("activates daily (₹1) and yearly (₹365) plans cleanly", () => {
        const daily = activateProSubscription("pro_daily", "proto_daily_1", "prototype");
        expect(daily.active).toBe(true);
        expect(daily.amountPaise).toBe(PLANS.pro_daily.amountPaise);
        expect(isProActive()).toBe(true);
        expect(getDaysRemaining(daily)).toBe(1);

        const yearly = activateProSubscription("pro_yearly", "rzp_yearly_1", "razorpay-test");
        expect(yearly.active).toBe(true);
        expect(yearly.amountPaise).toBe(36500);
        expect(getDaysRemaining(yearly)).toBeGreaterThanOrEqual(364);
    });

    it("rejects unknown plan ids", () => {
        expect(() => activateProSubscription("pro_lifetime")).toThrow(/Unknown subscription plan/i);
    });

    it("clears expired subscriptions automatically", () => {
        localStorage.setItem("leveling_subscription_v1", JSON.stringify({
            tier: "pro",
            planId: "pro_daily",
            expiresAt: new Date(Date.now() - 60_000).toISOString(),
        }));
        const sub = getSubscription();
        expect(sub.active).toBe(false);
        expect(sub.tier).toBe("free");
        expect(localStorage.getItem("leveling_subscription_v1")).toBeNull();
    });

    it("cancels back to free tier", () => {
        activateProSubscription("pro_yearly");
        const after = cancelSubscription();
        expect(after.active).toBe(false);
        expect(after.tier).toBe("free");
    });
});
