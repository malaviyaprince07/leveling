import { useEffect, useState } from "react";
import { ArrowLeft, Apple, HeartHandshake, LogOut, Settings, Save, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { runPythonCore } from "@/lib/pythonRuntime";
import { getCycleSettings, isPeriodRestDay, saveCycleSettings, togglePeriodDate } from "@/lib/cycleRecovery";
import { getLocalDateKey } from "@/lib/foodDatabase";
const Profile = () => {
    const auth = useAuth();
    const navigate = useNavigate();
    const profile = auth.profile;
    const today = getLocalDateKey();
    const options = runPythonCore("onboardingOptions", { age: profile?.age });
    const goals = options.goals;
    const diets = options.diets;
    const goalModes = options.goalModes;
    const [goal, setGoal] = useState(runPythonCore("normalizeProfileGoal", { goal: profile?.goal, age: profile?.age }));
    const [diet, setDiet] = useState(profile?.dietType || "nonveg");
    const [gender, setGender] = useState(() => String(profile?.gender || "").toLowerCase() === "prefer not to say" ? "" : String(profile?.gender || "").toLowerCase());
    const [cycleSettings, setCycleSettings] = useState(getCycleSettings);
    const [goalMode, setGoalMode] = useState(() => runPythonCore("profileGoalMode", profile || {}));
    const [saved, setSaved] = useState(false);
    useEffect(() => {
        setGoal(runPythonCore("normalizeProfileGoal", { goal: profile?.goal, age: profile?.age }));
        setDiet(profile?.dietType || "nonveg");
        setGender(String(profile?.gender || "").toLowerCase() === "prefer not to say" ? "" : String(profile?.gender || "").toLowerCase());
        setGoalMode(runPythonCore("profileGoalMode", profile || {}));
    }, [profile?.goal, profile?.dietType, profile?.goalMode, profile?.age, profile?.gender]);
    const savePreferences = () => {
        auth.updateProfile({ goal, dietType: diet, goalMode, gender: gender || "Prefer not to say" });
        if (gender === "female") {
            saveCycleSettings(cycleSettings);
        }
        setSaved(true);
    };
    const todayCycle = isPeriodRestDay(today, { ...profile, gender: gender || profile?.gender });
    return (<main className="mx-auto max-w-xl space-y-5 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <button onClick={() => navigate("/")} className="flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/> Home</button>
      <header>
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><UserRound size={22}/></div>
        <h1 className="mt-3 text-2xl font-bold">Your profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">{profile?.name || "Gym member"}{profile?.age ? ` · ${profile.age} years old` : ""}</p>
      </header>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <label className="block text-xs font-medium text-muted-foreground">What are you working toward?
          <select value={goal} onChange={event => { setGoal(event.target.value); setSaved(false); }} className="mt-2 w-full rounded-xl bg-secondary px-3 py-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary">
            {goals.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <fieldset>
          <legend className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Apple size={14}/>Food preference</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {diets.map(item => <button key={item.value} type="button" aria-pressed={diet === item.value} onClick={() => { setDiet(item.value); setSaved(false); }} className={`min-h-11 rounded-xl border px-2 py-2 text-[11px] font-medium transition ${diet === item.value ? "border-primary bg-primary/10 text-primary" : "border-border bg-secondary/50 text-muted-foreground"}`}>{item.label}</button>)}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">Fuel uses this preference to filter foods and meal ideas. Vegetarian and vegan choices exclude incompatible foods.</p>
        </fieldset>
        <div className="mt-3">
          <label className="block text-xs font-medium text-muted-foreground">Goal mode</label>
          <select value={goalMode} onChange={event => { setGoalMode(event.target.value); setSaved(false); }} className="mt-2 w-full rounded-xl bg-secondary px-3 py-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary">
            {goalModes.map(mode => <option key={mode} value={mode}>{mode === "gain" ? "Bulk" : mode === "loss" ? "Lose Weight" : "Maintain"}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground">Gender (optional)</label>
          <select value={gender} onChange={event => { setGender(event.target.value); setSaved(false); }} className="mt-2 w-full rounded-xl bg-secondary px-3 py-3 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary">
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </div>
        {gender === "female" && (<div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-3">
            <label className="flex items-start gap-2 text-xs text-foreground">
              <input type="checkbox" checked={cycleSettings.enabled} onChange={e => { const next = saveCycleSettings({ enabled: e.target.checked }); setCycleSettings(next); setSaved(false); }} className="mt-0.5 accent-primary"/>
              <span><strong className="inline-flex items-center gap-1"><HeartHandshake size={13}/> Private Period &amp; Recovery Mode</strong><span className="mt-0.5 block text-[11px] text-muted-foreground">On-device only (never uploaded). Marks period days as rest / gentle yoga recovery days.</span></span>
            </label>
            {cycleSettings.enabled && (<div className="space-y-2 pl-5">
                <button type="button" onClick={() => setCycleSettings(togglePeriodDate(today))} className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition ${todayCycle.isPeriodDay ? "border-primary bg-primary/15 text-primary" : "border-border bg-background text-foreground"}`}>
                  {todayCycle.isPeriodDay ? "Today marked as Period Rest Day (tap to clear)" : "Mark today as Period Rest Day"}
                </button>
                <label className="block text-[11px] text-muted-foreground">Last period start date (optional)
                  <input type="date" value={cycleSettings.lastStartDate} onChange={e => { const next = saveCycleSettings({ lastStartDate: e.target.value }); setCycleSettings(next); setSaved(false); }} className="mt-1 w-full rounded-lg bg-background px-3 py-2 text-xs text-foreground"/>
                </label>
              </div>)}
          </div>)}
        <button onClick={savePreferences} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"><Save size={15}/>{saved ? "Preferences saved" : "Save preferences"}</button>
      </section>

      <button onClick={() => navigate("/settings")} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left"><span className="grid h-10 w-10 place-items-center rounded-xl bg-secondary text-muted-foreground"><Settings size={18}/></span><span className="flex-1"><span className="block text-sm font-semibold">Settings & backup</span><span className="mt-1 block text-xs text-muted-foreground">Export your data, adjust units, or reset this local demo.</span></span><ArrowLeft size={15} className="rotate-180 text-muted-foreground"/></button>

      <button type="button" onClick={() => { auth.logout(); navigate("/login"); }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium text-muted-foreground hover:text-foreground"><LogOut size={15}/> Sign out / Switch account</button>

      <p className="text-[10px] leading-relaxed text-muted-foreground">This prototype stores your profile and activity on this device. There is no shared account or cloud sync.</p>
    </main>);
};
export default Profile;
