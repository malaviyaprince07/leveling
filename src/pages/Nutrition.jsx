import { useState } from "react";
import { Apple, Check, ChevronDown, Search, Utensils, X, Droplets, Dumbbell, MessageCircle, ArrowRight, Camera } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { getLocalDateKey, getNutritionEntries } from "@/lib/foodDatabase";
import { nutritionLogDB, supplementDB } from "@/lib/localDatabase";
import { pushFoodLogToCloud } from "@/lib/cloudSync";
import { runPythonCore } from "@/lib/pythonRuntime";
const Nutrition = () => {
    const { profile, sessionUser } = useAuth();
    const navigate = useNavigate();
    const diet = profile?.dietType || "nonveg";
    const [search, setSearch] = useState("");
    const [meal, setMeal] = useState("Breakfast");
    const [unit, setUnit] = useState(() => localStorage.getItem("measurement_system") === "imperial" ? "imperial" : "metric");
    const [savedFoods, setSavedFoods] = useState(() => getNutritionEntries());
    const [message, setMessage] = useState("");
    const [supplementKind, setSupplementKind] = useState("protein");
    const [supplementAmount, setSupplementAmount] = useState("");
    const [supplements, setSupplements] = useState(() => supplementDB.getAll());
    const [showAllFoods, setShowAllFoods] = useState(false);
    const [showMealIdeas, setShowMealIdeas] = useState(false);
    const [foodPhoto, setFoodPhoto] = useState(null);
    const today = getLocalDateKey();
    const isYouth = Boolean(profile && profile.age < 18);
    const isAdult = Boolean(profile && profile.age >= 18);
    const summary = runPythonCore("nutritionSummary", {
        profile, date: today, goalMode: profile?.goalMode, dietType: diet, search,
        showAllFoods: true, foods: savedFoods, supplements,
    });
    const { todayFoods, eatenFoods: eaten, mealTimesLogged, totals, proteinTarget, calorieGoal, calorieProgress,
        targetBlockReason, carbTarget, filteredFoods, compatibleMeals, trainingProteinExamples,
        supplements: todaySupplements, supplementTotals, proteinProgressPercent, carbProgressPercent } = summary;
    const visibleFoods = filteredFoods.slice(0, search.trim() || showAllFoods ? 1000 : 8);
    const supplementProtein = supplementTotals.proteinGrams;
    const loggedProtein = summary.loggedProtein;
    const proteinSupplementHint = supplementProtein > 0 ? `Food ${Math.round(totals.protein)} g + protein powder ${Math.round(supplementProtein)} g` : `Food ${Math.round(totals.protein)} g`;
    const saveEntry = (action, data = {}) => {
        const entries = action === "add" ? nutritionLogDB.add(data.entry)
            : action === "update" ? nutritionLogDB.update(data.id, data.updates)
                : nutritionLogDB.remove(data.id);
        setSavedFoods(entries);
        if (action === "add" && data.entry)
            void pushFoodLogToCloud(sessionUser?.id, data.entry);
        return { ok: true, entries };
    };
    const addSupplement = (event) => {
        event.preventDefault();
        const validation = runPythonCore("validateSupplement", {
            kind: supplementKind, amount: supplementAmount,
            date: today, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        });
        if (!validation.ok) {
            setMessage(validation.message);
            return;
        }
        const entry = validation.entry;
        const next = [...supplementDB.getAll(), entry];
        supplementDB.save(next);
        setSupplements(next);
        if (Number(entry.proteinGrams) > 0)
            void pushFoodLogToCloud(sessionUser?.id, entry);
        setSupplementAmount("");
        setMessage(`${entry.name} logged. Protein tracking uses label protein grams.`);
    };
    const addFood = (name, serving = "100 g") => {
        const result = runPythonCore("createFoodEntry", { name, quantity: serving, date: today, meal, dietType: diet });
        if (!result.ok) {
            setMessage(result.message);
            return;
        }
        const saved = saveEntry("add", { entry: result.entry });
        if (saved.ok) setMessage(result.message);
    };
    const handleSearchAdd = () => {
        const trimmedSearch = search.trim();
        if (!trimmedSearch)
            return;
        const parsed = runPythonCore("parseFoodSearch", { query: trimmedSearch });
        addFood(parsed.name, parsed.quantity);
        setSearch("");
    };
    const addManualFood = (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const name = String(form.get("custom-name") || "").trim();
        const quantity = String(form.get("custom-quantity") || "").trim();
        const result = runPythonCore("validateManualFood", {
            name, quantity, protein: form.get("custom-protein"), carbs: form.get("custom-carbs"),
            calories: form.get("custom-calories"), fat: form.get("custom-fat"), date: today,
            meal, dietType: diet,
        });
        if (!result.ok) {
            setMessage(result.message);
            return;
        }
        saveEntry("add", { entry: result.entry });
        event.currentTarget.reset();
        setMessage(`${name} added using your label values.`);
    };
    return (<main className="mx-auto max-w-3xl space-y-5 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header>
        <p className="text-[11px] uppercase tracking-[0.22em] text-primary font-semibold flex items-center gap-2"><Apple size={12}/> Fuel</p>
        <h1 className="text-2xl font-bold mt-1">Eat well. Keep it simple.</h1>
        <p className="text-sm text-muted-foreground mt-1">Familiar meals, enough water, and regular food are a strong start. You don’t need supplements or perfect tracking.</p>
      </header>

      <button onClick={() => navigate("/chat/diet-coach")} className="flex w-full items-center gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-left transition hover:border-primary/40">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle size={18}/></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Ask your nutrition coach</span><span className="mt-1 block text-xs text-muted-foreground">Ask about meals, protein, portions, or today’s food log. Suggestions follow your saved diet preference.</span></span>
        <ArrowRight size={16} className="shrink-0 text-muted-foreground"/>
      </button>

      <section className="rounded-2xl border border-primary/20 bg-card p-4 card-shadow">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Today · {profile?.dietType === "vegan" ? "Vegan" : profile?.dietType === "veg" ? "Vegetarian" : "Veg + non-veg options"}</p><p className="mt-1 text-lg font-bold">{mealTimesLogged} meal times logged</p></div>
          {!isYouth && <div className="text-right"><p className="text-[11px] text-muted-foreground">Total protein · food + powder</p><p className="text-base font-semibold text-primary">{Math.round(loggedProtein)} g</p><p className="text-[11px] text-muted-foreground">{proteinSupplementHint}</p></div>}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{eaten.length ? `${eaten.length} foods in your log. These are estimates; use the package or recipe when you need exact values.` : "Log a meal if it helps you. There’s no penalty for leaving the tracker empty."}</p>
        <div className="mt-4 rounded-xl border border-border bg-secondary/35 p-3" aria-label="Daily calorie progress">
          {calorieGoal && calorieProgress ? <>
            <div className="flex items-end justify-between gap-3"><div><p className="text-[11px] text-muted-foreground">Estimated calories logged</p><p className="mt-1 text-xl font-bold tabular-nums">{Math.round(totals.calories).toLocaleString()} <span className="text-xs font-medium text-muted-foreground">/ {calorieGoal.targetCalories.toLocaleString()} kcal</span></p></div><span className="shrink-0 rounded-full bg-background px-2.5 py-1 text-[11px] font-medium capitalize text-muted-foreground">{calorieGoal.label}</span></div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-background" role="progressbar" aria-label="Calories logged against daily estimate" aria-valuemin={0} aria-valuemax={calorieGoal.targetCalories} aria-valuenow={Math.min(Math.round(totals.calories), calorieGoal.targetCalories)}><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${calorieProgress.percent}%` }}/></div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{calorieProgress.over ? `${calorieProgress.over.toLocaleString()} kcal above this broad estimate so far.` : `${calorieProgress.remaining.toLocaleString()} kcal to this broad estimate.`} Goal setting: {calorieGoal.adjustment === 0 ? "estimated maintenance" : `${calorieGoal.adjustment > 0 ? "+" : "−"}${Math.abs(calorieGoal.adjustment)} kcal around estimated maintenance`}. This uses saved adult age, height, weight, and goal; actual needs vary. Device calorie burn does not change your food target.</p>
            {proteinTarget && <div className="mt-3 border-t border-border pt-3"><div className="flex justify-between text-[11px]"><span className="text-muted-foreground">Protein logged (food + label)</span><span className="font-medium tabular-nums">{Math.round(loggedProtein)} / {proteinTarget} g</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-background" role="progressbar" aria-label="Protein logged against optional tracker goal" aria-valuemin={0} aria-valuemax={proteinTarget} aria-valuenow={Math.min(Math.round(loggedProtein), proteinTarget)}><div className="h-full rounded-full bg-foreground transition-[width]" style={{ width: `${proteinProgressPercent}%` }}/></div><p className="mt-1.5 text-[11px] text-muted-foreground">Optional broad adult tracker estimate. Food entries and protein-label grams count; creatine does not.</p></div>}
            {carbTarget && <div className="mt-3 border-t border-border pt-3"><div className="flex justify-between text-[11px]"><span className="text-muted-foreground">Carbohydrates logged</span><span className="font-medium tabular-nums">{Math.round(totals.carbs)} / {carbTarget} g</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-background" role="progressbar" aria-label="Carbohydrates logged against estimated guide" aria-valuemin={0} aria-valuemax={carbTarget} aria-valuenow={Math.min(Math.round(totals.carbs), carbTarget)}><div className="h-full rounded-full bg-foreground/70 transition-[width]" style={{ width: `${carbProgressPercent}%` }}/></div><p className="mt-1.5 text-[11px] text-muted-foreground">Broad estimate from your calorie and protein guides{profile?.carbsGoal ? "; your saved carb goal is used" : ""}. Adjust in your profile if you have a preferred target.</p></div>}
          </> : <p className="text-[11px] leading-relaxed text-muted-foreground">{isYouth ? "Calorie targets are hidden for users under 18. Focus on regular meals and enjoyable movement." : targetBlockReason || "Add valid adult height and weight in your profile to see an optional broad calorie estimate. This tracker can still log food without a target."}</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-secondary/35 p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Dumbbell size={15} className="text-primary"/>A simple meal around training</h2>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Pair a familiar energy food—rice, roti, bread, or oats—with a protein you enjoy—{trainingProteinExamples}—and add fruit or vegetables when available. Drink water to thirst.</p>
        <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Droplets size={11}/> No special pre-workout product is needed.</p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Camera size={15}/> Photo-assisted food logging</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Choose a meal photo, then confirm the food and portion before logging. This offline build does not have a vision model, so it will not guess ingredients or nutrition from the image.</p>
        <label className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-secondary px-3 text-xs font-medium"><Camera size={14}/> Choose or take photo<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={event => {
            const file = event.target.files?.[0];
            if (!file)
                return;
            if (!file.type.startsWith("image/")) {
                setMessage("Choose an image file.");
                return;
            }
            if (file.size > 8 * 1024 * 1024) {
                setMessage("Choose a photo under 8 MB.");
                return;
            }
            const reader = new FileReader();
            reader.onload = () => setFoodPhoto(typeof reader.result === "string" ? reader.result : null);
            reader.readAsDataURL(file);
        }}/></label>
        {foodPhoto && <div className="mt-3 flex items-center gap-3"><img src={foodPhoto} alt="Selected meal for manual food identification" className="h-20 w-20 rounded-xl object-cover"/><div className="text-[11px] text-muted-foreground">Photo stays on this device and is not sent to the text-only GymTrainerAi. Search for the food below and confirm its serving to log estimated calories, protein, and carbs.</div><button type="button" onClick={() => setFoodPhoto(null)} aria-label="Remove selected food photo" className="rounded-lg p-2"><X size={14}/></button></div>}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 space-y-4">
        <div className="flex items-center justify-between"><div><h2 className="text-base font-semibold">Log a food</h2><p className="text-[11px] text-muted-foreground">Only foods that fit your saved diet are shown.</p></div><div className="flex rounded-lg bg-secondary p-1"><button onClick={() => { setUnit("metric"); localStorage.setItem("measurement_system", "metric"); }} className={`px-2 py-1 text-[11px] rounded ${unit === "metric" ? "bg-card text-foreground" : "text-muted-foreground"}`}>Metric</button><button onClick={() => { setUnit("imperial"); localStorage.setItem("measurement_system", "imperial"); }} className={`px-2 py-1 text-[11px] rounded ${unit === "imperial" ? "bg-card text-foreground" : "text-muted-foreground"}`}>Imperial</button></div></div>
        <div className="flex gap-2">
          <label className="flex flex-1 items-center gap-2 rounded-xl bg-secondary px-3">
            <Search size={15} className="text-muted-foreground"/>
            <input value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => event.key === "Enter" && handleSearchAdd()} placeholder="Search or log: '120g paneer', '80g chana'…" className="w-full bg-transparent py-2.5 text-sm outline-none"/>
          </label>
          <button type="button" onClick={handleSearchAdd} disabled={!search.trim()} aria-label="Log food from search" className="rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50 disabled:cursor-not-allowed">
            Add
          </button>
          <select value={meal} onChange={event => setMeal(event.target.value)} aria-label="Meal" className="rounded-xl bg-secondary px-2 text-xs">
            <option>Breakfast</option>
            <option>Lunch</option>
            <option>Dinner</option>
            <option>Snack</option>
          </select>
        </div>
        {message && <p role="status" className="text-xs text-primary">{message}</p>}

        {/* Supplement tracking uses the package label; it never recommends a dose. */}
        {!isAdult ? <section className="rounded-2xl border border-border bg-card p-4"><h2 className="text-sm font-semibold">Supplements</h2><p className="mt-2 text-xs leading-relaxed text-muted-foreground">Supplement tracking is available only for adult profiles. {isYouth ? "For teens, focus on regular food and ask a parent or qualified health professional about supplements." : "Complete your profile to see age-appropriate options."}</p></section> : <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div><h2 className="text-sm font-semibold">Supplement log · optional</h2><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Enter grams you actually used. For protein, use the label’s protein grams for that portion—not powder weight. This does not count supplement calories; log those from the label separately if you track calories. Creatine is separate and never adds protein.</p></div>
          <form onSubmit={addSupplement} className="grid grid-cols-[1fr_120px_auto] items-end gap-2">
            <label className="text-[11px] text-muted-foreground">Product type<select value={supplementKind} onChange={event => setSupplementKind(event.target.value)} className="mt-1 w-full rounded-lg bg-secondary px-2 py-2 text-xs text-foreground"><option value="protein">Protein powder</option><option value="creatine">Creatine</option></select></label>
            <label className="text-[11px] text-muted-foreground">{supplementKind === "protein" ? "Protein on label · g" : "Creatine amount · g"}<input required type="number" min="0.1" max="100" step="0.1" value={supplementAmount} onChange={event => setSupplementAmount(event.target.value)} placeholder={supplementKind === "protein" ? "e.g. 24 g" : "from label"} className="mt-1 w-full rounded-lg bg-secondary px-2 py-2 text-xs text-foreground"/></label>
            <button className="min-h-9 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">Log</button>
          </form>
          {todaySupplements.length > 0 && <div className="space-y-1 border-t border-border pt-2">{todaySupplements.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px]"><span className={item.taken ? "text-foreground" : "text-muted-foreground line-through"}>{item.name} · {item.dosage}</span><div className="flex items-center gap-1">{item.category === "protein" && item.taken && !item.proteinGrams && <button type="button" onClick={() => {
                            const raw = window.prompt("Enter protein grams from the product label for this serving:");
                            if (raw === null)
                                return;
                            const grams = Number(raw);
                            if (!Number.isFinite(grams) || grams <= 0 || grams > 100) {
                                setMessage("Enter a label value between 0.1 and 100 g.");
                                return;
                            }
                            const next = supplementDB.getAll().map(saved => saved.id === item.id ? { ...saved, proteinGrams: grams, dosage: `${grams} g protein (label)` } : saved);
                            supplementDB.save(next);
                            setSupplements(next);
                            setMessage(`${grams} g protein added from the label. Your total and bar updated.`);
                        }} className="rounded-md border border-border px-2 py-1 text-primary">Add label grams</button>}<button type="button" onClick={() => { const next = supplementDB.toggle(item.id); setSupplements(next); }} className="rounded-md bg-secondary px-2 py-1 text-muted-foreground">{item.taken ? "Undo" : "Restore"}</button></div></div>)}</div>}
        </section>}
        <div className="space-y-2 pr-1">
          {visibleFoods.map(food => {
            const baseServing = String(food.serving || food.unit || "1 serving");
            const is100g = baseServing.startsWith("100");
            const serving = unit === "imperial" && is100g ? "3.5 oz" : baseServing;
            const portion = unit === "imperial" && is100g ? "per 3.5 oz (100 g)" : (food.servingBasis || `per ${baseServing}`);
            const nutrition = runPythonCore("detectFoodNutrition", { name: food.name, quantity: serving });
            const diets = Array.isArray(food.diet) ? food.diet.join(", ") : "all diets";
            return <div key={food.name} className="flex items-center gap-3 rounded-xl bg-secondary/40 p-3"><div className="min-w-0 flex-1"><p className="text-xs font-semibold capitalize">{food.name}</p><p className="text-[11px] text-muted-foreground mt-1">{portion} · ~{nutrition.protein} g protein · ~{nutrition.calories} kcal</p><p className="text-[11px] text-muted-foreground/80 mt-0.5">Suitable for: {diets} · estimate</p></div><button onClick={() => addFood(food.name, serving)} aria-label={`Log ${food.name}`} className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Check size={15}/></button></div>;
        })}
          {filteredFoods.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">No food found. Add its package or recipe values below.</p>}
        </div>
        {!search.trim() && filteredFoods.length > 8 && <button onClick={() => setShowAllFoods(!showAllFoods)} className="w-full rounded-lg bg-secondary px-3 py-2 text-xs font-medium text-muted-foreground">{showAllFoods ? "Show fewer foods" : `Browse all ${filteredFoods.length} compatible foods`}</button>}
        <p className="text-[11px] text-muted-foreground leading-relaxed">Nutrition varies by brand, cooking method, and recipe. Values are reference estimates; use your label for exact portions. Indian reference tables: <a className="text-primary underline" href="https://nin.res.in/ebooks/IFCT2017_16122024.pdf" target="_blank" rel="noreferrer">ICMR-NIN IFCT</a>. Other items: <a className="text-primary underline" href="https://fdc.nal.usda.gov/" target="_blank" rel="noreferrer">USDA FoodData Central</a>.</p>
      </section>

    <details className="rounded-2xl border border-border bg-card p-4">
    <summary className="cursor-pointer text-sm font-semibold">Add food from a label or recipe</summary><form onSubmit={addManualFood} className="mt-4 grid grid-cols-2 gap-2"><input name="custom-name" required maxLength={80} placeholder="Food name" className="col-span-2 rounded-lg bg-secondary px-3 py-2 text-xs"/><input name="custom-quantity" required placeholder="Portion, e.g. 1 bowl" className="col-span-2 rounded-lg bg-secondary px-3 py-2 text-xs"/>{[["custom-calories", "Calories (kcal)"], ["custom-protein", "Protein (g)"], ["custom-carbs", "Carbs (g)"], ["custom-fat", "Fat (g)"]].map(([name, label]) => <label key={name} className="text-[11px] text-muted-foreground">{label}<input name={name} type="number" min="0" step="0.1" required className="mt-1 w-full rounded-lg bg-secondary px-3 py-2 text-xs text-foreground"/></label>)}<button className="col-span-2 rounded-xl bg-primary py-2.5 text-xs font-semibold text-primary-foreground">Log label values</button></form></details>

    <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
    <button onClick={() => setShowMealIdeas(!showMealIdeas)} className="flex w-full items-center justify-between text-left">
    <span><span className="flex items-center gap-2 text-base font-semibold"><Utensils size={16} className="text-xp"/>Simple meal ideas</span><span className="mt-1 block text-[11px] text-muted-foreground">Flexible examples using your diet preference.</span></span><ChevronDown size={16} className={`text-muted-foreground transition ${showMealIdeas ? "rotate-180" : ""}`}/></button>{showMealIdeas && <div className="space-y-2">{compatibleMeals.slice(0, 4).map(template => <details key={template.id} className="rounded-xl bg-secondary/40 p-3"><summary className="cursor-pointer flex items-center justify-between text-xs font-semibold">{template.name}<span className="text-[11px] font-normal text-muted-foreground">{template.region}</span></summary><div className="mt-2 space-y-1">{template.meals.map(item => <p key={item} className="text-[11px] leading-relaxed text-muted-foreground">{item}</p>)}<p className="pt-1 text-[11px] text-muted-foreground">{template.note}</p></div></details>)}</div>}</section>

    <section className="rounded-2xl border border-border bg-card p-4 space-y-3"><h2 className="text-sm font-semibold">
Today’s food log</h2>{todayFoods.length === 0 ? <p className="py-4 text-center text-xs text-muted-foreground">
Nothing logged yet. Pick a food above if you want to keep track.</p> : todayFoods.map(food => <div key={food.id} className="flex items-center gap-2 border-b border-border pb-2 last:border-0"><button onClick={() => saveEntry("update", { id: food.id, updates: { checked: !food.checked } })} aria-label={food.checked ? `Uncheck ${food.name}` : `Check ${food.name}`} className={`grid h-7 w-7 place-items-center rounded-md ${food.checked ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"}`}>{food.checked ? <Check size={14}/> : <ChevronDown size={14}/>}</button><div className="min-w-0 flex-1"><p className={`text-xs ${food.checked ? "font-medium" : "text-muted-foreground line-through"}`}>{food.name} · {food.quantity}</p><p className="text-[11px] text-muted-foreground">{food.meal || "Snack"} · {food.protein} g protein</p></div><button onClick={() => saveEntry("remove", { id: food.id })} aria-label={`Remove ${food.name}`} className="p-2 text-muted-foreground hover:text-destructive"><X size={14}/></button></div>)}</section>
    </main>);
};
export default Nutrition;
