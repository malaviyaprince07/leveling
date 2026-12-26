import { Plus, ArrowLeft, ArrowRight, Play, Check, X, Dumbbell, Clock, Edit3, MessageCircle, Save } from "lucide-react";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getLocalDateKey, getNutritionEntries } from "@/lib/foodDatabase";
import { bodyStatsHistoryDB, supplementDB } from "@/lib/localDatabase";
import { getAgeBand } from "@/lib/growthTypes";
import { replyWithSelectedCoach } from "@/lib/offlineCoachProvider";
import { getWorkoutHistory, saveWorkoutLog, getWeeklyStats } from "@/lib/workoutUtils";
import { pushWorkoutToCloud } from "@/lib/cloudSync";
import { isPeriodRestDay } from "@/lib/cycleRecovery";
import GymTrainer from "@/components/GymTrainer";
import { workoutTemplates } from "@/lib/growthTemplates";
import { getTrainingDays, getWeekdayName, saveTrainingDays, WEEKDAYS } from "@/lib/trainingSchedule";
import { getProteinGoal } from "@/lib/calorieGoals";
import { runPythonCore } from "@/lib/pythonRuntime";
import { getNextTrainingDay, getScheduleDayLabel, getScheduledWorkout, getTemplateForScheduledWorkout, getTrainingFocusMap, saveTrainingFocus } from "@/lib/trainingProgram";
import { useNavigate, useLocation } from "react-router-dom";
const difficultyLabels = ["Easy", "Medium", "Hard"];
const defaultWorkouts = [];
const Gym = () => {
    const location = useLocation();
    const [screen, setScreen] = useState(() => new URLSearchParams(location.search).get("guide") === "1" ? "trainer" : "main");
    useEffect(() => {
        if (new URLSearchParams(location.search).get("guide") === "1")
            setScreen("trainer");
    }, [location.search]);
    const auth = useAuth();
    const navigate = useNavigate();
    const [workouts, setWorkouts] = useState(() => {
        try {
            const saved = localStorage.getItem("gym_workouts");
            if (!saved)
                return defaultWorkouts;
            const preferredMode = localStorage.getItem("workout_mode") === "gym" ? "gym" : "home";
            return runPythonCore("normalizeWorkouts", { workouts: JSON.parse(saved), preferredMode });
        }
        catch {
            return defaultWorkouts;
        }
    });
    const [activeWorkout, setActiveWorkout] = useState(null);
    const [restSecondsLeft, setRestSecondsLeft] = useState(0);
    const [restRunning, setRestRunning] = useState(false);
    useEffect(() => {
        if (!restRunning)
            return;
        if (restSecondsLeft <= 0) {
            setRestRunning(false);
            if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function")
                navigator.vibrate([120, 60, 120]);
            return;
        }
        const timer = setTimeout(() => setRestSecondsLeft(prev => Math.max(0, prev - 1)), 1000);
        return () => clearTimeout(timer);
    }, [restRunning, restSecondsLeft]);
    const startRestTimer = (seconds) => {
        setRestSecondsLeft(seconds);
        setRestRunning(true);
    };
    useEffect(() => {
        if (screen !== "active" || typeof navigator === "undefined" || !("wakeLock" in navigator))
            return;
        let active = true;
        let wakeLock = null;
        navigator.wakeLock.request("screen").then(lock => {
            if (active)
                wakeLock = lock;
            else
                void lock.release().catch(() => undefined);
        }).catch(() => undefined);
        return () => {
            active = false;
            if (wakeLock)
                void wakeLock.release().catch(() => undefined);
        };
    }, [screen]);
    const [workoutMode, setWorkoutMode] = useState(() => {
        return localStorage.getItem("workout_mode") === "home" ? "home" : "gym";
    });
    const [workoutDayType, setWorkoutDayType] = useState("full_body");
    const [trainingDays, setTrainingDays] = useState(() => getTrainingDays(auth.profile?.gymFrequency || (auth.profile?.activityLevel === "Advanced" ? 5 : auth.profile?.activityLevel === "Intermediate" ? 4 : 3)));
    const [scheduleMessage, setScheduleMessage] = useState("");
    const [trainingFocusMap, setTrainingFocusMap] = useState(() => getTrainingFocusMap());
    const [scheduleDirty, setScheduleDirty] = useState(false);
    const [scheduleEditing, setScheduleEditing] = useState(() => localStorage.getItem("training_schedule_saved_v1") !== "true");
    const [scheduleDraftDays, setScheduleDraftDays] = useState(() => getTrainingDays(auth.profile?.gymFrequency || (auth.profile?.activityLevel === "Advanced" ? 5 : auth.profile?.activityLevel === "Intermediate" ? 4 : 3)));
    const [aiEncouragement, setAiEncouragement] = useState(null);
    const [customExerciseInput, setCustomExerciseInput] = useState("");
    const [editingWorkoutId, setEditingWorkoutId] = useState(null);
    const [workoutFormError, setWorkoutFormError] = useState("");
    const supplements = useMemo(() => supplementDB.getAll(), []);
    const setDayFocus = (day, focus) => {
        const nextMap = { ...trainingFocusMap, [day]: focus };
        setTrainingFocusMap(nextMap);
        const nextDays = focus === "rest"
            ? scheduleDraftDays.filter(selected => selected !== day)
            : scheduleDraftDays.includes(day) ? scheduleDraftDays : [...scheduleDraftDays, day];
        setScheduleDraftDays([...new Set(nextDays)]);
        setScheduleDirty(true);
        setScheduleMessage("");
    };
    const saveWeeklySchedule = () => {
        if (scheduleDraftDays.length > 6) {
            setScheduleMessage("Keep at least one recovery day in your week.");
            return;
        }
        saveTrainingDays(scheduleDraftDays);
        WEEKDAYS.forEach(day => saveTrainingFocus(day.index, trainingFocusMap[day.index] || (scheduleDraftDays.includes(day.index) ? "auto" : "rest")));
        setTrainingDays(getTrainingDays());
        setScheduleDraftDays(getTrainingDays());
        setTrainingFocusMap(getTrainingFocusMap());
        setScheduleDirty(false);
        localStorage.setItem("training_schedule_saved_v1", "true");
        setScheduleEditing(false);
        setScheduleMessage("Your weekly schedule is saved and ready to use.");
    };
    const editWeeklySchedule = () => {
        setScheduleDraftDays(getTrainingDays());
        setTrainingFocusMap(getTrainingFocusMap());
        setScheduleDirty(false);
        setScheduleMessage("");
        setScheduleEditing(true);
    };
    const cancelWeeklyScheduleEdit = () => {
        setScheduleDraftDays(getTrainingDays());
        setTrainingFocusMap(getTrainingFocusMap());
        setScheduleDirty(false);
        setScheduleEditing(false);
        setScheduleMessage("");
    };
    // Compute body stats from user profile
    const profileHeight = auth.profile?.height || 0;
    const profileWeight = auth.profile?.weight || 0;
    // Workout logging state
    const [workoutStartTime, setWorkoutStartTime] = useState(0);
    const [workoutError, setWorkoutError] = useState("");
    // Create workout form
    const [newName, setNewName] = useState("");
    const [newType, setNewType] = useState("Strength");
    const [newDifficulty, setNewDifficulty] = useState(2);
    const [newExercises, setNewExercises] = useState([
        { name: "", sets: 3, reps: 10, rest: 60, completed: 0 },
    ]);
    const [exerciseNumberDrafts, setExerciseNumberDrafts] = useState({});
    // Update Stats modal
    const [showUpdateStats, setShowUpdateStats] = useState(false);
    const [newWeight, setNewWeight] = useState(String(profileWeight || ""));
    const [newHeight, setNewHeight] = useState(String(profileHeight || ""));
    const [statsInputError, setStatsInputError] = useState("");
    // Initialize body stats history with profile data
    useEffect(() => {
        if (profileWeight > 0 && profileHeight > 0) {
            const history = bodyStatsHistoryDB.getAll();
            if (history.length === 0) {
                bodyStatsHistoryDB.add({ date: getLocalDateKey(), weight: profileWeight, height: profileHeight });
            }
        }
    }, [profileWeight, profileHeight]);
    const saveUpdatedStats = () => {
        const result = runPythonCore("validateMeasurements", { weight: newWeight, height: newHeight });
        if (!result.ok) {
            setStatsInputError(result.message);
            return;
        }
        bodyStatsHistoryDB.add({ date: getLocalDateKey(), weight: result.weight, height: result.height });
        auth.updateProfile({ weight: result.weight, height: result.height });
        setStatsInputError("");
        setShowUpdateStats(false);
    };
    // Daily missions
    const [missions, setMissions] = useState(() => {
        try {
            const saved = localStorage.getItem("daily_missions");
            const data = saved ? JSON.parse(saved) : null;
            if (data && data.date === new Date().toDateString())
                return data.missions;
        }
        catch {
            // Use the default mission list when saved data is malformed.
        }
        return [
            { id: "workout", label: "Complete a workout", done: false },
            { id: "protein", label: "Reach protein goal", done: false },
            { id: "habits", label: "Complete 3 habits", done: false },
        ];
    });
    const saveMissions = useCallback((m) => {
        setMissions(m);
        localStorage.setItem("daily_missions", JSON.stringify({ date: new Date().toDateString(), missions: m }));
    }, []);
    // Save workouts
    useEffect(() => {
        localStorage.setItem("gym_workouts", JSON.stringify(workouts));
    }, [workouts]);
    const proteinTarget = getProteinGoal(auth.profile) || 0;
    const todayKey = getLocalDateKey();
    const fuelSummary = runPythonCore("nutritionSummary", {
        profile: auth.profile, date: todayKey, foods: getNutritionEntries(), supplements,
    });
    const eatenFoods = fuelSummary.eatenFoods;
    const dailyTotalProtein = fuelSummary.loggedProtein;
    const dailyProteinTarget = proteinTarget;
    // Workout helpers
    const addExercise = () => {
        setNewExercises(prev => [...prev, { name: "", sets: 3, reps: 10, rest: 60, completed: 0 }]);
        setWorkoutFormError("");
    };
    const updateExercise = (i, field, value) => {
        setNewExercises(prev => prev.map((e, idx) => idx === i ? { ...e, [field]: value } : e));
        setWorkoutFormError("");
    };
    const resolveExerciseNumber = (index, field, currentValue, minimum, maximum) => {
        const draft = exerciseNumberDrafts[index]?.[field];
        const parsed = Number.parseInt(draft || "", 10);
        return draft?.trim() && Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : currentValue;
    };
    const commitExerciseNumber = (index, field, minimum, maximum) => {
        const draft = exerciseNumberDrafts[index]?.[field];
        if (draft === undefined)
            return;
        const currentValue = newExercises[index]?.[field] ?? minimum;
        const nextValue = resolveExerciseNumber(index, field, currentValue, minimum, maximum);
        updateExercise(index, field, nextValue);
        setExerciseNumberDrafts(previous => {
            const next = { ...previous };
            if (next[index]) {
                delete next[index]?.[field];
                if (Object.keys(next[index] || {}).length === 0)
                    delete next[index];
            }
            return next;
        });
    };
    const removeExercise = (i) => {
        setNewExercises(prev => prev.filter((_, idx) => idx !== i));
        setExerciseNumberDrafts({});
    };
    const addCustomExercise = () => {
        const name = customExerciseInput.trim();
        if (!name) {
            setWorkoutFormError("Enter an exercise name before adding it.");
            return;
        }
        setNewExercises(prev => {
            const blankIndex = prev.findIndex(exercise => !exercise.name.trim());
            const nextExercise = { name, sets: 3, reps: 10, rest: 60, completed: 0 };
            return blankIndex < 0 ? [...prev, nextExercise] : prev.map((exercise, index) => index === blankIndex ? nextExercise : exercise);
        });
        setCustomExerciseInput("");
        setWorkoutFormError("");
    };
    const editWorkout = (workout) => {
        setExerciseNumberDrafts({});
        setEditingWorkoutId(workout.id);
        setNewName(workout.name);
        setNewType(workout.type);
        setNewDifficulty(workout.difficulty);
        setWorkoutMode(workout.mode);
        setWorkoutDayType(workout.dayType || "full_body");
        setNewExercises(workout.exercises.map(exercise => ({ ...exercise, completed: 0 })));
        localStorage.setItem("workout_mode", workout.mode);
        setWorkoutFormError("");
        setScreen("create");
    };
    const cancelWorkoutEdit = () => {
        setExerciseNumberDrafts({});
        setEditingWorkoutId(null);
        setWorkoutFormError("");
        setNewName("");
        setNewExercises([{ name: "", sets: 3, reps: 10, rest: 60, completed: 0 }]);
        setCustomExerciseInput("");
        setNewType("Strength");
        setNewDifficulty(2);
        setWorkoutDayType("full_body");
        setScreen("main");
    };
    const saveWorkout = () => {
        const result = runPythonCore("prepareWorkoutSave", {
            id: editingWorkoutId, name: newName, type: newType, difficulty: newDifficulty,
            mode: workoutMode, dayType: workoutDayType,
            exercises: newExercises.map((exercise, index) => ({
                ...exercise,
                sets: exerciseNumberDrafts[index]?.sets ?? exercise.sets,
                reps: exerciseNumberDrafts[index]?.reps ?? exercise.reps,
                rest: exerciseNumberDrafts[index]?.rest ?? exercise.rest,
                durationMinutes: exerciseNumberDrafts[index]?.durationMinutes ?? exercise.durationMinutes,
            })),
        });
        if (!result.ok) {
            setWorkoutFormError(result.message);
            return;
        }
        const workout = result.workout;
        setWorkouts(prev => {
            if (!editingWorkoutId)
                return [...prev, workout];
            // A built-in plan can be customized before it exists in the user's library.
            return prev.some(existing => existing.id === editingWorkoutId)
                ? prev.map(existing => existing.id === editingWorkoutId ? workout : existing)
                : [...prev, workout];
        });
        setEditingWorkoutId(null);
        setWorkoutFormError("");
        setNewName("");
        setNewExercises([{ name: "", sets: 3, reps: 10, rest: 60, completed: 0 }]);
        setExerciseNumberDrafts({});
        setCustomExerciseInput("");
        setWorkoutDayType("full_body");
        setScreen("main");
    };
    const startWorkout = (w) => {
        setActiveWorkout({ ...w, exercises: w.exercises.map(e => ({ ...e, completed: 0 })) });
        setWorkoutDayType(w.dayType || "full_body");
        setWorkoutError("");
        setWorkoutStartTime(Date.now());
        setScreen("active");
    };
    const finishWorkout = () => {
        if (!activeWorkout)
            return;
        const completedExercises = activeWorkout.exercises.reduce((a, e) => a + (e.completed >= e.sets ? 1 : 0), 0);
        if (completedExercises < 1) {
            setWorkoutError("Complete at least one exercise before saving this workout. Stop early if you feel unwell.");
            return;
        }
        const duration = Math.round((Date.now() - workoutStartTime) / 60000);
        // Save to history
        const log = {
            id: Date.now().toString(),
            workoutName: activeWorkout.name,
            date: new Date().toISOString(),
            type: activeWorkout.type,
            duration,
            xpEarned: 0,
            exercises: activeWorkout.exercises.map(e => ({
                name: e.name,
                // Cardio time is recorded in minutes, never in the strength set/reps ledger.
                sets: activeWorkout.type !== "Cardio" && e.completed >= e.sets
                    ? Array.from({ length: e.sets }, () => ({ weight: e.loadKg || 0, reps: e.reps }))
                    : [],
                targetSets: e.sets,
                targetReps: activeWorkout.type === "Cardio" ? 0 : e.reps,
                ...(activeWorkout.type === "Cardio" ? { durationMinutes: e.durationMinutes ?? e.reps } : {}),
                restTime: e.rest,
                completed: e.completed >= e.sets,
            })),
        };
        saveWorkoutLog(log);
        void pushWorkoutToCloud(auth.sessionUser?.id, log);
        setWorkouts(prev => prev.map(w => w.id === activeWorkout.id ? { ...w, completed: true } : w));
        setActiveWorkout(null);
        setWorkoutError("");
        setScreen("main");
    };
    const quitWorkout = () => {
        const hasCompletedExercises = activeWorkout?.exercises.some(exercise => exercise.completed >= exercise.sets);
        if (hasCompletedExercises && !window.confirm("Quit this session? Completed exercises will not be added to workout history."))
            return;
        setActiveWorkout(null);
        setWorkoutError("");
        setScreen("main");
    };
    const deleteWorkout = (id) => {
        setWorkouts(prev => prev.filter(w => w.id !== id));
    };
    const toggleWorkoutMode = (mode) => {
        setWorkoutMode(mode);
        localStorage.setItem("workout_mode", mode);
    };
    const visibleWorkouts = workouts.filter(workout => workout.mode === workoutMode);
    // Computed data
    const weeklyStats = getWeeklyStats();
    const workoutHistory = getWorkoutHistory();
    // Check protein mission
    useEffect(() => {
        if (dailyProteinTarget > 0 && dailyTotalProtein >= dailyProteinTarget) {
            const updated = missions.map(m => m.id === "protein" ? { ...m, done: true } : m);
            if (JSON.stringify(updated) !== JSON.stringify(missions))
                saveMissions(updated);
        }
    }, [dailyTotalProtein, dailyProteinTarget, missions, saveMissions]);
    const activeTotalExercises = activeWorkout?.exercises.length ?? 0;
    const activeWorkoutName = activeWorkout?.name ?? "";
    const activeCompletedExercises = activeWorkout?.exercises.reduce((count, exercise) => count + (exercise.completed >= exercise.sets ? 1 : 0), 0) ?? 0;
    const recentWorkoutContext = workoutHistory.slice(-4).map(log => {
        const details = log.exercises.filter(exercise => exercise.completed || exercise.sets.length > 0).slice(0, 5)
            .map(exercise => log.type === "Cardio"
            ? `${exercise.name} ${exercise.durationMinutes ?? 0} min`
            : `${exercise.name} ${exercise.sets.length || exercise.targetSets}×${exercise.targetReps}${exercise.sets.some(set => set.weight > 0) ? ` @ ${Math.max(...exercise.sets.map(set => set.weight))}kg` : " (load unrecorded)"}`).join(", ");
        return `${log.workoutName}: ${details || `${log.exercises.length} planned exercises`}, ${log.duration} min`;
    }).join("; ") || "No workout sessions logged yet.";
    const recentNutritionContext = eatenFoods.slice(-5).map(food => `${food.name} (${food.quantity}; ${food.protein} g protein, ${food.calories} kcal logged)`).join("; ") || "No food recorded today.";
    useEffect(() => {
        if (screen !== "active" || !activeWorkoutName)
            return;
        const request = {
            message: `Give me a brief, encouraging tip for ${activeCompletedExercises} of ${activeTotalExercises} exercises completed today. Keep it under 20 words. No diagnosis or supplement prescription.`,
            conversation: [],
            domain: "fitness",
            ageBand: getAgeBand(auth.profile?.age ?? 18),
            locale: "en",
            personaId: "quick-buddy",
            profileContext: auth.profile,
            workoutMode,
            recentWorkouts: recentWorkoutContext,
            nutritionSummary: recentNutritionContext,
            activityContext: `Current session: ${activeWorkoutName}; ${workoutDayType} focus; ${activeCompletedExercises} of ${activeTotalExercises} exercises marked complete.`,
            preferences: `${auth.profile?.activityLevel || "Beginner"} experience; ${workoutMode} equipment; goal: ${auth.profile?.goal || "not set"}; training days: ${WEEKDAYS.filter(day => trainingDays.includes(day.index)).map(day => day.name).join(", ") || "none selected"}`,
        };
        replyWithSelectedCoach(request).then(answer => setAiEncouragement(answer)).catch(() => setAiEncouragement(null));
    }, [screen, activeWorkout?.id, activeWorkoutName, activeCompletedExercises, activeTotalExercises, auth.profile, workoutDayType, workoutMode, trainingDays, recentWorkoutContext, recentNutritionContext]);
    // Trainer screen
    if (screen === "trainer") {
        const initialExerciseId = new URLSearchParams(location.search).get("exercise") || "";
        return (<div className="mx-auto max-w-3xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28">
        <GymTrainer workoutMode={workoutMode} initialExerciseId={initialExerciseId} onBack={() => setScreen("main")}/>
      </div>);
    }
    // Workout history
    if (screen === "weekly") {
        return (<div className="mx-auto max-w-3xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28 space-y-5">
        <div className="flex items-center justify-between">
          <button onClick={() => setScreen("main")} className="flex items-center gap-2 text-muted-foreground text-sm">
            <ArrowLeft size={16} strokeWidth={1.5}/> Back
          </button>
          <h1 className="text-lg font-semibold">Workout history</h1>
          <div className="w-12"/>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-card rounded-xl p-4 text-center"><p className="text-2xl font-bold">{weeklyStats.workoutsCompleted}</p><p className="mt-3 text-[11px] text-muted-foreground">Sessions · last 7 days</p></div>
          <div className="bg-card rounded-xl p-4 text-center"><p className="text-2xl font-bold">{weeklyStats.avgWorkoutDuration || "—"}</p><p className="mt-3 text-[11px] text-muted-foreground">Average minutes</p></div>
        </div>

        <div className="bg-card rounded-xl p-4 card-shadow space-y-2">
          <h3 className="text-sm font-semibold">Recent Workouts</h3>
          {workoutHistory.slice(-5).reverse().map(log => (<div key={log.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
              <div>
                <p className="text-xs font-medium">{log.workoutName}</p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(log.date).toLocaleDateString([], { month: "short", day: "numeric" })} · {log.duration}min
                </p>
              </div>
              <span className="text-[11px] text-muted-foreground">{log.exercises.length} exercises</span>
            </div>))}
          {workoutHistory.length === 0 && (<p className="text-xs text-muted-foreground text-center py-3">No workouts logged yet</p>)}
        </div>
      </div>);
    }
    // Active workout screen with weight logging
    if (screen === "active" && activeWorkout) {
        const totalExercises = activeWorkout.exercises.length;
        const completedExercises = activeCompletedExercises;
        const progress = totalExercises > 0 ? (completedExercises / totalExercises) * 100 : 0;
        return (<main className="mx-auto max-w-2xl space-y-5 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <button onClick={quitWorkout} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground">
            <ArrowLeft size={16}/> Exit
          </button>
          <div className="min-w-0 flex-1 px-2 text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">Training session</p>
            <h1 className="mt-3 truncate text-base font-semibold tracking-tight">{activeWorkout.name}</h1>
          </div>
          <button onClick={finishWorkout} disabled={completedExercises === 0} className="min-h-11 rounded-xl border-border bg-card px-4 text-xs font-medium text-foreground transition hover:bg-secondary hover:text-foreground">Finish</button>
        </div>

        <section aria-label="Workout progress" className="relative overflow-hidden rounded-3xl border border-foreground bg-foreground p-5 text-background">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-background/60">Session progress</p>
              <p className="mt-3 text-sm font-medium">{completedExercises} of {totalExercises} exercises complete</p>
            </div>
            <p className="text-4xl font-semibold leading-none tracking-[-0.06em]">{Math.round(progress)}<span className="ml-0.5 text-lg text-background/55">%</span></p>
          </div>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-background/20">
            <div className="h-full rounded-full bg-background transition-all duration-500" style={{ width: `${progress}%` }}/>
          </div>
          <p className="mt-3 text-[11px] text-background/55">{totalExercises - completedExercises} remaining</p>
        </section>

        <section aria-label="Rest timer" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-muted-foreground"/>
            <span className="text-xs font-medium text-muted-foreground">Rest timer</span>
            <span className="tabular-nums text-sm font-semibold text-foreground">
              {restSecondsLeft > 0 ? `${Math.floor(restSecondsLeft / 60)}:${String(restSecondsLeft % 60).padStart(2, "0")}` : "Ready"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {[60, 90, 120].map(sec => <button key={sec} type="button" onClick={() => startRestTimer(sec)} className="min-h-9 rounded-lg border border-border bg-secondary px-2.5 text-xs font-medium text-foreground transition hover:bg-primary hover:text-primary-foreground">{sec}s</button>)}
            {restRunning && <button type="button" onClick={() => { setRestRunning(false); setRestSecondsLeft(0); }} className="min-h-9 rounded-lg border border-border px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">Reset</button>}
          </div>
        </section>

        {/* AI encouragement */}
        {aiEncouragement && (<p className="px-2 text-xs leading-relaxed text-muted-foreground mb-3">{aiEncouragement}</p>)}

        <button onClick={() => navigate("/chat/quick-buddy", { state: { activeWorkout: { name: activeWorkout.name, type: activeWorkout.type, exercises: activeWorkout.exercises.map(exercise => ({ name: exercise.name, sets: exercise.sets, reps: exercise.reps, durationMinutes: exercise.durationMinutes, completed: exercise.completed })) } } })} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-xs font-medium text-foreground transition hover:bg-secondary">
          <MessageCircle size={15} strokeWidth={1.5}/> Ask your trainer about this workout
        </button>

        <p className="px-1 text-xs leading-relaxed text-muted-foreground">Finish each movement at your own pace, then tap the check. Rest whenever you need it. Your check records completion; it does not assess form.</p>
        {workoutError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">{workoutError}</p>}

        <div className="space-y-3">
          {activeWorkout.exercises.map((exercise, i) => {
                const isDone = exercise.completed >= exercise.sets;
                return (<article key={`${exercise.name}-${i}`} className={`flex items-center gap-4 rounded-2xl border p-4 transition-all duration-200 ${isDone ? "border-muted bg-muted/50" : "border-border bg-card hover:border-muted"}`}>
                <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-semibold ${isDone ? "bg-foreground text-background" : "bg-secondary text-muted-foreground"}`}>
                  {isDone ? <Check size={16} strokeWidth={1.5}/> : String(i + 1).padStart(2, "0")}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className={`text-sm font-semibold tracking-tight ${isDone ? "text-muted-foreground" : "text-foreground"}`}>{exercise.name}</h3>
                  <p className="mt-3 text-[11px] text-muted-foreground">{exercise.sets} {activeWorkout.type === "Cardio" ? "rounds" : "sets"} <span className="px-1 text-border">/</span> {activeWorkout.type === "Cardio" ? `${exercise.durationMinutes ?? exercise.reps} min` : `${exercise.reps} reps`}</p>
                  {activeWorkout.type !== "Cardio" && <label className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                    Load used · kg <span className="text-[11px] opacity-75">(optional; leave blank for bodyweight)</span>
                    <input aria-label={`Load used for ${exercise.name} in kilograms`} type="number" min="0" max="500" step="0.5" inputMode="decimal" value={exercise.loadKg ?? ""} onChange={event => {
                            const value = event.target.value === "" ? undefined : Number(event.target.value);
                            setActiveWorkout(previous => previous ? { ...previous, exercises: previous.exercises.map((item, index) => index === i ? { ...item, loadKg: value } : item) } : previous);
                        }} className="w-16 rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground"/>
                  </label>}
                </div>
                <button type="button" aria-pressed={isDone} aria-label={isDone ? `Mark ${exercise.name} as not done` : `Mark ${exercise.name} done`} onClick={() => {
                        setActiveWorkout(prev => {
                            if (!prev)
                                return prev;
                            const exercises = prev.exercises.map((e, idx) => idx === i ? { ...e, completed: e.completed >= e.sets ? 0 : e.sets } : e);
                            return { ...prev, exercises };
                        });
                    }} className={`grid h-11 min-w-11 place-items-center rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${isDone
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground"}`}>
                  <Check size={18} strokeWidth={2.5}/>
                </button>
              </article>);
            })}
        </div>
      </main>);
    }
    // Create workout screen
    if (screen === "create") {
        return (<div className="mx-auto max-w-3xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28 space-y-6">
        <div className="flex items-center justify-between">
          <button onClick={cancelWorkoutEdit} className="flex items-center gap-2 text-muted-foreground text-sm">
            <ArrowLeft size={16}/> Cancel
          </button>
          <h1 className="text-lg font-semibold">{editingWorkoutId ? "Edit" : "Create"} {workoutMode === "home" ? "Home" : "Gym"} Workout</h1>
          <button onClick={saveWorkout} className="inline-flex items-center gap-1 text-xs font-semibold text-primary"><Save size={14}/>{editingWorkoutId ? "Save changes" : "Save"}</button>
        </div>
        {workoutFormError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">{workoutFormError}</p>}

        {/* Workout day type selector */}
        <div className="bg-card rounded-lg p-4 card-shadow space-y-2">
          <p className="text-[11px] text-muted-foreground">Workout focus</p>
          <p className="text-[11px] leading-relaxed text-muted-foreground">Rest days are set in your weekly schedule. Choose the muscle group or split this workout trains.</p>
          <div role="group" aria-label="Workout focus" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {["full_body", "push", "pull", "chest", "back", "shoulders", "arms", "legs", "cardio", "other"].map(day => (<button key={day} onClick={() => setWorkoutDayType(day)} aria-pressed={workoutDayType === day} className={`rounded-md px-2 py-2 text-xs font-medium capitalize transition ${workoutDayType === day ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
                {day.replace("_", " ")}
              </button>))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-card rounded-lg p-4 card-shadow space-y-3">
            <p className="text-[11px] text-muted-foreground">Saved to your {workoutMode === "home" ? "home" : "gym"} workouts.</p>
            <input value={newName} onChange={e => { setNewName(e.target.value); setWorkoutFormError(""); }} placeholder="Workout name" className="w-full bg-transparent text-sm font-medium placeholder:text-muted-foreground outline-none"/>
            <div className="flex gap-2">
              {["Strength", "Cardio", "Hybrid"].map(t => (<button key={t} onClick={() => {
                    if (t !== newType) {
                        setExerciseNumberDrafts({});
                        setNewExercises(previous => previous.map(exercise => t === "Cardio"
                            ? { ...exercise, durationMinutes: exercise.durationMinutes ?? exercise.reps }
                            : { ...exercise, reps: exercise.reps > 0 ? exercise.reps : exercise.durationMinutes ?? 10, durationMinutes: undefined }));
                        setNewType(t);
                    }
                }} className={`flex-1 text-xs py-2 rounded-md transition-all ${newType === t ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
                  {t}
                </button>))}
            </div>
            <div className="flex gap-2">
              {[1, 2, 3].map(d => (<button key={d} onClick={() => setNewDifficulty(d)} className={`flex-1 text-xs py-2 rounded-md transition-all ${newDifficulty === d ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
                  {difficultyLabels[d - 1]}
                </button>))}
            </div>
          </div>

          {/* Custom exercise input */}
          <div className="bg-card rounded-lg p-4 card-shadow space-y-2">
            <p className="text-[11px] text-muted-foreground">Add custom exercise</p>
            <div className="flex gap-2">
              <input value={customExerciseInput} onChange={e => { setCustomExerciseInput(e.target.value); setWorkoutFormError(""); }} onKeyDown={e => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomExercise();
                }
            }} placeholder="Custom exercise name" className="flex-1 bg-secondary rounded-md px-2 py-1.5 text-sm outline-none"/>
              <button type="button" onClick={addCustomExercise} disabled={!customExerciseInput.trim()} className="flex items-center gap-1 text-xs text-primary font-medium rounded-md bg-primary text-primary-foreground px-3 py-1.5">
                <Plus size={14}/> Add
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">Press Enter or click Add. Adding a custom move fills the first empty exercise row.</p>
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Exercises</h2>
            <button onClick={addExercise} className="flex items-center gap-1 text-xs text-primary font-medium">
              <Plus size={14}/> Add
            </button>
          </div>
          {newExercises.map((ex, i) => (<div key={i} className="bg-card rounded-lg p-4 card-shadow space-y-3">
              <div className="flex items-center justify-between">
                <input value={ex.name} onChange={e => updateExercise(i, "name", e.target.value)} placeholder="Exercise name" className="flex-1 bg-transparent text-sm font-medium placeholder:text-muted-foreground outline-none"/>
                {newExercises.length > 1 && (<button onClick={() => removeExercise(i)} className="p-1 text-muted-foreground"><X size={14} strokeWidth={1.5}/></button>)}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                    { label: newType === "Cardio" ? "Rounds" : "Sets", field: "sets", val: ex.sets, min: 1, max: 20 },
                    { label: newType === "Cardio" ? "Minutes per round" : "Reps", field: (newType === "Cardio" ? "durationMinutes" : "reps"), val: newType === "Cardio" ? ex.durationMinutes ?? ex.reps : ex.reps, min: 1, max: 100 },
                    { label: "Rest (s)", field: "rest", val: ex.rest, min: 15, max: 600 },
                ].map(({ label, field, val, min, max }) => (<div key={field}>
                    <label className="text-[11px] text-muted-foreground">{label}</label>
                    <input type="number" min={min} max={max} value={exerciseNumberDrafts[i]?.[field] ?? val} onChange={e => setExerciseNumberDrafts(previous => ({ ...previous, [i]: { ...previous[i], [field]: e.target.value } }))} onBlur={() => commitExerciseNumber(i, field, min, max)} onKeyDown={e => {
                        if (e.key === "Enter")
                            e.currentTarget.blur();
                    }} className="w-full bg-secondary rounded-md px-2 py-1.5 text-sm text-center outline-none"/>
                  </div>))}
              </div>
            </div>))}
        </div>
      </div>);
    }
    const todayWeekday = new Date().getDay();
    const todaySchedule = getScheduledWorkout(trainingDays, todayWeekday, workoutMode);
    const isTodayRestDay = todaySchedule === null;
    const nextTrainingDay = getNextTrainingDay(trainingDays, todayWeekday);
    const nextScheduledWorkout = nextTrainingDay === undefined ? null : getScheduledWorkout(trainingDays, nextTrainingDay, workoutMode);
    const scheduledTemplate = getTemplateForScheduledWorkout(todaySchedule, workoutTemplates, workoutMode);
    const customizedTodayPlan = todaySchedule ? workouts.find(workout => workout.id === `template-${todaySchedule.templateId}` && workout.mode === workoutMode) : undefined;
    const trainingLevel = auth.profile?.activityLevel || "Beginner";
    const firstPlan = scheduledTemplate ? {
        ...scheduledTemplate,
        name: customizedTodayPlan?.name || scheduledTemplate.name,
        type: customizedTodayPlan?.type || scheduledTemplate.type || (/conditioning/i.test(scheduledTemplate.focus) ? "Hybrid" : "Strength"),
        level: trainingLevel,
        exercises: customizedTodayPlan ? customizedTodayPlan.exercises.map(({ completed: _completed, ...exercise }) => exercise) : scheduledTemplate.exercises.map(exercise => ({
            ...exercise,
            sets: trainingLevel === "Advanced" ? 4 : trainingLevel === "Intermediate" ? 3 : 2,
        })),
    } : undefined;
    const beginnerPlans = workoutTemplates.filter(plan => plan.mode === workoutMode && plan.level === "Beginner");
    const repeatLastWorkout = () => {
        const last = workoutHistory[workoutHistory.length - 1];
        if (!last || !Array.isArray(last.exercises) || last.exercises.length === 0)
            return;
        const type = last.type || "Strength";
        startWorkout({
            id: `repeat-${last.id || Date.now()}`,
            name: last.workoutName || "Last workout",
            type,
            difficulty: 1,
            mode: workoutMode,
            exercises: last.exercises.map(ex => {
                const lastWeight = Array.isArray(ex.sets) && ex.sets.length > 0 ? Number(ex.sets[0]?.weight) || undefined : undefined;
                return {
                    name: ex.name,
                    sets: Math.max(1, Number(ex.targetSets) || (Array.isArray(ex.sets) && ex.sets.length) || 3),
                    reps: type === "Cardio" ? (Number(ex.durationMinutes) || 10) : (Number(ex.targetReps) || (Array.isArray(ex.sets) && Number(ex.sets[0]?.reps)) || 10),
                    ...(type === "Cardio" ? { durationMinutes: Number(ex.durationMinutes) || 10 } : {}),
                    rest: Number(ex.restTime) || 60,
                    loadKg: lastWeight,
                    completed: 0,
                };
            }),
        });
    };
    const startTemplate = (plan) => startWorkout({
        id: `template-${plan.id}`, name: plan.name, type: plan.type || (/conditioning/i.test(plan.focus) ? "Hybrid" : "Strength"),
        difficulty: plan.level === "Advanced" ? 3 : plan.level === "Intermediate" ? 2 : 1, mode: plan.mode,
        exercises: plan.exercises.map(exercise => ({ ...exercise, reps: exercise.durationMinutes != null ? 0 : exercise.reps, completed: 0 })), completed: false,
    });
    const customizeTemplate = (plan) => editWorkout({
        id: `template-${plan.id}`, name: plan.name, type: plan.type || (/conditioning/i.test(plan.focus) ? "Hybrid" : "Strength"), difficulty: plan.level === "Advanced" ? 3 : plan.level === "Intermediate" ? 2 : 1, mode: plan.mode,
        exercises: plan.exercises.map(exercise => ({ ...exercise, reps: exercise.durationMinutes != null ? 0 : exercise.reps, completed: 0 })), completed: false,
    });
    return (<main className="mx-auto max-w-3xl space-y-5 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Train</p>
          <h1 className="mt-3 text-2xl font-bold">Your gym session</h1>
          <p className="mt-3 text-sm text-muted-foreground">Pick a plan, follow one exercise at a time, and finish when you’re done.</p>
        </div>
        <button onClick={() => setScreen("weekly")} aria-label="Workout history" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground"><Clock size={18} strokeWidth={1.5}/></button>
      </header>

      {isPeriodRestDay(getLocalDateKey(), auth.profile).isPeriodDay && (<section className="rounded-2xl border border-primary/25 bg-primary/5 p-4 text-xs leading-relaxed">
          <p className="font-semibold text-foreground">Period &amp; recovery day active</p>
          <p className="mt-1 text-muted-foreground">Rest, stay hydrated, or choose a light restorative yoga flow instead of heavy lifting.</p>
          {workoutTemplates.find(t => t.id === "home-restorative-period-yoga") && (<button type="button" onClick={() => startTemplate(workoutTemplates.find(t => t.id === "home-restorative-period-yoga"))} className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">
              Start Restorative Period Yoga (Light)
            </button>)}
        </section>)}

      <div role="group" aria-label="Training location" className="flex w-fit rounded-xl bg-secondary p-1">
        {["gym", "home"].map(mode => <button key={mode} type="button" aria-pressed={workoutMode === mode} onClick={() => toggleWorkoutMode(mode)} className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${workoutMode === mode ? "bg-card text-foreground shadow" : "text-muted-foreground"}`}>{mode === "gym" ? "At the gym" : "At home"}</button>)}
      </div>

      <section aria-label="Weekly training schedule" className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-semibold">Your weekly training schedule</h2>
          <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{scheduleDraftDays.length} / 7 days</span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{scheduleEditing ? "Set a focus for each weekday, then save your plan. Auto uses a balanced split. Keep at least one recovery day." : "Your saved week is ready. Use Edit to change a workout day or its focus."}</p>
        {scheduleEditing ? <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
          {WEEKDAYS.map(day => {
                const currentFocus = trainingFocusMap[day.index] || (scheduleDraftDays.includes(day.index) ? "auto" : "rest");
                const isTrainingDay = scheduleDraftDays.includes(day.index);
                return <div key={day.index} className={`min-w-0 rounded-lg border p-2 transition-colors ${isTrainingDay ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"}`}>
              <div className="mb-1 flex items-center justify-between gap-1"><span className="text-[11px] font-bold uppercase">{day.short}</span><span className="text-[11px] font-medium opacity-70">{isTrainingDay ? "Train" : "Rest"}</span></div>
              {scheduleEditing ? <select aria-label={`${day.name} workout focus`} value={currentFocus} onChange={event => setDayFocus(day.index, event.target.value)} className={`h-8 w-full min-w-0 rounded-md border px-1 text-[11px] font-medium ${isTrainingDay ? "border-background/20 bg-background/10 text-background" : "border-border bg-secondary text-foreground"}`}>
                <option value="rest">Rest & recovery</option><option value="auto">Auto suggested split</option><option value="mobility">Mobility & recovery</option><option value="conditioning">Conditioning</option><option value="legs">Leg day</option><option value="shoulders">Shoulders & arms</option><option value="push">Push · chest, shoulders, triceps</option><option value="pull">Pull · back, biceps</option><option value="upper">Upper body</option><option value="full">Full body</option>
              </select> : <span className="block truncate text-[11px] leading-8">{currentFocus === "rest" ? "Recovery" : currentFocus === "auto" ? getScheduleDayLabel(trainingDays, day.index, workoutMode).replace(`${day.name} · `, "") : { mobility: "Mobility", conditioning: "Conditioning", legs: "Leg day", shoulders: "Shoulders", push: "Push", pull: "Pull", upper: "Upper body", full: "Full body" }[currentFocus] || "Recovery"}</span>}
            </div>;
            })}
        </div> : <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">{WEEKDAYS.map(day => {
                const focus = trainingFocusMap[day.index] || (trainingDays.includes(day.index) ? "auto" : "rest");
                const isTrainingDay = trainingDays.includes(day.index);
                const specialty = focus === "rest" ? "Recovery" : focus === "auto" ? getScheduleDayLabel(trainingDays, day.index, workoutMode).replace(`${day.name} · `, "") : { mobility: "Mobility", conditioning: "Conditioning", legs: "Leg day", shoulders: "Shoulders & arms", push: "Push day", pull: "Pull day", upper: "Upper body", full: "Full body" }[focus] || "Recovery";
                return <div key={day.index} className={`grid min-h-12 grid-cols-2 overflow-hidden rounded-lg border text-[11px] ${isTrainingDay ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground"}`}><div className="flex items-center justify-between px-2"><span className="font-bold uppercase">{day.short}</span><span className="text-[11px] opacity-65">{isTrainingDay ? "Train" : "Rest"}</span></div><div className="flex items-center border-l border-current/15 px-2 font-medium"><span className="truncate">{specialty}</span></div></div>;
            })}</div>}
        <div className="flex items-center justify-end gap-2">{scheduleEditing ? <><button type="button" onClick={saveWeeklySchedule} disabled={!scheduleDirty} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45">{scheduleDirty ? "Save schedule" : "Make a change to save"}</button>{localStorage.getItem("training_schedule_saved_v1") === "true" && <button type="button" onClick={cancelWeeklyScheduleEdit} className="min-h-10 rounded-xl border border-border px-4 text-sm font-medium">Cancel</button>}</> : <button type="button" onClick={editWeeklySchedule} className="min-h-10 rounded-xl border border-border px-4 text-sm font-medium">Edit schedule</button>}</div>
        {scheduleMessage && <p role="status" className="text-[11px] text-muted-foreground">{scheduleMessage}</p>}
        {scheduleDraftDays.length === 0 && <p className="rounded-lg bg-secondary/60 p-2.5 text-[11px] text-muted-foreground">All days are set to rest. Choose a day when ready to train again.</p>}
      </section>



      {workoutHistory.length > 0 && <button type="button" onClick={repeatLastWorkout} className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left transition hover:border-primary/40">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground"><Play size={16} strokeWidth={1.75}/></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Repeat last workout</span><span className="mt-1 block truncate text-xs text-muted-foreground">{workoutHistory[workoutHistory.length - 1]?.workoutName || "Previous session"} · pre-filled with your last weights</span></span>
        <ArrowRight size={16} strokeWidth={1.5} className="shrink-0 text-muted-foreground"/>
      </button>}

      <button onClick={() => navigate("/chat/quick-buddy")} className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left transition hover:border-border/40">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground"><MessageCircle size={18} strokeWidth={1.5}/></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Ask your personal trainer</span><span className="mt-3 block text-xs text-muted-foreground">Chat about today’s plan, exercise setup, recovery, or food. Your saved training and profile context are included.</span></span>
        <ArrowRight size={16} strokeWidth={1.5} className="shrink-0 text-muted-foreground"/>
      </button>

      {isTodayRestDay ? <section role="status" className="space-y-3 rounded-3xl border border-border bg-card p-5">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">Schedule · recovery</p>
        <h2 className="text-xl font-medium tracking-tight">Today is a rest day</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">You don’t need seven different workouts. Rest supports your next session. An easy walk or gentle mobility is optional; don’t make up a missed workout today.</p>
        <p className="rounded-xl bg-secondary/50 p-3 text-xs font-medium">{nextTrainingDay === undefined ? "All days are currently set to rest." : `Next: ${getWeekdayName(nextTrainingDay)} · ${nextScheduledWorkout?.focus || "scheduled session"}`}</p>
      </section> : <section className="overflow-hidden rounded-3xl border border-foreground bg-foreground p-5 text-background shadow-xl shadow-foreground/10">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-background/55">Today · {todaySchedule?.focus || "scheduled training"}</p>
        <h2 className="mt-3 text-xl font-semibold tracking-tight">{firstPlan?.name || "Full-body basics"}</h2>
        <p className="mt-3 text-xs leading-relaxed text-background/65">{firstPlan?.level} plan · session {todaySchedule ? todaySchedule.sessionNumber + 1 : 1} of {trainingDays.length} scheduled. Choose a comfortable load and move with control.</p>
        {firstPlan && <div className="mt-5 space-y-2">{firstPlan.exercises.map((exercise, index) => <div key={`${exercise.name}-${index}`} className="flex items-center gap-4 rounded-xl border border-background/10 bg-background/5 px-3 py-2.5"><span className="grid h-7 w-7 place-items-center rounded-lg bg-background text-[11px] font-semibold text-foreground">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1 text-xs font-medium">{exercise.name}</span><span className="text-[11px] text-background/55">{exercise.sets} × {firstPlan.type === "Cardio" ? `${exercise.durationMinutes ?? exercise.reps} min` : `${exercise.reps} reps`}</span></div>)}</div>}
        <div className="mt-5 grid grid-cols-[1fr_auto] gap-2"><button onClick={() => firstPlan && startTemplate(firstPlan)} disabled={!firstPlan} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-background px-4 text-sm font-semibold text-foreground transition hover:opacity-90 disabled:opacity-50"><Play size={15} strokeWidth={1.5}/> Start workout</button><button type="button" onClick={() => firstPlan && customizeTemplate(firstPlan)} disabled={!firstPlan} aria-label={`Customize ${firstPlan?.name || "workout plan"}`} className="grid min-h-12 min-w-12 place-items-center rounded-xl border border-background/20 bg-background/10 text-background"><Edit3 size={16}/></button></div>
      </section>}

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">A few things to know</h2>
        <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
          <li>• Rest about 1–2 minutes between sets, or until you feel ready.</li>
          <li>• You don’t need to lift to failure. Stop if you feel sharp pain or dizzy.</li>
          <li>• Ask gym staff to show you how to adjust unfamiliar equipment.</li>
        </ul>
      </section>

      {beginnerPlans.length > 1 && <section className="space-y-2">
        <h2 className="text-sm font-semibold">Other starter sessions</h2>
        {beginnerPlans.filter(plan => plan.id !== firstPlan?.id).slice(0, 6).map(plan => <div key={plan.id} className="flex items-center gap-2 rounded-xl border border-border bg-card p-3"><button onClick={() => startTemplate(plan)} className="flex min-w-0 flex-1 items-center gap-4 text-left"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary"><Dumbbell size={18} strokeWidth={1.5}/></span><span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{plan.name}</span><span className="mt-3 block text-[11px] text-muted-foreground">{plan.focus} · {plan.exercises.length} exercises</span></span><ArrowRight size={15} className="text-muted-foreground"/></button><button type="button" onClick={() => customizeTemplate(plan)} aria-label={`Customize ${plan.name}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground"><Edit3 size={14}/></button></div>)}
      </section>}

      {(!auth.profile || auth.profile.age >= 18) && <details className="rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">Already comfortable? View all plans</summary>
        <div className="mt-3 space-y-2">{workoutTemplates.filter(plan => plan.mode === workoutMode && plan.level !== "Beginner").map(plan => <button key={plan.id} onClick={() => startTemplate(plan)} className="flex w-full items-center gap-4 rounded-xl bg-secondary/50 p-3 text-left"><span className="flex-1"><span className="block text-xs font-medium">{plan.name}</span><span className="mt-3 block text-[11px] text-muted-foreground">{plan.focus} · {plan.level}</span></span><Play size={14} className="text-primary"/></button>)}</div>
      </details>}

      {visibleWorkouts.length > 0 && <details className="rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">My saved workouts ({visibleWorkouts.length})</summary>
        <div className="mt-3 space-y-2">{visibleWorkouts.map(workout => <div key={workout.id} className="flex items-center gap-2 rounded-xl bg-secondary/50 p-3"><span className="min-w-0 flex-1"><span className="block text-xs font-medium">{workout.name}</span><span className="mt-3 block text-[11px] text-muted-foreground">{workout.exercises.length} exercises · {workout.type}</span></span><button onClick={() => editWorkout(workout)} aria-label={`Edit ${workout.name}`} className="grid h-9 w-9 place-items-center rounded-lg bg-background text-foreground"><Edit3 size={14}/></button><button onClick={() => startWorkout(workout)} aria-label={`Start ${workout.name}`} className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Play size={14}/></button><button onClick={() => deleteWorkout(workout.id)} aria-label={`Delete ${workout.name}`} className="grid h-9 w-9 place-items-center rounded-lg bg-secondary text-muted-foreground"><X size={14} strokeWidth={1.5}/></button></div>)}</div>
      </details>}

      <button onClick={() => setScreen("trainer")} className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left"><span className="grid h-10 w-10 place-items-center rounded-xl bg-secondary text-foreground"><Dumbbell size={18} strokeWidth={1.5}/></span><span className="flex-1"><span className="block text-sm font-semibold">Exercise guide</span><span className="mt-3 block text-xs text-muted-foreground">See how movements work and which muscles they train.</span></span><ArrowRight size={16} strokeWidth={1.5} className="text-muted-foreground"/></button>

      <button onClick={() => { setEditingWorkoutId(null); setExerciseNumberDrafts({}); setWorkoutFormError(""); setCustomExerciseInput(""); setNewName(""); setNewType("Strength"); setNewDifficulty(2); setWorkoutDayType("full_body"); setNewExercises([{ name: "", sets: 3, reps: 10, rest: 60, completed: 0 }]); setScreen("create"); }} className="w-full rounded-xl border border-dashed border-border px-4 py-3 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground">+ Build my own workout</button>

      {auth.profile && auth.profile.age < 18 && <p className="text-[11px] leading-relaxed text-muted-foreground">If you’re under 18, ask a trusted adult or qualified gym coach to supervise unfamiliar exercises.</p>}
      <p className="text-[11px] leading-relaxed text-muted-foreground">For healthy adults, ACSM’s 2026 guidance emphasizes consistency and simple plans over complicated routines. <a href="https://acsm.org/resistance-training-guidelines-update-2026/" target="_blank" rel="noreferrer" className="underline underline-offset-2">Read the guidance</a>.</p>

      {showUpdateStats && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="presentation">
        <section role="dialog" aria-modal="true" aria-labelledby="measurement-dialog-title" className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div><h2 id="measurement-dialog-title" className="text-base font-medium">Log body measurements</h2><p className="mt-3 text-xs text-muted-foreground">Use the same units each time. Entries replace earlier measurements from today.</p></div>
            <button type="button" aria-label="Close measurement form" onClick={() => setShowUpdateStats(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground"><X size={16}/></button>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="text-xs text-muted-foreground">Height · cm<input autoFocus value={newHeight} onChange={event => { setNewHeight(event.target.value); setStatsInputError(""); }} type="number" min="120" max="230" step="0.1" inputMode="decimal" className="mt-3.5 w-full rounded-xl border border-border bg-background px-3 py-3 text-sm text-foreground"/></label>
            <label className="text-xs text-muted-foreground">Weight · kg<input value={newWeight} onChange={event => { setNewWeight(event.target.value); setStatsInputError(""); }} type="number" min="30" max="350" step="0.1" inputMode="decimal" className="mt-3.5 w-full rounded-xl border border-border bg-background px-3 py-3 text-sm text-foreground"/></label>
          </div>
          {statsInputError && <p role="alert" className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">{statsInputError}</p>}
          <p className="text-[11px] leading-relaxed text-muted-foreground">A new dated entry lets your coach compare measurements over time. It will not infer missing data, diagnose health conditions, or use BMI as a workout target.</p>
          <div className="flex gap-2"><button type="button" onClick={() => setShowUpdateStats(false)} className="min-h-11 flex-1 rounded-xl border border-border text-sm font-medium">Cancel</button><button type="button" onClick={saveUpdatedStats} className="min-h-11 flex-1 rounded-xl bg-foreground text-sm font-semibold text-background">Save measurements</button></div>
        </section>
      </div>}
    </main>);
};
export default Gym;
