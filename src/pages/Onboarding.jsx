import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Apple, Dumbbell, HeartHandshake, Ruler, UserRound } from "lucide-react";
import { runPythonCore } from "@/lib/pythonRuntime";
import { saveCycleSettings } from "@/lib/cycleRecovery";
const Onboarding = () => {
    const auth = useAuth();
    const navigate = useNavigate();
    const [name, setName] = useState("");
    const [age, setAge] = useState("");
    const [gender, setGender] = useState("");
    const [cycleRecovery, setCycleRecovery] = useState(false);
    const [lastPeriodDate, setLastPeriodDate] = useState("");
    const [goal, setGoal] = useState("");
    const [dietType, setDietType] = useState("nonveg");
    const [guardianConfirmed, setGuardianConfirmed] = useState(false);
    const [height, setHeight] = useState("");
    const [weight, setWeight] = useState("");
    const [message, setMessage] = useState("");
    const parsedAge = Number(age);
    const options = runPythonCore("onboardingOptions", { age: age === "" ? null : parsedAge });
    const goals = options.goals;
    const diets = options.diets;
    const isYouth = options.isYouth;
    const isChild = options.isChild;
    const finishSetup = () => {
        const result = runPythonCore("validateOnboarding", {
            name, age: parsedAge, gender, height, weight, goal: goals.includes(goal) ? goal : goals[0],
            dietType, guardianConfirmed,
        });
        if (!result.ok) {
            setMessage(result.message);
            return;
        }
        if (gender === "female" && cycleRecovery) {
            saveCycleSettings({ enabled: true, lastStartDate: lastPeriodDate });
        }
        auth.completeOnboarding(result.profile);
        navigate("/");
    };
    return (<main className="min-h-[100dvh] bg-background px-4 pb-8 pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="mx-auto max-w-md space-y-5">
        <header className="space-y-2">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/15 text-primary"><Dumbbell size={22}/></div>
          <p className="pt-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">Welcome to LevelUp</p>
          <h1 className="text-2xl font-bold">Let’s make the gym feel easier.</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">A few basics help us show beginner-friendly workouts and foods that match your diet. You can update them later.</p>
        </header>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-4 card-shadow">
          <label className="block text-xs font-medium text-muted-foreground">What should we call you?
            <span className="mt-1.5 flex items-center gap-2 rounded-xl bg-secondary px-3"><UserRound size={15} className="text-muted-foreground"/><input value={name} onChange={event => { setName(event.target.value); setMessage(""); }} maxLength={60} autoComplete="given-name" placeholder="Your name" className="w-full bg-transparent py-3 text-sm text-foreground outline-none"/></span>
          </label>

          <label className="block text-xs font-medium text-muted-foreground">Age
            <input value={age} onChange={event => {
            setAge(event.target.value);
            setMessage("");
            const nextOptions = runPythonCore("onboardingOptions", { age: Number(event.target.value) });
            setGoal(nextOptions.goals[0]);
        }} type="number" min="5" max="100" inputMode="numeric" placeholder="Your age" className="mt-1.5 w-full rounded-xl bg-secondary px-3 py-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary"/>
          </label>

          {isChild && <label className="flex items-start gap-2 rounded-xl border border-accent/20 bg-accent/10 p-3 text-[11px] leading-relaxed text-muted-foreground"><input type="checkbox" checked={guardianConfirmed} onChange={event => { setGuardianConfirmed(event.target.checked); setMessage(""); }} className="mt-0.5 accent-primary"/><span>A parent or guardian is helping set up this local profile. This confirms adult involvement on this device; it is not online consent or an account.</span></label>}

          <fieldset>
            <legend className="text-xs font-medium text-muted-foreground">Gender (optional)</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                  { value: "", label: "Prefer not to say" },
                  { value: "female", label: "Female" },
                  { value: "male", label: "Male" },
                  { value: "other", label: "Other" },
              ].map(item => <button key={item.label} type="button" onClick={() => setGender(item.value)} aria-pressed={gender === item.value} className={`min-h-10 rounded-xl border px-3 text-xs font-medium transition ${gender === item.value ? "border-primary bg-primary/10 text-primary" : "border-border bg-secondary/50 text-muted-foreground"}`}>{item.label}</button>)}
            </div>
          </fieldset>

          {gender === "female" && (<div className="space-y-2 rounded-xl border border-border bg-secondary/35 p-3">
              <label className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
                <input type="checkbox" checked={cycleRecovery} onChange={e => setCycleRecovery(e.target.checked)} className="mt-0.5 accent-primary"/>
                <span><strong className="inline-flex items-center gap-1"><HeartHandshake size={13}/> Private Period &amp; Recovery Mode</strong><span className="mt-0.5 block text-[11px] text-muted-foreground">Stored privately on this device only (never synced). Automatically marks period days as gentle Rest / Yoga recovery days.</span></span>
              </label>
              {cycleRecovery && (<label className="block pl-5 text-[11px] text-muted-foreground">Last period start date (optional)
                  <input type="date" value={lastPeriodDate} onChange={e => setLastPeriodDate(e.target.value)} className="mt-1 w-full rounded-lg bg-background px-3 py-2 text-xs text-foreground"/>
                </label>)}
            </div>)}

          <fieldset>
            <legend className="text-xs font-medium text-muted-foreground">What would you like help with first?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
              {goals.map(item => <button key={item} type="button" onClick={() => setGoal(item)} aria-pressed={goal === item} className={`min-h-11 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${goal === item ? "border-primary bg-primary/10 text-primary" : "border-border bg-secondary/50 text-muted-foreground"}`}>{item}</button>)}
            </div>
          </fieldset>

          <fieldset>
            <legend className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Apple size={14}/>How do you eat?</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {diets.map(diet => <button key={diet.value} type="button" onClick={() => setDietType(diet.value)} aria-pressed={dietType === diet.value} className={`min-h-11 rounded-xl border px-2 py-2 text-[11px] font-medium transition ${dietType === diet.value ? "border-primary bg-primary/10 text-primary" : "border-border bg-secondary/50 text-muted-foreground"}`}>{diet.label}</button>)}
            </div>
          </fieldset>

          {!isYouth && <details className="rounded-xl bg-secondary/35 p-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-medium text-muted-foreground"><Ruler size={14}/> Add body measurements (optional)</summary>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-[10px] text-muted-foreground">Height · cm<input value={height} onChange={event => setHeight(event.target.value)} type="number" min="120" max="230" placeholder="Optional" className="mt-1 w-full rounded-lg bg-background px-3 py-2 text-xs text-foreground"/></label>
              <label className="text-[10px] text-muted-foreground">Weight · kg<input value={weight} onChange={event => setWeight(event.target.value)} type="number" min="30" max="350" step="0.1" placeholder="Optional" className="mt-1 w-full rounded-lg bg-background px-3 py-2 text-xs text-foreground"/></label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Measurements are not required to get a workout plan.</p>
          </details>}
        </section>

        {message && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">{message}</p>}
        <button onClick={finishSetup} className="min-h-12 w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90">Show me my first workout</button>
        <p className="text-center text-[10px] text-muted-foreground">Your profile stays on this device in this prototype. No workout or body measurement is sent to a server.</p>
      </div>
    </main>);
};
export default Onboarding;
