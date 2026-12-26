"""Application policies shared by the Python core and the browser UI.

React owns transient form and navigation state. Validation, calculations,
normalization, personal summaries and workout/nutrition decisions belong here.
"""

from __future__ import annotations

from datetime import datetime
import math
import re
import uuid
from typing import Any


ADULT_GOALS = [
    "Learn gym basics", "Build strength", "Build muscle", "Gain weight gradually",
    "Maintain weight", "Train for fitness or fun", "Lose weight gradually",
]
YOUTH_GOALS = ["Learn to move safely", "Build healthy routines", "Improve general fitness"]
DIET_OPTIONS = [
    {"value": "veg", "label": "Vegetarian"},
    {"value": "nonveg", "label": "I eat both"},
    {"value": "vegan", "label": "Vegan"},
]
WEEKDAYS = [
    {"index": 1, "short": "Mon", "name": "Monday"},
    {"index": 2, "short": "Tue", "name": "Tuesday"},
    {"index": 3, "short": "Wed", "name": "Wednesday"},
    {"index": 4, "short": "Thu", "name": "Thursday"},
    {"index": 5, "short": "Fri", "name": "Friday"},
    {"index": 6, "short": "Sat", "name": "Saturday"},
    {"index": 0, "short": "Sun", "name": "Sunday"},
]


def _number(value: Any, default: float = 0) -> float:
    try:
        result = float(value)
        return result if math.isfinite(result) else default
    except (TypeError, ValueError):
        return default


def _round(value: float) -> int:
    return math.floor(value + 0.5)


def local_date_key(parts: dict[str, Any]) -> str:
    """Format date parts supplied by the browser without doing app logic there."""
    year, month, day = (int(_number(parts.get(key), 0)) for key in ("year", "month", "day"))
    try:
        return datetime(year, month, day).date().isoformat()
    except ValueError:
        return datetime.now().astimezone().date().isoformat()


def onboarding_options(age: Any) -> dict[str, Any]:
    band = "child" if _number(age, 18) < 13 else "teen" if _number(age, 18) < 18 else "adult"
    return {"ageBand": band, "isYouth": band != "adult", "isChild": band == "child",
            "goals": YOUTH_GOALS if band != "adult" else ADULT_GOALS, "diets": DIET_OPTIONS,
            "goalModes": ["maintain", "gain", "loss"]}


def validate_onboarding(args: dict[str, Any]) -> dict[str, Any]:
    name = str(args.get("name", "")).strip()
    age = _number(args.get("age"), -1)
    if not name or not 5 <= age <= 100:
        return {"ok": False, "message": "Enter your name and an age from 5 to 100."}
    band = "child" if age < 13 else "teen" if age < 18 else "adult"
    if band == "child" and args.get("guardianConfirmed") is not True:
        return {"ok": False, "message": "A parent or guardian needs to help set up this local profile."}
    height_raw, weight_raw = str(args.get("height", "")).strip(), str(args.get("weight", "")).strip()
    height, weight = _number(height_raw, -1), _number(weight_raw, -1)
    if band == "adult" and height_raw and not 120 <= height <= 230:
        return {"ok": False, "message": "Height must be between 120 and 230 cm, or leave it blank."}
    if band == "adult" and weight_raw and not 30 <= weight <= 350:
        return {"ok": False, "message": "Weight must be between 30 and 350 kg, or leave it blank."}
    goal = str(args.get("goal") or (YOUTH_GOALS[0] if band != "adult" else ADULT_GOALS[0]))
    if band != "adult" and goal not in YOUTH_GOALS:
        goal = YOUTH_GOALS[0]
    if band == "adult" and goal not in ADULT_GOALS:
        goal = ADULT_GOALS[0]
    goal_mode = "gain" if re.search(r"gain|muscle", goal, re.I) else "loss" if re.search(r"lose", goal, re.I) else "maintain"
    diet = args.get("dietType") if args.get("dietType") in {"veg", "nonveg", "vegan"} else "nonveg"
    raw_gender = str(args.get("gender") or "").strip().lower()
    gender = raw_gender if raw_gender in {"female", "male", "other"} else None
    return {"ok": True, "message": "", "profile": {
        "name": name[:60], "age": int(age), "gender": gender or "Prefer not to say",
        "height": height if band == "adult" and height_raw else 0,
        "weight": weight if band == "adult" and weight_raw else 0,
        "goal": goal, "goalMode": goal_mode, "activityLevel": "Beginner", "dietType": diet,
        "proteinGoal": 0, "carbsGoal": 0, "mealsPerDay": 3,
    }}


