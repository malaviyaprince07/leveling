import { useMemo, useState } from "react";
import { Activity, Apple, CalendarDays, ChevronDown, ChevronUp, Dumbbell, Flame } from "lucide-react";
import { getLocalDateKey, getNutritionEntries } from "@/lib/foodDatabase";
import { getWorkoutHistory } from "@/lib/workoutUtils";
import { supplementDB, wearableDB } from "@/lib/localDatabase";
import { exerciseDatabase } from "@/lib/exerciseDatabase";

const CARDIO_NAMES = new Set(
    exerciseDatabase
        .filter(ex => ex.category === "cardio")
        .map(ex => String(ex.name || "").toLowerCase()),
);

function toDateKey(raw) {
    if (!raw)
        return "";
    const str = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str))
        return str.slice(0, 10);
    const parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? "" : getLocalDateKey(parsed);
}

function addDays(date, offset) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    copy.setDate(copy.getDate() + offset);
    return copy;
}

function startOfWeek(date) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = copy.getDay();
    const diff = day === 0 ? -6 : 1 - day; // Monday start
    copy.setDate(copy.getDate() + diff);
    return copy;
}

function isCardioWorkout(log) {
    if (String(log.type || "").toLowerCase() === "cardio")
        return true;
    const name = String(log.workoutName || "").toLowerCase();
    if (/cardio|walk|run|jog|cycle|bike|swim|hiit|jump/.test(name))
        return true;
    return (log.exercises || []).some(ex => CARDIO_NAMES.has(String(ex.name || "").toLowerCase()));
}

function buildDailyMap() {
    const map = new Map();
    const ensure = key => {
        if (!map.has(key)) {
            map.set(key, {
                protein: 0,
                carbs: 0,
                calories: 0,
                meals: 0,
                workouts: 0,
                exercises: 0,
                cardioMinutes: 0,
            });
        }
        return map.get(key);
    };

    for (const food of getNutritionEntries()) {
        const key = toDateKey(food.date);
        if (!key)
            continue;
        const row = ensure(key);
        row.protein += Number(food.protein) || 0;
        row.carbs += Number(food.carbs) || 0;
        row.calories += Number(food.calories) || 0;
        row.meals += 1;
    }

    for (const sup of supplementDB.getAll()) {
        if (sup.taken === false)
            continue;
        const key = toDateKey(sup.date);
        if (!key)
            continue;
        const grams = Number(sup.proteinGrams) || 0;
        if (grams > 0) {
            ensure(key).protein += grams;
        }
    }

    for (const log of getWorkoutHistory()) {
        const key = toDateKey(log.date);
        if (!key)
            continue;
        const row = ensure(key);
        row.workouts += 1;
        row.exercises += Array.isArray(log.exercises) ? log.exercises.length : 0;
        if (isCardioWorkout(log)) {
            row.cardioMinutes += Math.max(0, Number(log.duration) || 0);
        }
    }

    for (const w of wearableDB.getAll()) {
        const key = toDateKey(w.date);
        if (!key)
            continue;
        const mins = Number(w.exerciseMinutes) || 0;
        if (mins > 0 && ensure(key).cardioMinutes === 0) {
            ensure(key).cardioMinutes += mins;
        }
    }

    return map;
}

function sumBucket(dailyMap, keys) {
    const total = {
        protein: 0,
        carbs: 0,
        calories: 0,
        meals: 0,
        workouts: 0,
        exercises: 0,
        cardioMinutes: 0,
    };
    for (const key of keys) {
        const row = dailyMap.get(key);
        if (!row)
            continue;
        total.protein += row.protein;
        total.carbs += row.carbs;
        total.calories += row.calories;
        total.meals += row.meals;
        total.workouts += row.workouts;
        total.exercises += row.exercises;
        total.cardioMinutes += row.cardioMinutes;
    }
    return total;
}

