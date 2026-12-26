import { useState } from "react";
import { Apple, ArrowRight, CalendarDays, Droplets, Dumbbell, MessageCircle, Plus, Trophy } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { getLocalDateKey, getNutritionEntries } from "@/lib/foodDatabase";
import { getWorkoutHistory } from "@/lib/workoutUtils";
import { getTrainingDays, getTrainingMode } from "@/lib/trainingSchedule";
import { getScheduledWorkout } from "@/lib/trainingProgram";
import LevelUpAnimation from "@/components/LevelUpAnimation";
import XPNotification from "@/components/XPNotification";
import ActivityStatsCard from "@/components/ActivityStatsCard";
import HomeBodyMeasurements from "@/components/HomeBodyMeasurements";
import HomeProgressHistory from "@/components/HomeProgressHistory";
import { dailyStatsDB, supplementDB } from "@/lib/localDatabase";
import { pushFoodLogToCloud } from "@/lib/cloudSync";
import { isPeriodRestDay, togglePeriodDate } from "@/lib/cycleRecovery";
import { runPythonCore } from "@/lib/pythonRuntime";

const Dashboard = () => {
    const { profile, sessionUser } = useAuth();
    const navigate = useNavigate();
    const [, setRefreshTick] = useState(0);
    const today = getLocalDateKey();
    const workoutHistory = getWorkoutHistory();
    const summary = runPythonCore("dashboardSummary", {
        profile, date: today, now: new Date().toISOString(), foods: getNutritionEntries(),
        supplements: supplementDB.getAll(), workouts: workoutHistory,
    });
    const { mealTimesLogged, foodMacros, supplementTotals, proteinLogged, proteinTarget,
        carbTarget, proteinProgressPercent, carbProgressPercent, workoutsThisWeek, lastWorkout } = summary;
    const isAdult = !profile || (profile.age ?? 18) >= 18;
    const trainingDays = getTrainingDays(profile?.gymFrequency || (profile?.activityLevel === "Advanced" ? 5 : profile?.activityLevel === "Intermediate" ? 4 : 3));
    const targetDays = trainingDays.length;
    const todaySchedule = getScheduledWorkout(trainingDays, new Date().getDay(), getTrainingMode());
    const periodState = isPeriodRestDay(today, profile);
    const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let weeklyVolumeKg = 0;
    let bestLift = null;
    for (const log of workoutHistory) {
        const logTime = new Date(log.date).getTime();
        const isThisWeek = Number.isFinite(logTime) && logTime >= weekCutoff;
        for (const ex of log.exercises || []) {
            for (const set of ex.sets || []) {
                const weight = Number(set.weight) || 0;
                const reps = Number(set.reps) || 0;
                if (weight > 0 && reps > 0) {
                    if (isThisWeek)
                        weeklyVolumeKg += weight * reps;
                    if (!bestLift || weight > bestLift.weight)
                        bestLift = { name: ex.name, weight, isThisWeek };
                }
            }
        }
    }
    const todayStats = dailyStatsDB.getToday();
    const waterMl = Number(todayStats?.waterMl) || 0;
    const quickAddWater = () => {
        dailyStatsDB.updateToday({ waterMl: waterMl + 250 });
        setRefreshTick(tick => tick + 1);
    };
    const quickAddProtein = () => {
        const entry = {
            id: `quick-protein-${Date.now()}`,
            name: "Quick protein",
            category: "protein",
            proteinGrams: 20,
            date: today,
            taken: true,
        };
        supplementDB.add(entry);
        void pushFoodLogToCloud(sessionUser?.id, entry);
        setRefreshTick(tick => tick + 1);
    };
    const lastWorkoutLabel = lastWorkout
        ? new Date(lastWorkout.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
        : "Your first session is next";
    return (<main className="mx-auto max-w-5xl space-y-6 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6">
      <LevelUpAnimation />
      <XPNotification />

      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your gym companion</p>
        </div>
        <button onClick={() => navigate("/profile")} className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent">Profile</button>
      </header>

      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="absolute inset-y-0 left-0 w-1 bg-foreground" aria-hidden="true"/>
        <div className="relative pl-2">
          <p className="text-xs font-medium text-muted-foreground">{periodState.isPeriodDay ? "Period & recovery day (private)" : todaySchedule?.isTrainingDay ? "Today's scheduled plan" : "Recovery day"}</p>
          <h2 className="mt-3 max-w-xl text-xl font-semibold tracking-tight sm:text-2xl">
            {periodState.isPeriodDay
                ? "Rest & gentle restorative yoga today"
                : todaySchedule?.isTrainingDay
                    ? (todaySchedule.focus ? `${todaySchedule.focus} workout` : "Start with a beginner full-body workout")
                    : "Rest & light movement today"}
          </h2>
          <p className="mt-3 max-w-md text-sm text-muted-foreground">
            {periodState.isPeriodDay
                ? "Today is marked as a rest day for your cycle. Hydrate, rest comfortably, or try light Restorative Yoga."
                : todaySchedule?.isTrainingDay
                    ? "Connected to your weekly split and coaching plan. Choose a comfortable weight and log each set."
                    : "Your split marks today for recovery. Take a walk, hydrate, or open Train if you want an optional session."}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button onClick={() => navigate("/gym")} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              <Dumbbell size={16}/> {periodState.isPeriodDay ? "Open Restorative Yoga" : todaySchedule?.isTrainingDay ? "See today's workout" : "Open Train"} <ArrowRight size={14}/>
            </button>
            {String(profile?.gender || "").toLowerCase() === "female" && (<button type="button" onClick={() => { togglePeriodDate(today); setRefreshTick(t => t + 1); }} className="inline-flex min-h-10 items-center rounded-lg border border-border bg-secondary/50 px-3 text-xs font-medium text-foreground hover:bg-secondary">
                {periodState.isPeriodDay ? "Period rest day: On" : "Mark period rest day"}
              </button>)}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Weekly consistency and PR summary">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-muted-foreground"><CalendarDays size={16}/><span className="text-xs">Weekly consistency</span></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums">{workoutsThisWeek}<span className="text-sm font-normal text-muted-foreground"> / {targetDays}</span></p>
          <p className="mt-1 text-xs text-muted-foreground">{workoutsThisWeek >= targetDays ? "Weekly goal hit" : "Rest days are part of training"}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-muted-foreground"><Dumbbell size={16}/><span className="text-xs">Volume · 7 days</span></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums">{Math.round(weeklyVolumeKg).toLocaleString()}<span className="ml-1 text-xs font-normal text-muted-foreground">kg</span></p>
          <p className="mt-1 text-xs text-muted-foreground">{weeklyVolumeKg > 0 ? "Weighted sets logged" : "Log loads to track volume"}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-muted-foreground"><Trophy size={16}/><span className="text-xs">Best lift · PR</span></div>
          <p className="mt-3 text-lg font-semibold tabular-nums">{bestLift ? `${bestLift.weight} kg` : "—"}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground">{bestLift ? `${bestLift.isThisWeek ? "New PR · " : ""}${bestLift.name}` : "No weighted lifts yet"}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-muted-foreground"><Dumbbell size={16}/><span className="text-xs">Last workout</span></div>
          <p className="mt-3 text-sm font-medium">{lastWorkoutLabel}</p>
          {lastWorkout && <p className="mt-2 truncate text-xs text-muted-foreground">{lastWorkout.workoutName}</p>}
        </div>
      </section>

      <section aria-label="Quick log" className="grid grid-cols-2 gap-3">
        <button type="button" onClick={quickAddWater} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-left transition hover:border-primary/40">
          <span className="flex items-center gap-2"><Droplets size={16} className="text-muted-foreground"/><span><span className="block text-xs font-semibold">+250 ml water</span><span className="block text-[11px] tabular-nums text-muted-foreground">{waterMl} ml today</span></span></span>
          <Plus size={15} className="shrink-0 text-muted-foreground"/>
        </button>
        {isAdult ? <button type="button" onClick={quickAddProtein} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-left transition hover:border-primary/40">
          <span className="flex items-center gap-2"><Apple size={16} className="text-muted-foreground"/><span><span className="block text-xs font-semibold">+20 g protein</span><span className="block text-[11px] tabular-nums text-muted-foreground">{Math.round(proteinLogged)} g today</span></span></span>
          <Plus size={15} className="shrink-0 text-muted-foreground"/>
        </button> : <button type="button" onClick={() => navigate("/nutrition")} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-left transition hover:border-primary/40">
          <span className="flex items-center gap-2"><Apple size={16} className="text-muted-foreground"/><span><span className="block text-xs font-semibold">Open Fuel</span><span className="block text-[11px] text-muted-foreground">Log meals</span></span></span>
          <ArrowRight size={15} className="shrink-0 text-muted-foreground"/>
        </button>}
      </section>

      <ActivityStatsCard profile={profile}/>

      <HomeProgressHistory isAdult={isAdult} refreshKey={`${proteinLogged}-${workoutsThisWeek}`}/>

      <HomeBodyMeasurements />

      <section aria-label="Today's nutrition and supplements" className="space-y-5 rounded-2xl border border-border bg-card p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Fuel today</p>
            <h2 className="mt-2 text-base font-semibold">Protein, carbs & creatine</h2>
          </div>
          <button onClick={() => navigate("/nutrition")} className="min-h-10 rounded-lg px-4 text-sm font-medium text-primary hover:bg-secondary">Open fuel</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-secondary/50 p-3">
            <div className="flex justify-between text-xs">
              <span>Protein</span>
              <span className="font-medium tabular-nums">{Math.round(proteinLogged)}{proteinTarget ? ` / ${proteinTarget}` : ""} g{!proteinTarget ? " logged" : ""}</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-background">
              <div className="h-full rounded-full bg-foreground" style={{ width: `${proteinProgressPercent}%` }}/>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{proteinTarget ? "Food + protein label grams" : "Logged only · no personal target"}</p>
          </div>
          <div className="rounded-xl bg-secondary/50 p-3">
            <div className="flex justify-between text-xs">
              <span>Carbs</span>
              <span className="font-medium tabular-nums">{Math.round(foodMacros.carbs)}{carbTarget ? ` / ${carbTarget}` : ""} g{!carbTarget ? " logged" : ""}</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-background">
              <div className="h-full rounded-full bg-foreground/70" style={{ width: `${carbProgressPercent}%` }}/>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">From food log{carbTarget ? " · broad guide" : " · no target"}</p>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3 text-xs">
          <span className="text-muted-foreground">Creatine · logged amount</span>
          <span className="font-medium tabular-nums">{supplementTotals.creatineGrams} g</span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">Optional tracking. Creatine is not protein. Food and label amounts are recorded in Fuel.</p>
      </section>

      <button onClick={() => navigate("/nutrition")} className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-5 text-left hover:border-primary transition">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Apple size={18}/></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Fuel your training</span>
          <span className="mt-2 block text-xs text-muted-foreground">{mealTimesLogged ? `${mealTimesLogged} meal times logged today` : "Simple meal ideas and a food log that fits your diet"}</span>
        </span>
        <ArrowRight size={16} className="shrink-0 text-muted-foreground"/>
      </button>

      <section className="rounded-2xl border border-border bg-card/20 p-5">
        <p className="text-sm font-semibold">New to the gym?</p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Ask staff to show you how to adjust a machine. Start lighter than you think, move with control, and stop if something hurts sharply.</p>
      </section>

      <button onClick={() => navigate("/chat/quick-buddy")} className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-5 text-left hover:border-primary transition">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><MessageCircle size={18}/></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Ask your personal trainer</span>
          <span className="mt-2 block text-xs text-muted-foreground">Get help with a workout, exercise, or what to eat around training.</span>
        </span>
        <ArrowRight size={16} className="shrink-0 text-muted-foreground"/>
      </button>
    </main>);
};
export default Dashboard;