def normalize_profile_goal(args: dict[str, Any]) -> str:
    goal, age = str(args.get("goal") or ""), args.get("age")
    options = YOUTH_GOALS if age is not None and _number(age) < 18 else ADULT_GOALS
    if goal in options:
        return goal
    aliases = {
        "Muscle Gain": "Build muscle", "Fat Loss": "Lose weight gradually", "Maintain": "Maintain weight",
        "Self Improvement": "Train for fitness or fun", "Improve general fitness": "Train for fitness or fun",
        "Bulk": "Gain weight gradually", "Lose Weight": "Lose weight gradually",
    }
    goal = aliases.get(goal, goal)
    return goal if goal in options else options[0]


def profile_goal_mode(args: dict[str, Any]) -> str:
    requested = args.get("goalMode")
    if requested in {"gain", "loss", "maintain"}:
        return requested
    goal = str(args.get("goal") or "").lower()
    if re.search(r"fat loss|weight loss|lose weight|cut", goal):
        return "loss"
    if re.search(r"build muscle|muscle gain|gain weight|weight gain|bulk", goal):
        return "gain"
    return "maintain"


def _diet_compatible(food: dict[str, Any], diet: str) -> bool:
    if not isinstance(food, dict):
        return False
    allowed = food.get("diet", [])
    if diet == "vegan":
        return "vegan" in allowed
    if diet == "veg":
        return bool({"veg", "vegan"} & set(allowed))
    return True


def nutrition_summary(args: dict[str, Any]) -> dict[str, Any]:
    from levelup_core.client_runtime import calorie_block_reason, calorie_goal, calorie_progress, protein_goal

    profile, day = args.get("profile") or {}, str(args.get("date") or "")
    diet = args.get("dietType") or profile.get("dietType") or "nonveg"
    foods = args.get("foods") if isinstance(args.get("foods"), list) else []
    today_foods = [item for item in foods if str(item.get("date", ""))[:10] == day]
    eaten = [item for item in today_foods if item.get("checked") is True]
    totals = {key: sum(max(0, _number(item.get(key))) for item in eaten) for key in ("calories", "protein", "carbs", "fat")}
    supplements = args.get("supplements") if isinstance(args.get("supplements"), list) else []
    today_supplements = [item for item in supplements if str(item.get("date", ""))[:10] == day]
    allowed_supplements = [item for item in today_supplements if item.get("taken") is True] if _number(profile.get("age")) >= 18 else []
    supplement_totals = {
        "proteinGrams": round(sum(max(0, _number(item.get("proteinGrams"))) for item in allowed_supplements if item.get("category") == "protein"), 2),
        "creatineGrams": round(sum(max(0, _number(item.get("creatineGrams"))) for item in allowed_supplements if item.get("category") == "creatine"), 2),
    }
    calorie_target = calorie_goal(profile, args.get("goalMode"))
    protein_target = protein_goal(profile)
    blocked = calorie_block_reason(profile, args.get("goalMode"))
    saved_carbs = _number(profile.get("carbsGoal"))
    if 50 <= saved_carbs <= 700:
        carbs_target = saved_carbs
    elif blocked or not calorie_target or not protein_target:
        # Never invent a minimum carb target when the profile is incomplete or
        # a calorie estimate is intentionally withheld (for example, a minor).
        carbs_target = None
    else:
        carbs_target = max(0, _round((calorie_target["targetCalories"] - protein_target * 4 - calorie_target["targetCalories"] * .3) / 4))
    raw_catalog = args.get("foodCatalog", [])
    if isinstance(raw_catalog, dict):
        from levelup_core.services.food_db import _serving
        catalog = []
        for key, values in raw_catalog.items():
            if not isinstance(values, dict):
                continue
            serving, serving_basis = _serving(values)
            catalog.append({
                **values,
                "name": values.get("name") or str(key).replace("_", " ").title(),
                "serving": values.get("serving") or serving,
                "servingBasis": values.get("servingBasis") or serving_basis,
                "diet": list(values.get("diet") or []),
            })
    elif isinstance(raw_catalog, list):
        catalog = [food for food in raw_catalog if isinstance(food, dict)]
    else:
        catalog = []
    query = str(args.get("search", "")).strip().lower()
    visible = [food for food in catalog if _diet_compatible(food, diet) and query in str(food.get("name", "")).lower()]
    templates = [item for item in args.get("mealTemplates", []) if _diet_compatible(item, diet)]
    protein_logged = totals["protein"] + supplement_totals["proteinGrams"]
    return {
        "todayFoods": today_foods, "eatenFoods": eaten, "totals": totals,
        "mealTimesLogged": len({str(item.get("meal") or "Snack") for item in eaten}),
        "supplements": today_supplements, "supplementTotals": supplement_totals,
        "loggedProtein": protein_logged, "proteinTarget": protein_target,
        "calorieGoal": calorie_target,
        "calorieProgress": calorie_progress(totals["calories"], calorie_target["targetCalories"]) if calorie_target else None,
        "targetBlockReason": blocked,
        "carbTarget": carbs_target,
        "proteinProgressPercent": min(100, round(protein_logged / protein_target * 100)) if protein_target else 0,
        "carbProgressPercent": min(100, round(totals["carbs"] / carbs_target * 100)) if carbs_target else 0,
        "filteredFoods": visible[:1000 if query or args.get("showAllFoods") else 8],
        "compatibleMeals": templates,
        "trainingProteinExamples": {"vegan": "dal, tofu, soya chunks, or beans", "veg": "dal, paneer, tofu, or yogurt", "nonveg": "dal, paneer, tofu, eggs, chicken, or fish"}.get(diet, "dal, paneer, tofu, eggs, chicken, or fish"),
    }