export default function HomeProgressHistory({ isAdult = true, refreshKey = 0 }) {
    const [range, setRange] = useState("days"); // "days" | "week" | "month"
    const [metric, setMetric] = useState(isAdult ? "protein" : "training");
    const [showDetails, setShowDetails] = useState(false);

    const { buckets, totals, dayCount } = useMemo(() => {
        const dailyMap = buildDailyMap();
        const now = new Date();
        const todayKey = getLocalDateKey(now);

        if (range === "days") {
            const items = [];
            for (let offset = 6; offset >= 0; offset -= 1) {
                const d = addDays(now, -offset);
                const key = getLocalDateKey(d);
                const label = key === todayKey
                    ? "Today"
                    : offset === 1
                        ? "Yest."
                        : d.toLocaleDateString([], { weekday: "short" });
                const subLabel = d.toLocaleDateString([], { month: "short", day: "numeric" });
                items.push({ id: key, label, subLabel, ...sumBucket(dailyMap, [key]) });
            }
            return {
                buckets: items,
                totals: sumBucket(dailyMap, items.map(i => i.id)),
                dayCount: 7,
            };
        }

        if (range === "week") {
            const currentWeekStart = startOfWeek(now);
            const items = [];
            const allKeys = [];
            for (let w = 3; w >= 0; w -= 1) {
                const weekStart = addDays(currentWeekStart, -w * 7);
                const keys = Array.from({ length: 7 }, (_, i) => getLocalDateKey(addDays(weekStart, i)));
                allKeys.push(...keys);
                const label = w === 0 ? "This wk" : w === 1 ? "Last wk" : `${w}w ago`;
                const subLabel = weekStart.toLocaleDateString([], { month: "short", day: "numeric" });
                items.push({ id: keys[0], label, subLabel, ...sumBucket(dailyMap, keys) });
            }
            return {
                buckets: items,
                totals: sumBucket(dailyMap, allKeys),
                dayCount: 28,
            };
        }

        // "month": last 6 calendar months
        const items = [];
        const allKeys = [];
        for (let m = 5; m >= 0; m -= 1) {
            const monthStart = new Date(now.getFullYear(), now.getMonth() - m, 1);
            const monthEnd = new Date(now.getFullYear(), now.getMonth() - m + 1, 0);
            const keys = [];
            for (let d = 1; d <= monthEnd.getDate(); d += 1) {
                keys.push(getLocalDateKey(new Date(monthStart.getFullYear(), monthStart.getMonth(), d)));
            }
            allKeys.push(...keys);
            const label = monthStart.toLocaleDateString([], { month: "short" });
            const subLabel = String(monthStart.getFullYear());
            items.push({ id: `${monthStart.getFullYear()}-${monthStart.getMonth()}`, label, subLabel, ...sumBucket(dailyMap, keys) });
        }
        return {
            buckets: items,
            totals: sumBucket(dailyMap, allKeys),
            dayCount: Math.max(1, allKeys.length),
        };
    }, [range, refreshKey]);

    const activeMetric = !isAdult && metric !== "training" ? "training" : metric;
    const getMetricValue = item => {
        if (activeMetric === "protein")
            return Math.round(item.protein);
        if (activeMetric === "carbs")
            return Math.round(item.carbs);
        if (activeMetric === "calories")
            return Math.round(item.calories);
        return item.workouts * 15 + item.cardioMinutes; // combined activity score for bar height
    };
    const maxVal = Math.max(1, ...buckets.map(getMetricValue));

    const formatMetricValue = item => {
        if (activeMetric === "protein")
            return `${Math.round(item.protein)}g`;
        if (activeMetric === "carbs")
            return `${Math.round(item.carbs)}g`;
        if (activeMetric === "calories")
            return `${Math.round(item.calories)}`;
        return `${item.workouts}w · ${Math.round(item.cardioMinutes)}m`;
    };

    const rangeSubtitle = range === "days" ? "Past 7 days" : range === "week" ? "Past 4 weeks" : "Past 6 months";

    return (<section aria-label="History and intake trends" className="space-y-4 rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">History &amp; trends</p>
          <h2 className="mt-1 text-base font-semibold">Intake, cardio &amp; workouts · {rangeSubtitle}</h2>
        </div>
        <div className="inline-flex rounded-xl bg-secondary p-1" role="tablist" aria-label="History timeframe">
          {[
              { id: "days", label: "Days" },
              { id: "week", label: "Week" },
              { id: "month", label: "Month" },
          ].map(tab => (<button key={tab.id} type="button" role="tab" aria-selected={range === tab.id} onClick={() => setRange(tab.id)} className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition ${range === tab.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              {tab.label}
            </button>))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {isAdult
              ? `${Math.round(totals.protein).toLocaleString()}g protein · ${Math.round(totals.carbs).toLocaleString()}g carbs · ${Math.round(totals.calories).toLocaleString()} kcal · ${totals.workouts}w · ${Math.round(totals.cardioMinutes)}m cardio`
              : `${totals.workouts} workouts · ${totals.exercises} exercises · ${Math.round(totals.cardioMinutes)}m cardio`}
        </span>
      </div>

      {/* Simple visual bar chart */}
      <div className="rounded-xl border border-border bg-background/60 p-3">
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
          {buckets.map(item => {
              const val = getMetricValue(item);
              const pct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 0;
              return (<div key={item.id} className="flex flex-col items-center gap-1.5">
                <span className="text-[10px] font-medium tabular-nums text-muted-foreground">{formatMetricValue(item)}</span>
                <div className="flex h-20 w-full max-w-8 items-end justify-center rounded-md bg-secondary/70 p-0.5">
                  <div className="w-full rounded-sm bg-foreground transition-all duration-300" style={{ height: `${pct}%` }}/>
                </div>
                <div className="text-center leading-tight">
                  <span className="block text-[11px] font-medium text-foreground">{item.label}</span>
                  <span className="block text-[10px] text-muted-foreground">{item.subLabel}</span>
                </div>
              </div>);
          })}
        </div>
      </div>

      <button type="button" onClick={() => setShowDetails(prev => !prev)} aria-expanded={showDetails} className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-4 text-xs font-semibold text-foreground transition hover:bg-secondary">
        {showDetails ? <>Hide details <ChevronUp size={14}/></> : <>View details <ChevronDown size={14}/></>}
      </button>

      {showDetails && (<div className="space-y-4 pt-1">
          {/* Totals grid */}
          <div className={`grid gap-3 ${isAdult ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3"}`}>
            {isAdult && (<>
                <div className="rounded-xl bg-secondary/50 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Apple size={13}/> Protein</div>
                  <p className="mt-1.5 text-lg font-semibold tabular-nums">{Math.round(totals.protein).toLocaleString()} g</p>
                  <p className="text-[11px] text-muted-foreground">~{Math.round(totals.protein / dayCount)} g/day</p>
                </div>
                <div className="rounded-xl bg-secondary/50 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Apple size={13}/> Carbs</div>
                  <p className="mt-1.5 text-lg font-semibold tabular-nums">{Math.round(totals.carbs).toLocaleString()} g</p>
                  <p className="text-[11px] text-muted-foreground">~{Math.round(totals.carbs / dayCount)} g/day</p>
                </div>
                <div className="rounded-xl bg-secondary/50 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Flame size={13}/> Intake</div>
                  <p className="mt-1.5 text-lg font-semibold tabular-nums">{Math.round(totals.calories).toLocaleString()} kcal</p>
                  <p className="text-[11px] text-muted-foreground">~{Math.round(totals.calories / dayCount)} kcal/day</p>
                </div>
              </>)}
            <div className="rounded-xl bg-secondary/50 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Dumbbell size={13}/> Exercise &amp; cardio</div>
              <p className="mt-1.5 text-lg font-semibold tabular-nums">{totals.workouts} <span className="text-xs font-normal text-muted-foreground">workouts</span></p>
              <p className="text-[11px] text-muted-foreground">{totals.exercises} exercises · {Math.round(totals.cardioMinutes)}m cardio</p>
            </div>
            {!isAdult && (<div className="rounded-xl bg-secondary/50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><CalendarDays size={13}/> Meals logged</div>
                <p className="mt-1.5 text-lg font-semibold tabular-nums">{totals.meals}</p>
                <p className="text-[11px] text-muted-foreground">Macro/calorie totals hidden (&lt;18)</p>
              </div>)}
          </div>

          {/* Chart metric filter */}
          {isAdult && (<div className="flex flex-wrap gap-1.5">
              {[
                  { id: "protein", label: "Protein (g)" },
                  { id: "carbs", label: "Carbs (g)" },
                  { id: "calories", label: "Intake (kcal)" },
                  { id: "training", label: "Workouts & Cardio" },
              ].map(item => (<button key={item.id} type="button" onClick={() => setMetric(item.id)} className={`min-h-8 rounded-full border px-3 text-[11px] font-medium transition ${activeMetric === item.id ? "border-foreground bg-foreground text-background" : "border-border bg-background text-muted-foreground hover:text-foreground"}`}>
                  {item.label}
                </button>))}
            </div>)}

          {/* Detailed breakdown rows */}
          <div className="divide-y divide-border rounded-xl border border-border">
            {[...buckets].reverse().map(item => (<div key={`row-${item.id}`} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div className="min-w-20">
                  <span className="font-semibold text-foreground">{item.label}</span>
                  <span className="ml-1.5 text-[11px] text-muted-foreground">{item.subLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground">
                  {isAdult ? (<>
                      <span><strong className="text-foreground">{Math.round(item.protein)}g</strong> P</span>
                      <span><strong className="text-foreground">{Math.round(item.carbs)}g</strong> C</span>
                      <span><strong className="text-foreground">{Math.round(item.calories)}</strong> kcal</span>
                    </>) : (<span><strong className="text-foreground">{item.meals}</strong> meals</span>)}
                  <span className="inline-flex items-center gap-1">
                    <Activity size={11}/> <strong className="text-foreground">{item.workouts}</strong>w / <strong className="text-foreground">{item.exercises}</strong>ex
                  </span>
                  <span><strong className="text-foreground">{Math.round(item.cardioMinutes)}m</strong> cardio</span>
                </div>
              </div>))}
          </div>
        </div>)}
    </section>);
}
