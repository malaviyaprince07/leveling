import { runPythonCore } from "@/lib/pythonRuntime";

function localCoachPayload(request = {}) {
    const profile = request.profileContext || null;
    const chatHistory = (request.conversation || []).slice(-20).map(turn => ({
        role: turn.role,
        content: String(turn.content || "").slice(0, 2000),
    }));
    const summaries = [
        request.activityContext,
        request.recentWorkouts,
        request.nutritionSummary,
        request.bodyStats,
        request.preferences,
        request.growthContext,
    ].filter(Boolean).join("\n").slice(0, 4000);
    return {
        message: String(request.message || "").slice(0, 2000),
        user_profile: profile,
        persona_id: request.personaId || "coach",
        chat_history: chatHistory,
        activity_context: summaries,
        habits: request.habits || [],
        supplements: request.supplements || [],
        workouts: request.workouts || [],
        foods: request.foods || [],
        body_stats: request.bodyStatsHistory || [],
        wearable: request.wearable || null,
        xp_state: {
            ...(request.xpState || {}),
            waterMl: request.waterMl ?? 0,
            todaySchedule: request.todaySchedule || null,
            isPeriodDay: Boolean(request.isPeriodDay),
        },
    };
}

/** The built-in coach runs the same Python policy and response logic on every offline platform. */
export function replyWithLocalPythonCore(request) {
    const result = runPythonCore("offlineCoachReply", localCoachPayload(request));
    const response = typeof result === "string" ? result : result?.response;
    if (!response || typeof response !== "string") throw new Error("The local Python coach returned no reply.");
    return response;
}

/** Optional loopback FastAPI path for development; no hosted service is required. */
export async function replyWithPythonCore(request) {
    const response = await fetch("/api/v1/coach/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(localCoachPayload(request)),
    });
    if (!response.ok) throw new Error(`Python coach API returned HTTP ${response.status}.`);
    const payload = await response.json();
    if (typeof payload.response !== "string" || !payload.response.trim()) throw new Error("The Python coach API returned no reply.");
    return payload.response;
}