def validate_manual_food(args: dict[str, Any]) -> dict[str, Any]:
    from levelup_core.client_runtime import _FOOD_CATALOG, _match_food, food_compatible
    name, quantity = str(args.get("name", "")).strip(), str(args.get("quantity", "")).strip()
    values = {key: _number(args.get(key), -1) for key in ("protein", "carbs", "calories", "fat")}
    if not name or not quantity or any(value < 0 for value in values.values()):
        return {"ok": False, "message": "Enter a food name, portion, and non-negative label values."}
    known = _match_food(name, _FOOD_CATALOG)
    diet = args.get("dietType", "nonveg")
    if known and not food_compatible(_FOOD_CATALOG[known].get("diet", []), diet):
        return {"ok": False, "message": f"That food doesn’t match your {diet} setting."}
    return {"ok": True, "entry": {
        "id": str(uuid.uuid4()), "name": name[:100], "quantity": quantity[:80], **values,
        "date": args.get("date"), "meal": args.get("meal", "Breakfast"), "checked": True, "manualOverride": True,
    }}


def create_food_entry(args: dict[str, Any]) -> dict[str, Any]:
    from levelup_core.client_runtime import _match_food, _FOOD_CATALOG, detect_food_nutrition, food_compatible

    name, quantity, diet = str(args.get("name", "")).strip(), str(args.get("quantity", "100 g")), args.get("dietType", "nonveg")
    key = _match_food(name, _FOOD_CATALOG)
    if key and not food_compatible(_FOOD_CATALOG[key].get("diet", []), diet):
        return {"ok": False, "message": f"That food doesn’t match your {diet} setting. Change your diet preference in your profile if this is incorrect."}
    nutrition = detect_food_nutrition(name, quantity, _FOOD_CATALOG)
    if not nutrition.get("detected"):
        return {"ok": False, "message": "We don’t have a reliable estimate for this item yet. Add the nutrition from its label below."}
    return {"ok": True, "message": f"{name} added to {str(args.get('meal', 'Breakfast')).lower()}.", "entry": {
        "id": str(uuid.uuid4()), "name": name, "quantity": quantity,
        "protein": nutrition["protein"], "carbs": nutrition["carbs"], "calories": nutrition["calories"], "fat": nutrition["fat"],
        "date": args.get("date"), "meal": args.get("meal", "Breakfast"), "checked": True,
    }}


def parse_food_search(args: dict[str, Any]) -> dict[str, str]:
    text = str(args.get("query", "")).strip()
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(g|kg|oz|lb)\s+(.+)", text, re.I)
    if not match:
        return {"name": text, "quantity": "100g"}
    amount, unit, name = match.groups()
    return {"name": name.strip(), "quantity": f"{amount}{unit.lower()}"}


