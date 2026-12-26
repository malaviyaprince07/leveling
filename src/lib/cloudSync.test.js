import { describe, expect, it } from "vitest";
import {
    pullUserCloudData,
    pushBodyStatToCloud,
    pushFoodLogToCloud,
    pushWorkoutToCloud,
} from "@/lib/cloudSync";

describe("cloudSync offline fallback", () => {
    it("safely no-ops when userId is missing and blocks unauthenticated writes", async () => {
        expect(await pushWorkoutToCloud(null, { workoutName: "Push" })).toEqual({ synced: false });
        expect((await pushFoodLogToCloud("user-1", { name: "Dal" })).synced).toBe(false);
        expect((await pushBodyStatToCloud("user-1", { date: "2026-12-25", weight: 70, height: 175 })).synced).toBe(false);
        expect(await pullUserCloudData(null)).toEqual({ pulled: false, workouts: 0, bodyStats: 0 });
    }, 15000);
});
