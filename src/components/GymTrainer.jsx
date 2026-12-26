import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Dumbbell, ExternalLink, Image as ImageIcon, Pause, Play, Wind, Youtube } from "lucide-react";
import { exerciseDatabase } from "@/lib/exerciseDatabase";
import { getStepBreathCue } from "@/lib/breathCues";
import { getRealExerciseImage, getRealPhotoSearchUrl, getYouTubeTutorialUrl } from "@/lib/exerciseMedia";
import ExerciseStepVisual, { breathBadgeClasses } from "@/components/ExerciseStepVisual";

const labels = {
    chest: "Chest",
    back: "Back",
    legs: "Legs",
    shoulders: "Shoulders",
    arms: "Arms",
    core: "Core",
    yoga: "Yoga & Mobility",
    cardio: "Cardio",
    full_body: "Full body",
};

export default function GymTrainer({ onBack, workoutMode, initialExerciseId }) {
    const normalizeKey = value => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const targetKey = normalizeKey(initialExerciseId);
    const initialExercise = targetKey
        ? exerciseDatabase.find(item => normalizeKey(item.id) === targetKey || normalizeKey(item.name) === targetKey) || null
        : null;
    const [category, setCategory] = useState(initialExercise?.category || null);
    const [exercise, setExercise] = useState(initialExercise);
    const [activeStep, setActiveStep] = useState(0);
    const [playing, setPlaying] = useState(false);

    const stepCount = exercise?.instructions?.length || 0;

    useEffect(() => {
        setActiveStep(0);
        setPlaying(false);
    }, [exercise?.name]);

    useEffect(() => {
        if (!playing || stepCount <= 1)
            return undefined;
        const interval = setInterval(() => {
            setActiveStep(prev => (prev + 1) % stepCount);
        }, 2400);
        return () => clearInterval(interval);
    }, [playing, stepCount]);

    const exercises = workoutMode === "home"
        ? exerciseDatabase.filter(item => item.equipment === "bodyweight" || item.equipment === "none")
        : exerciseDatabase;
    const categories = Object.keys(labels).filter(key => exercises.some(item => item.category === key));

    if (exercise) {
        const currentStepText = exercise.instructions[activeStep] || "";
        const currentBreath = getStepBreathCue(exercise, currentStepText, activeStep, stepCount);
        const realImage = getRealExerciseImage(exercise);
        const youtubeUrl = getYouTubeTutorialUrl(exercise);
        const photoSearchUrl = getRealPhotoSearchUrl(exercise);

        return (<div className="mx-auto max-w-2xl space-y-5">
        <button onClick={() => setExercise(null)} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/>All exercises</button>
        <header>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">Step-by-step movement guide</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">{exercise.name}</h2>
          <p className="mt-2 text-xs text-muted-foreground">{labels[exercise.category]} · {exercise.equipment} · {exercise.difficulty} · {stepCount} steps</p>
        </header>

        {/* Real studio image FIRST whenever available */}
        {realImage && (<section className="overflow-hidden rounded-3xl border border-border bg-card">
            <img src={realImage.src} alt={realImage.alt} className="w-full object-cover" loading="eager"/>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-muted-foreground">
              <span>{realImage.caption}</span>
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${breathBadgeClasses(currentBreath.phase)}`}>
                {currentBreath.phase === "inhale" ? "↑ " : currentBreath.phase === "exhale" ? "↓ " : "⇄ "}
                {currentBreath.label}
              </span>
            </div>
          </section>)}

        {/* Interactive 2D/3D Pose Player — primary when no real image yet, secondary otherwise */}
        {realImage ? (
          <details className="rounded-3xl border border-border bg-card p-4">
            <summary className="cursor-pointer list-none text-xs font-semibold text-foreground">
              Open interactive 2D / 3D step model ({stepCount} steps)
            </summary>
            <div className="mt-3 space-y-3">
              <ExerciseStepVisual
                exercise={exercise}
                stepText={currentStepText}
                stepIndex={activeStep}
                totalSteps={stepCount}
                breathCue={currentBreath}
              />
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => setActiveStep(prev => (prev - 1 + stepCount) % stepCount)} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary/50 px-3 text-xs font-medium text-foreground hover:bg-secondary">
                  <ChevronLeft size={14}/> Prev
                </button>
                <button type="button" onClick={() => setPlaying(prev => !prev)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90">
                  {playing ? <><Pause size={13}/> Pause</> : <><Play size={13}/> Play</>}
                </button>
                <button type="button" onClick={() => setActiveStep(prev => (prev + 1) % stepCount)} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary/50 px-3 text-xs font-medium text-foreground hover:bg-secondary">
                  Next <ChevronRight size={14}/>
                </button>
              </div>
            </div>
          </details>
        ) : (
          <section className="space-y-3 rounded-3xl border border-border bg-card p-4">
            <ExerciseStepVisual
              exercise={exercise}
              stepText={currentStepText}
              stepIndex={activeStep}
              totalSteps={stepCount}
              breathCue={currentBreath}
            />
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground">{currentStepText}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Wind size={12}/> <strong>{currentBreath.label}:</strong> {currentBreath.note}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button type="button" onClick={() => setActiveStep(prev => (prev - 1 + stepCount) % stepCount)} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary/50 px-3 text-xs font-medium text-foreground hover:bg-secondary">
                <ChevronLeft size={14}/> Prev
              </button>
              <button type="button" onClick={() => setPlaying(prev => !prev)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90">
                {playing ? <><Pause size={13}/> Pause sequence</> : <><Play size={13}/> Play sequence</>}
              </button>
              <button type="button" onClick={() => setActiveStep(prev => (prev + 1) % stepCount)} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary/50 px-3 text-xs font-medium text-foreground hover:bg-secondary">
                Next <ChevronRight size={14}/>
              </button>
            </div>
          </section>
        )}

        {/* Numbered Step Walkthrough with Mini Pose & Breath Badges */}
        <section className="overflow-hidden rounded-3xl border border-border bg-card">
          <div className="flex items-center justify-between bg-foreground px-4 py-3 text-background">
            <span className="text-[11px] font-bold uppercase tracking-wider">Movement &amp; breath walkthrough</span>
            <span className="text-[11px] text-background/65">{stepCount} steps</span>
          </div>
          <ol className="divide-y divide-border">
            {exercise.instructions.map((step, i) => {
                const breath = getStepBreathCue(exercise, step, i, stepCount);
                const selected = i === activeStep;
                return (<li key={`${exercise.name}-${i}`}>
                  <button
                    type="button"
                    onClick={() => { setActiveStep(i); setPlaying(false); }}
                    className={`flex w-full items-start gap-3 p-3.5 text-left transition ${selected ? "bg-secondary/70" : "hover:bg-secondary/35"}`}
                  >
                    <ExerciseStepVisual
                      exercise={exercise}
                      stepText={step}
                      stepIndex={i}
                      totalSteps={stepCount}
                      compact
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Step {i + 1}</span>
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${breathBadgeClasses(breath.phase)}`}>
                          {breath.phase === "inhale" ? "↑ " : breath.phase === "exhale" ? "↓ " : "⇄ "}
                          {breath.label}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium leading-snug text-foreground">{step}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{breath.note}</p>
                    </div>
                  </button>
                </li>);
            })}
          </ol>
        </section>

        {/* Real Video Tutorial & Real Photo Reference Links (at bottom of EVERY exercise) */}
        <section className="space-y-2.5 rounded-2xl border border-border bg-card p-4">
          <p className="text-xs font-semibold text-foreground">Real video tutorial &amp; photo references</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-red-700"
            >
              <span className="inline-flex items-center gap-2"><Youtube size={16}/> Watch YouTube tutorial</span>
              <ExternalLink size={13} className="shrink-0 opacity-85"/>
            </a>
            <a
              href={photoSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-foreground transition hover:bg-secondary/80"
            >
              <span className="inline-flex items-center gap-2"><ImageIcon size={15}/> View real step photos</span>
              <ExternalLink size={13} className="shrink-0 text-muted-foreground"/>
            </a>
          </div>
          <p className="text-[11px] text-muted-foreground">Opens external YouTube / image search when you are online. All written steps and breathing cues work 100% offline.</p>
        </section>

        <section className="rounded-2xl border border-border bg-secondary/35 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold"><Dumbbell size={14}/> Muscle focus · educational estimate</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {exercise.muscles.map(m => <span key={m.name} className="rounded-full border border-border bg-card px-3 py-1.5 text-[11px]">{m.name} · {m.level}</span>)}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">These visual poses and breathing cues are general guidance, not a form assessment. Never hold your breath under load, start comfortably, and ask a qualified trainer or yoga teacher if unsure.</p>
        </section>
      </div>);
    }

    if (category)
        return (<div className="mx-auto max-w-2xl space-y-4">
        <button onClick={() => setCategory(null)} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/>Exercise library</button>
        <header><p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">Movement library</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">{labels[category]}</h2></header>
        {exercises.filter(item => item.category === category).map(item => (
          <button key={item.name} onClick={() => setExercise(item)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left transition hover:border-foreground/50">
            <ExerciseStepVisual exercise={item} stepText={item.instructions[0] || ""} stepIndex={0} totalSteps={item.instructions.length} compact/>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{item.name}</span>
              <span className="mt-1 block text-[11px] text-muted-foreground">{item.equipment} · {item.difficulty} · {item.instructions.length} steps + YouTube tutorial</span>
            </span>
            <ArrowRight size={16} className="text-muted-foreground"/>
          </button>
        ))}
      </div>);

    return (<div className="mx-auto max-w-2xl space-y-5">
      <button onClick={onBack} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/>Back to Train</button>
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-muted-foreground">{workoutMode === "home" ? "At-home" : "Gym"} reference</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">Exercise guide</h2>
        <p className="mt-2 text-xs text-muted-foreground">Real photo sequences, inhale/exhale breathing cues, YouTube tutorials, and 2D/3D step guides for all 129 movements.</p>
      </header>
      <div className="grid grid-cols-2 gap-3">
        {categories.map(key => {
            const count = exercises.filter(item => item.category === key).length;
            return (<button key={key} onClick={() => setCategory(key)} className="flex min-h-24 flex-col justify-between rounded-2xl border border-border bg-card p-4 text-left transition hover:border-foreground/50">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{String(count).padStart(2, "0")} movements</span>
              <span className="flex w-full items-center justify-between text-sm font-semibold">{labels[key]}<ArrowRight size={15}/></span>
            </button>);
        })}
      </div>
    </div>);
}