def update_food_log(args: dict[str, Any]) -> dict[str, Any]:
    """Apply a validated food-log mutation in the Python-owned local store."""
    import json
    from levelup_core.client_runtime import _get_nutrition_entries
    from levelup_core.services.local_database import STORE

    entries = _get_nutrition_entries()
    action = args.get("action")
    entry = args.get("entry") if isinstance(args.get("entry"), dict) else {}
    if action == "add":
        if not entry.get("id") or any(str(item.get("id")) == str(entry.get("id")) for item in entries):
            return {"ok": False, "message": "This food entry could not be added."}
        entries.append(entry)
    elif action == "update":
        found = False
        for item in entries:
            if str(item.get("id")) != str(args.get("id")):
                continue
            changes = args.get("updates") or {}
            if "checked" in changes and isinstance(changes["checked"], bool):
                item["checked"] = changes["checked"]
            found = True
            break
        if not found:
            return {"ok": False, "message": "Food entry no longer exists."}
    elif action == "remove":
        entries = [item for item in entries if str(item.get("id")) != str(args.get("id"))]
    else:
        return {"ok": False, "message": "Unsupported food-log operation."}
    STORE.set("nutrition_foods", json.dumps(entries, separators=(",", ":")))
    return {"ok": True, "entries": entries}


def validate_supplement(args: dict[str, Any]) -> dict[str, Any]:
    kind = args.get("kind") if args.get("kind") in {"protein", "creatine"} else "protein"
    amount = _number(args.get("amount"), -1)
    if not math.isfinite(amount) or not .1 <= amount <= 100:
        return {"ok": False, "message": "Enter the amount shown on the product label (0.1–100 g)."}
    name = "Protein supplement" if kind == "protein" else "Creatine"
    entry = {"id": f"{kind}-{args.get('date')}-{uuid.uuid4()}", "name": name,
             "dosage": f"{amount:g} g {kind}", "time": args.get("time", ""),
             "taken": True, "date": args.get("date"), "category": kind}
    entry["proteinGrams" if kind == "protein" else "creatineGrams"] = amount
    return {"ok": True, "entry": entry, "message": f"{name} logged. Protein tracking uses label protein grams."}


def dashboard_summary(args: dict[str, Any]) -> dict[str, Any]:
    from levelup_core.client_runtime import calorie_goal, calorie_block_reason, protein_goal, supplement_totals, workout_history

    profile, today = args.get("profile") or {}, str(args.get("date", ""))
    foods = args.get("foods", [])
    meals = [item for item in foods if str(item.get("date", ""))[:10] == today and item.get("checked") is True]
    macros = {key: sum(_number(item.get(key)) for item in meals) for key in ("calories", "protein", "carbs")}
    supplements = supplement_totals(args.get("supplements", []), today) if _number(profile.get("age")) >= 18 else {"proteinGrams": 0, "creatineGrams": 0}
    history = workout_history(args.get("workouts", []))
    now = str(args.get("now", ""))
    current = datetime.fromisoformat(now.replace("Z", "+00:00")) if now else datetime.now().astimezone()
    seven_days = [item for item in history if _parse_date(item.get("date"), current)]
    seven_days = [item for item in seven_days if 0 <= (current - _parse_date(item.get("date"), current)).total_seconds() <= 7 * 86400]
    last = history[-1] if history else None
    calorie_target = calorie_goal(profile)
    protein_target = protein_goal(profile)
    blocked = calorie_block_reason(profile)
    carb_saved = _number(profile.get("carbsGoal"))
    if 50 <= carb_saved <= 700:
        carb_target = carb_saved
    elif blocked or not calorie_target or not protein_target:
        carb_target = None
    else:
        carb_target = max(0, _round((calorie_target["targetCalories"] - protein_target * 4 - calorie_target["targetCalories"] * .3) / 4))
    return {"todayMeals": meals, "mealTimesLogged": len({str(item.get("meal") or "Snack") for item in meals}),
            "foodMacros": macros, "supplementTotals": supplements,
            "proteinLogged": macros["protein"] + supplements["proteinGrams"], "proteinTarget": protein_target,
            "calorieGoal": calorie_target, "calorieBlocked": blocked,
            "carbTarget": carb_target,
            "proteinProgressPercent": min(100, round((macros["protein"] + supplements["proteinGrams"]) / protein_target * 100)) if protein_target else 0,
            "carbProgressPercent": min(100, round(macros["carbs"] / carb_target * 100)) if carb_target else 0,
            "workoutsThisWeek": len(seven_days), "lastWorkout": last}


