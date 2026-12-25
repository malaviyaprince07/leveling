import { describe, expect, it } from "vitest";
import {
    pullUserCloudData,
    pushBodyStatToCloud,
    pushFoodLogToCloud,
    pushWorkoutToCloud,
} from "@/lib/cloudSync";

describe("cloudSync offline fallback", () => {
    it("safely no-ops when Supabase is unconfigured or userId is missing", async () => {
        expect(await pushWorkoutToCloud(null, { workoutName: "Push" })).toEqual({ synced: false });
        expect(await pushFoodLogToCloud("user-1", { name: "Dal" })).toEqual({ synced: false });
        expect(await pushBodyStatToCloud("user-1", { date: "2026-12-25", weight: 70, height: 175 })).toEqual({ synced: false });
        expect(await pullUserCloudData(null)).toEqual({ pulled: false, workouts: 0, bodyStats: 0 });
    });
});
