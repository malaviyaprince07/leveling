import { createContext, useContext, useEffect, useState } from "react";
import { runPythonDatabase } from "@/lib/pythonRuntime";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { pullUserCloudData } from "@/lib/cloudSync";

const AuthContext = createContext(null);

function mapRemoteProfileToLocal(row, email = "") {
    if (!row)
        return null;
    return {
        id: row.id,
        email,
        name: row.name || "",
        age: row.age ?? undefined,
        gender: row.gender ?? undefined,
        goal: row.goal ?? undefined,
        goalMode: row.goal_mode ?? undefined,
        activityLevel: row.activity_level || "Beginner",
        dietType: row.diet_type || "nonveg",
        trainingMode: row.training_mode || "gym",
        gymFrequency: row.gym_frequency ?? 3,
        height: row.height_cm ? Number(row.height_cm) : undefined,
        weight: row.weight_kg ? Number(row.weight_kg) : undefined,
    };
}

function mapLocalProfileToRemote(userId, profile) {
    return {
        id: userId,
        name: profile.name || "",
        age: profile.age ?? null,
        gender: profile.gender ?? null,
        goal: profile.goal ?? null,
        goal_mode: profile.goalMode ?? null,
        activity_level: profile.activityLevel || "Beginner",
        diet_type: profile.dietType || "nonveg",
        training_mode: profile.trainingMode || "gym",
        gym_frequency: profile.gymFrequency ?? 3,
        height_cm: profile.height ?? null,
        weight_kg: profile.weight ?? null,
        updated_at: new Date().toISOString(),
    };
}

/**
 * AuthContext supports real Supabase PostgreSQL + Auth when VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY are configured; otherwise it falls back cleanly to local
 * Python/SQLite offline auth so the app keeps working with zero setup.
 */
export const AuthProvider = ({ children }) => {
    const authMode = isSupabaseConfigured() ? "supabase" : "local";
    const [state, setState] = useState(() => runPythonDatabase("auth", "getState"));
    const [sessionUser, setSessionUser] = useState(null);

    useEffect(() => {
        if (!supabase)
            return;
        let mounted = true;
        const syncRemoteSession = async (session) => {
            if (!mounted)
                return;
            const user = session?.user || null;
            setSessionUser(user);
            if (!user)
                return;
            try {
                const { data } = await supabase
                    .from("profiles")
                    .select("*")
                    .eq("id", user.id)
                    .maybeSingle();
                if (data && data.name && mounted) {
                    const mapped = mapRemoteProfileToLocal(data, user.email || "");
                    const result = runPythonDatabase("auth", "completeOnboarding", { profile: mapped });
                    setState(result.state);
                }
                if (mounted) {
                    void pullUserCloudData(user.id);
                }
            }
            catch { /* Offline cache remains available when network is unavailable. */ }
        };

        supabase.auth.getSession().then(({ data }) => syncRemoteSession(data?.session)).catch(() => undefined);
        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
            void syncRemoteSession(session);
        });
        return () => {
            mounted = false;
            listener?.subscription?.unsubscribe();
        };
    }, []);

    const login = async (email, password) => {
        if (supabase) {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error)
                return { ok: false, error: error.message };
            setSessionUser(data.user);
            let hasProfile = false;
            try {
                const { data: row } = await supabase
                    .from("profiles")
                    .select("*")
                    .eq("id", data.user.id)
                    .maybeSingle();
                if (row && row.name) {
                    const mapped = mapRemoteProfileToLocal(row, data.user.email || email);
                    const saved = runPythonDatabase("auth", "completeOnboarding", { profile: mapped });
                    setState(saved.state);
                    hasProfile = true;
                }
            }
            catch { /* Ignore transient profile sync errors after valid login. */ }
            return { ok: true, needsOnboarding: !hasProfile };
        }

        const result = runPythonDatabase("auth", "login", { email, password });
        if (result.ok)
            setState(result.state);
        return { ok: result.ok, error: result.ok ? "" : "Invalid email or password.", needsOnboarding: !result.state?.hasCompletedOnboarding };
    };

    const signup = async (email, password) => {
        if (supabase) {
            const { data, error } = await supabase.auth.signUp({ email, password });
            if (error)
                return { ok: false, error: error.message };
            if (!data.session) {
                return { ok: true, emailConfirmationRequired: true, needsOnboarding: true };
            }
            setSessionUser(data.user);
            return { ok: true, needsOnboarding: true };
        }

        const result = runPythonDatabase("auth", "signup", { email, password });
        if (result.ok)
            setState(result.state);
        return { ok: result.ok, error: result.ok ? "" : "Could not create account.", needsOnboarding: true };
    };

    const logout = async () => {
        if (supabase) {
            await supabase.auth.signOut().catch(() => undefined);
            setSessionUser(null);
        }
        setState(runPythonDatabase("auth", "logout"));
    };

    const completeOnboarding = profile => {
        const enriched = sessionUser ? { ...profile, id: sessionUser.id, email: sessionUser.email || profile.email } : profile;
        const result = runPythonDatabase("auth", "completeOnboarding", { profile: enriched });
        setState(result.state);
        if (supabase && sessionUser) {
            void supabase.from("profiles").upsert(mapLocalProfileToRemote(sessionUser.id, enriched));
        }
    };

    const updateProfile = updates => {
        const profile = runPythonDatabase("auth", "updateProfile", { updates });
        if (profile) {
            setState(previous => ({ ...previous, profile }));
            if (supabase && sessionUser) {
                void supabase.from("profiles").upsert(mapLocalProfileToRemote(sessionUser.id, profile));
            }
        }
    };

    return (<AuthContext.Provider value={{ ...state, authMode, sessionUser, login, signup, logout, completeOnboarding, updateProfile }}>
      {children}
    </AuthContext.Provider>);
};

export const useAuth = () => {
    const ctx = useContext(AuthContext);
    if (!ctx)
        throw new Error("useAuth must be used within AuthProvider");
    return ctx;
};