def _parse_date(value: Any, reference: datetime) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=reference.tzinfo)
        return parsed
    except (ValueError, OverflowError):
        return None


def validate_measurements(args: dict[str, Any]) -> dict[str, Any]:
    weight, height = _number(args.get("weight"), -1), _number(args.get("height"), -1)
    if not 30 <= weight <= 350 or not 120 <= height <= 230:
        return {"ok": False, "message": "Enter weight from 30–350 kg and height from 120–230 cm."}
    return {"ok": True, "weight": weight, "height": height}


def normalize_workouts(args: dict[str, Any]) -> list[dict[str, Any]]:
    exercises = args.get("exerciseCatalog", [])
    preferred_mode = args.get("preferredMode", "gym")
    result = []
    for raw in args.get("workouts", []) if isinstance(args.get("workouts"), list) else []:
        if not isinstance(raw, dict):
            continue
        day_type = "other" if raw.get("dayType") == "rest" else raw.get("dayType", "full_body")
        movements = []
        for exercise in raw.get("exercises", []) if isinstance(raw.get("exercises"), list) else []:
            item = dict(exercise)
            if raw.get("type") == "Cardio":
                item["durationMinutes"] = item.get("durationMinutes") or item.get("reps", 0)
                item["reps"] = 0
            movements.append(item)
        mode = raw.get("mode")
        if not mode:
            known = [next((entry for entry in exercises if str(entry.get("name", "")).lower() == str(item.get("name", "")).lower()), None) for item in movements]
            if any(entry and entry.get("equipment") not in {"bodyweight", "none"} for entry in known):
                mode = "gym"
            elif known and all(known):
                mode = "home"
            else:
                mode = preferred_mode
        result.append({**raw, "exercises": movements, "mode": mode, "dayType": day_type})
    return result


def prepare_workout_save(args: dict[str, Any]) -> dict[str, Any]:
    name = str(args.get("name", "")).strip()
    exercises = args.get("exercises") if isinstance(args.get("exercises"), list) else []
    if not name:
        return {"ok": False, "message": "Add a name for this workout."}
    if not exercises or any(not str(item.get("name", "")).strip() for item in exercises):
        return {"ok": False, "message": "Add at least one named exercise or remove the blank exercise row."}
    cardio = args.get("type") == "Cardio"
    result = []
    for item in exercises:
        def bounded(key: str, minimum: int, maximum: int, fallback: Any = None) -> int:
            value = _number(item.get(key, fallback), minimum)
            return int(max(minimum, min(maximum, value)))
        movement = {**item, "name": str(item.get("name", "")).strip(),
                    "sets": bounded("sets", 1, 20), "reps": 0 if cardio else bounded("reps", 1, 100),
                    "rest": bounded("rest", 15, 600), "completed": 0}
        if cardio:
            movement["durationMinutes"] = bounded("durationMinutes", 1, 100, item.get("reps", 1))
        else:
            movement.pop("durationMinutes", None)
        result.append(movement)
    workout = {"id": str(args.get("id") or uuid.uuid4()), "name": name[:100], "type": "Cardio" if cardio else "Strength",
               "difficulty": max(1, min(3, int(_number(args.get("difficulty"), 2)))),
               "mode": "home" if args.get("mode") == "home" else "gym",
               "dayType": args.get("dayType") or "full_body", "exercises": result, "completed": False}
    return {"ok": True, "workout": workout}


def manual_activity(args: dict[str, Any]) -> dict[str, Any]:
    limits = {"steps": 200000, "activeMinutes": 1440, "sleepHours": 24, "activeCaloriesKcal": 10000}
    data = args.get("values", {})
    values: dict[str, float] = {}
    for key, raw in data.items():
        if raw in (None, ""):
            continue
        value = _number(raw, float("nan"))
        if not math.isfinite(value) or value < 0 or key in limits and value > limits[key]:
            return {"ok": False, "message": "Enter valid daily totals; sleep must be 0–24 hours and active calories up to 10,000 kcal."}
        values[key] = value
    return {"ok": True, "values": values}


