import { bodyStatsHistoryDB } from "@/lib/localDatabase";
import { getWorkoutHistory, saveWorkoutLog } from "@/lib/workoutUtils";
import { supabase } from "@/lib/supabase";

/**
 * Offline-first Supabase sync helpers.
 * - Local SQLite/localStorage is always written first so offline mode never breaks.
 * - Cloud pushes are best-effort and silently ignored when offline or unconfigured.
 */

export async function pushWorkoutToCloud(userId, log) {
    if (!supabase || !userId || !log)
        return { synced: false };
    try {
        const { error } = await supabase.from("workouts").insert({
            user_id: userId,
            workout_name: String(log.workoutName || "Workout"),
            workout_type: String(log.type || "Strength"),
            duration_minutes: Number.isFinite(Number(log.duration)) ? Math.round(Number(log.duration)) : null,
            exercises: Array.isArray(log.exercises) ? log.exercises : [],
            logged_at: log.date || new Date().toISOString(),
        });
        return { synced: !error, error: error?.message };
    }
    catch (err) {
        return { synced: false, error: err instanceof Error ? err.message : "Network error" };
    }
}

export async function pushFoodLogToCloud(userId, entry) {
    if (!supabase || !userId || !entry)
        return { synced: false };
    try {
        const { error } = await supabase.from("food_logs").insert({
            user_id: userId,
            log_date: String(entry.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
            name: String(entry.name || "Food entry"),
            meal: entry.meal || null,
            calories: Number(entry.calories) || 0,
            protein_g: Number(entry.protein ?? entry.proteinGrams) || 0,
            carbs_g: Number(entry.carbs) || 0,
            fat_g: Number(entry.fat) || 0,
        });
        return { synced: !error, error: error?.message };
    }
    catch (err) {
        return { synced: false, error: err instanceof Error ? err.message : "Network error" };
    }
}

export async function pushBodyStatToCloud(userId, stat) {
    if (!supabase || !userId || !stat)
        return { synced: false };
    const weight = Number(stat.weight);
    const height = Number(stat.height);
    if (!(weight >= 30 && weight <= 350 && height >= 120 && height <= 230))
        return { synced: false };
    try {
        const { error } = await supabase.from("body_stats").upsert(
            {
                user_id: userId,
                recorded_date: String(stat.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
                weight_kg: weight,
                height_cm: height,
            },
            { onConflict: "user_id,recorded_date" },
        );
        return { synced: !error, error: error?.message };
    }
    catch (err) {
        return { synced: false, error: err instanceof Error ? err.message : "Network error" };
    }
}

/** Pull workouts & body stats from Supabase into local storage (non-destructive merge). */
export async function pullUserCloudData(userId) {
    if (!supabase || !userId)
        return { pulled: false, workouts: 0, bodyStats: 0 };
    let pulledWorkouts = 0;
    let pulledStats = 0;
    try {
        const [workoutsRes, statsRes] = await Promise.all([
            supabase.from("workouts").select("*").eq("user_id", userId).order("logged_at", { ascending: true }).limit(200),
            supabase.from("body_stats").select("*").eq("user_id", userId).order("recorded_date", { ascending: true }).limit(365),
        ]);

        if (Array.isArray(workoutsRes.data) && workoutsRes.data.length > 0) {
            const localDates = new Set(getWorkoutHistory().map(item => String(item.date || "")));
            for (const row of workoutsRes.data) {
                if (!localDates.has(String(row.logged_at || ""))) {
                    saveWorkoutLog({
                        id: row.id,
                        workoutName: row.workout_name,
                        type: row.workout_type || "Strength",
                        duration: row.duration_minutes || 0,
                        exercises: Array.isArray(row.exercises) ? row.exercises : [],
                        date: row.logged_at,
                        xpEarned: 0,
                    });
                    pulledWorkouts += 1;
                }
            }
        }

        if (Array.isArray(statsRes.data) && statsRes.data.length > 0) {
            const localByDate = new Set(bodyStatsHistoryDB.getAll().map(item => String(item.date || "")));
            for (const row of statsRes.data) {
                if (!localByDate.has(String(row.recorded_date || ""))) {
                    bodyStatsHistoryDB.add({
                        date: row.recorded_date,
                        weight: Number(row.weight_kg),
                        height: Number(row.height_cm),
                    });
                    pulledStats += 1;
                }
            }
        }
        return { pulled: true, workouts: pulledWorkouts, bodyStats: pulledStats };
    }
    catch {
        return { pulled: false, workouts: pulledWorkouts, bodyStats: pulledStats };
    }
}
