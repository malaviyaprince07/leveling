import { useState } from "react";
import { ArrowLeft, ArrowRight, Dumbbell } from "lucide-react";
import { exerciseDatabase } from "@/lib/exerciseDatabase";
const labels = { chest: "Chest", back: "Back", legs: "Legs", shoulders: "Shoulders", arms: "Arms", core: "Core", yoga: "Yoga & Mobility", cardio: "Cardio", full_body: "Full body" };
export default function GymTrainer({ onBack, workoutMode, initialExerciseId }) {
    const normalizeKey = value => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const targetKey = normalizeKey(initialExerciseId);
    const initialExercise = targetKey
        ? exerciseDatabase.find(item => normalizeKey(item.id) === targetKey || normalizeKey(item.name) === targetKey) || null
        : null;
    const [category, setCategory] = useState(initialExercise?.category || null);
    const [exercise, setExercise] = useState(initialExercise);
    const exercises = workoutMode === "home" ? exerciseDatabase.filter(item => item.equipment === "bodyweight" || item.equipment === "none") : exerciseDatabase;
    const categories = Object.keys(labels).filter(key => exercises.some(item => item.category === key));
    if (exercise)
        return <div className="mx-auto max-w-2xl space-y-5">
    <button onClick={() => setExercise(null)} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/>All exercises</button>
    <header><p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">Step-by-step movement guide</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">{exercise.name}</h2><p className="mt-2 text-xs text-muted-foreground">{labels[exercise.category]} · {exercise.equipment} · {exercise.difficulty}</p></header>
    <section className="overflow-hidden rounded-3xl border border-border bg-card">
      <div className="flex items-center justify-between bg-foreground px-4 py-3 text-background"><span className="text-[11px] font-bold uppercase tracking-wider">Movement walkthrough</span><span className="text-[11px] text-background/65">{exercise.instructions.length} steps</span></div>
      <ol className="divide-y divide-border">{exercise.instructions.map((step, i) => <li key={`${exercise.name}-${i}`} className="grid grid-cols-[2.5rem_1fr] items-start gap-3 p-4"><span className="grid h-9 w-9 place-items-center rounded-xl bg-secondary text-sm font-bold">{String(i + 1).padStart(2, "0")}</span><div><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Step {i + 1}</p><p className="mt-1 text-sm font-medium leading-relaxed">{step}</p></div></li>)}</ol>
    </section>
    <section className="rounded-2xl border border-border bg-secondary/35 p-4"><p className="flex items-center gap-2 text-xs font-semibold"><Dumbbell size={14}/> Muscle focus · educational estimate</p><div className="mt-3 flex flex-wrap gap-2">{exercise.muscles.map(m => <span key={m.name} className="rounded-full border border-border bg-card px-3 py-1.5 text-[11px]">{m.name} · {m.level}</span>)}</div><p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">These text cues are general guidance, not a form assessment. Start with a comfortable range and ask a qualified trainer to check your setup if unsure.</p></section>
  </div>;
    if (category)
        return <div className="mx-auto max-w-2xl space-y-4">
    <button onClick={() => setCategory(null)} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/>Exercise library</button>
    <header><p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">Movement library</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">{labels[category]}</h2></header>
    {exercises.filter(item => item.category === category).map(item => <button key={item.name} onClick={() => setExercise(item)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition hover:border-foreground/50"><span className="grid h-9 w-9 place-items-center rounded-xl bg-foreground text-background"><Dumbbell size={16}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.name}</span><span className="mt-1 block text-[11px] text-muted-foreground">{item.equipment} · {item.difficulty} · {item.instructions.length} steps</span></span><ArrowRight size={16} className="text-muted-foreground"/></button>)}
  </div>;
    return <div className="mx-auto max-w-2xl space-y-5">
    <button onClick={onBack} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/>Back to Train</button>
    <header><p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">{workoutMode === "home" ? "At-home" : "Gym"} reference</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">Exercise guide</h2><p className="mt-2 text-xs text-muted-foreground">Choose a movement for clear, numbered setup and movement cues.</p></header>
    <div className="grid grid-cols-2 gap-3">{categories.map(key => { const count = exercises.filter(item => item.category === key).length; return <button key={key} onClick={() => setCategory(key)} className="flex min-h-24 flex-col justify-between rounded-2xl border border-border bg-card p-4 text-left transition hover:border-foreground/50"><span className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{String(count).padStart(2, "0")} movements</span><span className="flex w-full items-center justify-between text-sm font-semibold">{labels[key]}<ArrowRight size={15}/></span></button>; })}</div>
  </div>;
}