def _persona_data() -> list[dict[str, Any]]:
    return [
        {"id": "quick-buddy", "name": "Personal Trainer", "tagline": "Beginner-friendly gym and food guidance", "greetings": ["Welcome back. What would make the gym feel easier today? 👋", "Let’s keep your next step simple. 💪", "Need help with a workout, an exercise, or food? 🏋️", "You can ask me anything about getting started. ⚡"], "closers": ["Keep it comfortable and build up gradually. 🌱", "A good session is one you can recover from. 🤝", "One steady step at a time. 💪"], "suggestions": ["What should I do at the gym today?", "How do I use a lat pulldown?", "What should I eat before training?", "How do I choose a starting weight?"], "bias": "general"},
        {"id": "bulk-coach", "name": "Bulk Coach", "tagline": "Mass gain • Surplus • Heavy lifts", "greetings": ["Time to grow 💪", "Eat. Lift. Sleep. Repeat 🏋️", "Let's build steadily", "Surplus mode: ON 🔥"], "closers": ["Progressive overload = progressive results 📈", "Keep the plan sustainable 💪"], "suggestions": ["Best mass gain plan", "How much surplus?", "Top compound lifts", "Pre-workout meal"], "bias": "bulk"},
        {"id": "cut-coach", "name": "Cut Coach", "tagline": "Fat loss • Deficit • Lean physique", "greetings": ["Let's keep the plan steady 🎯", "Small steps add up 🔥", "Ready for a useful next step ⚖️"], "closers": ["Stay consistent and recover well", "Choose a sustainable pace"], "suggestions": ["How to lose fat safely?", "Cardio plan", "High-protein meals", "How do I stay consistent?"], "bias": "cut"},
        {"id": "diet-coach", "name": "Diet Coach", "tagline": "Macros • Meals • Hydration", "greetings": ["Let's plan your fuel ✨", "What did you eat today? 🥗", "Need a meal idea? 🍎"], "closers": ["Fuel smart and keep it practical ✨", "Include foods you enjoy 🍽️"], "suggestions": ["Build my meal plan", "High protein veg foods", "Pre-workout meal", "Best hydration routine"], "bias": "diet"},
        {"id": "study-coach", "name": "Study & Career Coach", "tagline": "Focus • Skills • Next steps", "greetings": ["One clear step at a time 📚", "Let's make the next step doable ✨"], "closers": ["Progress is built one practice session at a time.", "Your next small step is enough for today."], "suggestions": ["Help me focus for 20 minutes", "I keep procrastinating", "Make a study plan", "What skill should I practice?", "I have an exam soon", "Help me plan my week"], "bias": "study"},
        {"id": "money-coach", "name": "Money Habits Coach", "tagline": "Plan • Save • Spend mindfully", "greetings": ["Let's make money feel clearer 💎", "Small money habits add up 📊", "No judgment—just a useful next step 🌱"], "closers": ["Small, steady choices matter.", "A simple plan is a good place to start."], "suggestions": ["Help me make a simple budget", "How can I save regularly?", "Needs vs wants", "I impulse spend", "Review my money habit", "Teach me about saving"], "bias": "money"},
        {"id": "connection-coach", "name": "Connection Coach", "tagline": "Listen • Communicate • Care", "greetings": ["Let's lead with care 🤝", "Good conversations start with listening 💬", "Connection grows through small acts 🌱"], "closers": ["Kindness and clear boundaries can go together.", "One honest, respectful step is enough."], "suggestions": ["How can I be a better listener?", "Help me reach out to a friend", "I had an argument", "How do I set a boundary?", "I feel left out", "Show appreciation"], "bias": "relationships"},
        {"id": "mindset-coach", "name": "Mindset Coach", "tagline": "Reflect • Reset • Keep going", "greetings": ["Let's take this one step at a time 🧠", "You don't have to solve everything right now 🌤️", "A reset is always available ✨"], "closers": ["A hard moment does not define your whole story.", "Be as patient with yourself as you would be with a friend."], "suggestions": ["I feel overwhelmed", "Help me reflect on today", "I need a confidence boost", "I made a mistake", "How can I rest without guilt?", "Help me build a calm routine"], "bias": "mindset"},
    ]
