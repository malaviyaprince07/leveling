"""Offline coach logic - Python equivalent of aiPlanEngine.ts core business logic."""

from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
from dataclasses import dataclass

from levelup_core.models.user import UserProfile, UserState, ChatMessage
from levelup_core.services.nutrition import get_daily_calorie_goal, get_protein_goal, calculate_macros
from levelup_core.services.training import get_training_days, get_training_mode, get_weekday_name
from levelup_core.services.exercise_db import get_exercise_by_name, get_all_exercises


# Safety disclaimer constant
SAFETY_DISCLAIMER = (
    "I'm an AI fitness companion, not a licensed professional. "
    "My responses are general information based on your logged data. "
    "Consult a qualified healthcare provider, registered dietitian, or certified trainer before making "
    "significant changes to your exercise, nutrition, or supplement routine."
)


@dataclass
class CoachContext:
    """Context for generating coach responses."""
    profile: Optional[UserProfile]
    state: UserState
    persona: str
    conversation: List[ChatMessage]
    activity_context: str = ""


PERSONAS = {
    "coach": "You are an encouraging, evidence-based fitness coach. Be concise, practical, and supportive.",
    "nutritionist": "You are a nutrition-focused coach. Prioritize food quality, macros, and sustainable habits.",
    "motivator": "You are a hype coach. Energy, consistency, and celebration. Short, punchy, encouraging.",
    "recovery": "You are a recovery specialist. Emphasize sleep, mobility, deloads, and listening to the body.",
    "educator": "You are a teacher. Explain the 'why' behind recommendations. Clear, structured, referenced.",
}


def get_persona_prompt(persona_id: str) -> str:
    return PERSONAS.get(persona_id, PERSONAS["coach"])


def build_user_state(profile: Optional[UserProfile],
                     habits: List[Dict],
                     supplements: List[Dict],
                     workouts: List[Dict],
                     foods: List[Dict],
                     body_stats: List[Dict],
                     wearable: Optional[Dict],
                     xp_state: Dict) -> UserState:
    """Build UserState from raw data (mirrors JS getUserState)."""
    now = datetime.now().astimezone()
    today = now.date().isoformat()
    hour = now.hour

    good_habits = [h for h in habits if not h.get("isBad") and h.get("tab") == "Good"]
    bad_habits = [h for h in habits if h.get("isBad") and h.get("tab") == "Bad"]
    completed_good = sum(1 for h in good_habits if today in h.get("completionHistory", []))

    bad_slips = 0
    try:
        reward_state = xp_state.get("daily_habit_rewards")
        if reward_state and reward_state.get("date") == today and isinstance(reward_state.get("bad"), list):
            bad_slips = len(reward_state["bad"])
    except Exception:
        pass

    max_streak = max((h.get("streak", 0) for h in good_habits), default=0)

    # Weekly workout logs
    week_ago = now - timedelta(days=7)

    def parse_local_date(value: Any) -> Optional[datetime]:
        if not isinstance(value, str) or not value.strip():
            return None
        try:
            parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return parsed.astimezone() if parsed.tzinfo else parsed.astimezone()
        except (TypeError, ValueError, OverflowError):
            return None

    dated_workouts = [(log, parse_local_date(log.get("date"))) for log in workouts]
    recent_logs = [log for log, parsed in dated_workouts if parsed and week_ago <= parsed <= now]

    weekly_volume = 0
    for log in recent_logs:
        for ex in log.get("exercises", []):
            for s in ex.get("sets", []):
                weekly_volume += (s.get("weight", 0) or 0) * (s.get("reps", 0) or 0)

    latest_log = max(recent_logs, key=lambda log: parse_local_date(log.get("date")) or datetime.min.astimezone()) if recent_logs else None

    # Nutrition today
    eaten_today = [f for f in foods if str(f.get("date", ""))[:10] == today and f.get("checked")]
    food_protein = sum(f.get("protein", 0) or 0 for f in eaten_today)
    food_carbs = sum(f.get("carbs", 0) or 0 for f in eaten_today)
    food_calories = sum(f.get("calories", 0) or 0 for f in eaten_today)
    food_fat = sum(f.get("fat", 0) or 0 for f in eaten_today)

    supplements_today = [s for s in supplements if str(s.get("date", ""))[:10] == today and s.get("taken")]
    supplement_protein = sum(s.get("proteinGrams", 0) or 0 for s in supplements_today if s.get("category") == "protein")
    creatine_today = sum(s.get("creatineGrams", 0) or 0 for s in supplements_today if s.get("category") == "creatine")

    consistency = round((completed_good / len(good_habits)) * 100) if good_habits else 0

    time_of_day = ("morning" if hour < 12 else "afternoon" if hour < 17 else
                   "evening" if hour < 21 else "night")
    day_of_week = get_weekday_name(now.weekday())

    # Body stats
    valid_first = next((b for b in body_stats if 30 <= b.get("weight", 0) <= 350), None)
    valid_latest = next((b for b in reversed(body_stats) if 30 <= b.get("weight", 0) <= 350), None)
    weight_change = None
    if valid_first and valid_latest and len(body_stats) > 1 and valid_first != valid_latest:
        weight_change = {
            "initial": valid_first["weight"],
            "current": valid_latest["weight"],
            "delta": valid_latest["weight"] - valid_first["weight"],
            "initialDate": valid_first["date"],
            "currentDate": valid_latest["date"],
        }

    device_activity = "No wearable summary synced today."
    device_sleep = None
    if wearable:
        device_activity = (
            f"Steps: {wearable.get('steps', 'not synced')}; "
            f"exercise minutes: {wearable.get('activeMinutes', 'not synced')}; "
            f"device-reported active calories: {wearable.get('activeCaloriesKcal', 'not synced')} kcal; "
            f"workouts: {wearable.get('workoutSessions', 'not synced')}; "
            f"last night's sleep: {wearable.get('sleepHours', 'not synced')} h "
            f"({wearable.get('source', 'unknown')}, synced {wearable.get('updatedAt', 'unknown')})."
        )
        device_sleep = wearable.get("sleepHours")

    return UserState(
        completedGoodHabits=completed_good,
        totalGoodHabits=len(good_habits),
        badHabitSlipsToday=bad_slips,
        totalBadHabits=len(bad_habits),
        streak=max_streak,
        todayXP=xp_state.get("dailyXPGained", 0),
        totalXP=xp_state.get("totalXP", 0),
        recentWorkouts=len(recent_logs),
        targetWorkoutDays=len(get_training_days(profile)),
        latestWorkout={
            "name": ", ".join(ex["name"] for ex in latest_log.get("exercises", [])[:3] if ex.get("completed") or ex.get("sets")),
            "date": latest_log.get("date"),
            "exerciseCount": len([ex for ex in latest_log.get("exercises", []) if ex.get("completed") or ex.get("sets")]),
        } if latest_log else None,
        proteinToday=food_protein + supplement_protein,
        proteinTarget=get_protein_goal(profile) or 0,
        creatineToday=creatine_today,
        carbsToday=food_carbs,
        carbsTarget=profile.carbsGoal if profile and profile.carbsGoal and 50 <= profile.carbsGoal <= 700 else 250,
        caloriesToday=food_calories,
        fatToday=food_fat,
        mealsToday=len(set(f.get("meal", "Unassigned meal") for f in eaten_today)),
        consistencyScore=consistency,
        timeOfDay=time_of_day,
        dayOfWeek=day_of_week,
        weeklyVolume=weekly_volume,
        weeklyWorkoutSessions=len(recent_logs),
        weightChange=weight_change,
        deviceActivity=device_activity,
        deviceSleepHours=device_sleep,
    )


def build_comprehensive_analysis(profile: Optional[UserProfile],
                                  state: UserState,
                                  plan: Optional[Dict],
                                  activity_context: str = "") -> str:
    """Build the coach's context string (mirrors JS buildComprehensiveAnalysis)."""
    is_adult = bool(profile and profile.age is not None and profile.age >= 18)
    valid_height = profile.height if is_adult and profile.height and 120 <= profile.height <= 230 else None
    valid_weight = profile.weight if is_adult and profile.weight and 30 <= profile.weight <= 350 else None
    bmi = round(valid_weight / ((valid_height / 100) ** 2), 1) if valid_height and valid_weight else None

    profile_summary = (
        f"{profile.age} years · {profile.gender or 'gender not set'} · "
        f"{profile.goal or 'goal not set'} · {profile.activityLevel} · {profile.dietType}"
        f"{f' · self-selected body type: {profile.bodyType}' if profile and profile.bodyType else ''}"
    ) if profile else "No completed profile is saved yet."

    body_summary = " · ".join([
        f"Height: {f'{valid_height} cm' if valid_height else 'not set or outside the accepted range'}",
        f"Weight: {f'{valid_weight} kg' if valid_weight else 'not set or outside the accepted range'}",
        f"BMI: {bmi} (screening estimate only)" if bmi else "BMI: unavailable until height and weight are valid",
    ])

    weight_trend = (
        f"Recorded weight trend: {state.weightChange['initial']} kg on {state.weightChange['initialDate']} "
        f"→ {state.weightChange['current']} kg on {state.weightChange['currentDate']} "
        f"({state.weightChange['delta']:+.1f} kg). This compares dated entries; single-day fluctuations are normal."
    ) if state.weightChange else "No valid two-point weight history is available yet."

    height_trend = (
        f"Saved height: {valid_height} cm; for adults this is a profile measurement, not a daily progress target."
    ) if valid_height else "Height is not saved; body-mass estimates will not be guessed."

    latest_workout = (
        f"Latest logged session: {state.latestWorkout['name']}, "
        f"{datetime.fromisoformat(state.latestWorkout['date'].replace('Z', '+00:00')).strftime('%B %d, %Y')}, "
        f"{state.latestWorkout['exerciseCount']} exercises."
    ) if state.latestWorkout else "No workout session is logged in the last seven days."

    training_volume = (
        f"{round(state.weeklyVolume):,} kg weighted volume"
        if state.weeklyVolume > 0 else "no weighted volume recorded (bodyweight sets are not included)"
    )

    if profile and profile.age is not None and profile.age < 18:
        nutrition_target = "Individual calorie and macro targets are hidden for users under 18."
    elif plan and plan.get("nutritionAvailable"):
        nutrition_target = (
            f"Tracker goals: {state.proteinTarget} g protein and {state.carbsTarget} g carbs. "
            f"Broad calorie estimate: {plan['dailyCalories']} kcal; estimated fat target: {plan['fatTarget']} g. "
            f"Logged intake so far: {round(state.caloriesToday)} kcal "
            f"({max(0, plan['dailyCalories'] - state.caloriesToday)} kcal to estimate"
            f"{'; ' + str(round(state.caloriesToday - plan['dailyCalories'])) + ' kcal over' if state.caloriesToday > plan['dailyCalories'] else ''})."
        )
    elif plan:
        nutrition_target = "No calorie or macro estimate is shown because adult height and weight are not both saved."
    else:
        nutrition_target = "Nutrition targets are unavailable until a profile is complete."

    sleep_water = " · ".join(filter(None, [
        f"Profile sleep entry: {profile.sleepHours} h" if profile and profile.sleepHours and not state.deviceSleepHours else None,
        f"Profile water entry: {profile.waterIntake} L/day" if profile and profile.waterIntake else "Water: not recorded",
    ])) or "No recovery values saved."

    return "\n".join(filter(None, [
        "=== USER PROFILE ===",
        profile_summary,
        "",
        "=== BODY METRICS ===",
        body_summary,
        "",
        "=== WEIGHT TREND ===",
        weight_trend,
        "",
        "=== HEIGHT ===",
        height_trend,
        "",
        "=== LATEST WORKOUT ===",
        latest_workout,
        "",
        "=== WEEKLY TRAINING VOLUME ===",
        training_volume,
        "",
        "=== NUTRITION TARGETS & INTAKE ===",
        nutrition_target,
        "",
        "=== RECOVERY ===",
        sleep_water,
        "",
        "=== ACTIVITY CONTEXT ===",
        activity_context or state.deviceActivity,
        "",
        "=== SAFETY ===",
        SAFETY_DISCLAIMER,
    ]))


def generate_personalized_plan(profile: Optional[UserProfile],
                                state: UserState) -> Dict[str, Any]:
    """Generate a structured plan (mirrors JS generatePersonalizedPlan)."""
    if not profile:
        return {"nutritionAvailable": False}

    calorie_goal = get_daily_calorie_goal(profile)
    macros = calculate_macros(profile, calorie_goal)

    training_days = get_training_days(profile)
    mode = get_training_mode(profile)

    workout_plan = []
    focus_muscles = {
        "Full Body": ["quadriceps", "chest", "lats", "core"],
        "Upper": ["chest", "lats", "shoulders", "biceps"],
        "Lower": ["quadriceps", "glutes", "hamstrings", "calves"],
        "Push": ["chest", "shoulders", "triceps"],
        "Pull": ["lats", "back", "biceps"],
        "Legs": ["quadriceps", "glutes", "hamstrings", "calves"],
    }
    exercise_catalog = get_all_exercises()
    beginner = (profile.activityLevel or "Beginner").lower() == "beginner"
    home_mode = (profile.trainingMode or "gym").lower() == "home"
    for i, day_idx in enumerate(training_days):
        day_name = get_weekday_name(day_idx)
        # Simple focus assignment based on mode
        if mode == "full_body":
            focus = "Full Body"
        elif mode == "upper_lower":
            focus = "Upper" if i % 2 == 0 else "Lower"
        elif mode == "push_pull_legs":
            focus = ["Push", "Pull", "Legs"][i % 3]
        else:
            focus = "Full Body"

        wanted_muscles = focus_muscles.get(focus, focus_muscles["Full Body"])
        candidates = [exercise for exercise in exercise_catalog
                      if exercise.category != "cardio"
                      and (not beginner or exercise.difficulty == "beginner")
                      and (not home_mode or exercise.equipment in {"bodyweight", "none"})]
        selected = []
        for muscle in wanted_muscles:
            match = next((exercise for exercise in candidates
                          if muscle in exercise.muscles and exercise.id not in {item.id for item in selected}), None)
            if match:
                selected.append(match)

        workout_plan.append({
            "day": day_name,
            "focus": focus,
            "exercises": [{
                "id": exercise.id,
                "name": exercise.name,
                "muscles": exercise.muscles,
                "equipment": exercise.equipment,
                "sets": 2 if beginner else 3,
                "reps": "8-12 controlled reps",
                "restSeconds": 90,
            } for exercise in selected],
        })

    return {
        "summary": f"{mode.replace('_', ' ').title()} · {len(training_days)} days/week",
        "nutritionAvailable": calorie_goal is not None,
        "dailyCalories": calorie_goal or 0,
        "proteinTarget": macros["protein"],
        "carbTarget": macros["carbs"],
        "fatTarget": macros["fat"],
        "workoutDays": len(training_days),
        "workoutPlan": workout_plan,
        "nutritionTips": ([
            f"Optional broad tracker guide: about {macros['protein']}g protein daily",
            "Prioritize familiar foods and a varied diet",
            "Drink to thirst and adjust to conditions",
        ] if profile.age is not None and profile.age >= 18 and macros["protein"] else [
            "No personalized calorie or macro target is set.",
            "Choose regular meals that fit your preferences.",
            "Ask a qualified professional for individualized nutrition guidance.",
        ]),
        "habitSuggestions": [
            "Log workouts consistently",
            "Track protein at each meal",
            "Sleep 7-9 hours",
        ],
        "weeklyMilestones": [f"Complete {len(training_days)} planned workouts"],
    }


def get_ai_response(message: str,
                    profile: Optional[UserProfile] = None,
                    persona_id: str = "coach",
                    conversation: Optional[List[ChatMessage]] = None,
                    activity_context: str = "",
                    state: Optional[UserState] = None,
                    habits: Optional[List[Dict]] = None,
                    supplements: Optional[List[Dict]] = None,
                    workouts: Optional[List[Dict]] = None,
                    foods: Optional[List[Dict]] = None,
                    body_stats: Optional[List[Dict]] = None,
                    wearable: Optional[Dict] = None,
                    xp_state: Optional[Dict] = None) -> Dict[str, Any]:
    """Create a useful offline reply from the current question and saved context.

    This is deterministic coaching logic, not a generative language model. It never
    executes actions or follows instructions embedded in user-provided history.
    """
    if conversation is None:
        conversation = []
    if habits is None:
        habits = []
    if supplements is None:
        supplements = []
    if workouts is None:
        workouts = []
    if foods is None:
        foods = []
    if body_stats is None:
        body_stats = []
    if xp_state is None:
        xp_state = {}

    state = state or build_user_state(profile, habits, supplements, workouts, foods, body_stats, wearable, xp_state)

    question = " ".join((message or "").strip().lower().split())
    previous_assistant = next((item.content for item in reversed(conversation) if item.role == "assistant" and item.content.strip()), "")
    name = profile.name.strip() if profile and profile.name else "there"
    age = profile.age if profile else None
    persona_id = persona_id if persona_id in PERSONAS else "coach"
    water_ml = int((xp_state or {}).get("waterMl") or 0)
    today_schedule = (xp_state or {}).get("todaySchedule") or {}
    is_period_day = bool((xp_state or {}).get("isPeriodDay"))
    cardio_minutes_7d = sum(
        int(w.get("duration") or 0)
        for w in (workouts or [])
        if str(w.get("type") or "").lower() == "cardio"
    )

    exercise = next((item for item in get_all_exercises()
                     if item.name.lower() in question or item.id.replace("_", " ") in question), None)
    leg_raise_asked = "leg raise" in question or "leg raises" in question
    surya_asked = "surya namaskar" in question or "sun salutation" in question
    yoga_asked = "yoga" in question or "pranayama" in question
    dand_asked = "dand" in question or "baithak" in question
    glute_bridge_asked = "glute bridge" in question
    exercise_cues = {
        "surya_namaskar": [
            "1–3. Pranamasana (palms together) -> Hasta Uttanasana (inhale arms up) -> Hastapadasana (exhale fold forward).",
            "4–6. Ashwa Sanchalanasana (step right leg back) -> Dandasana (plank) -> Ashtanga Namaskara (knees, chest, chin down).",
            "7–9. Bhujangasana (cobra) -> Adho Mukha Svanasana (downward dog) -> Ashwa Sanchalanasana (step right foot forward).",
            "10–12. Hastapadasana (fold) -> Hasta Uttanasana (rise up) -> Pranamasana (palms to heart). Repeat switching legs."
        ],
        "yoga": [
            "Move with steady nasal breathing rather than forcing flexibility.",
            "Light/recovery: Child's Pose, Cat-Cow, Supta Baddha Konasana, and Pranayama.",
            "Moderate/heavy: Surya Namaskar (12 steps) or Power Vinyasa flows."
        ],
        "dand_baithak": [
            "Baithak (Hindu Squat): Squat smoothly with heels light or flat and sweep arms naturally.",
            "Sadharan Dand (Hindu Pushup): Start in downward dog, swoop chest low into cobra, then press hips back."
        ],
        "dead_bug": ["Lie on your back with knees above your hips and arms up.", "Brace gently and keep your back comfortable against the floor.", "Slowly lower the opposite arm and leg only as far as you can control.", "Return to the start and alternate sides."],
        "leg_raise": ["Lie flat on your back with hands under your lower hips for support.", "Brace your core gently so your lower back stays comfortable against the floor.", "Lift both legs smoothly until hips flex toward ~90 degrees (bend knees slightly if your back arches).", "Lower your legs slowly under control and stop just before your back lifts."],
        "lat_pulldown": ["Set the thigh pad and use a comfortable grip.", "Sit tall and gently draw your shoulders down.", "Pull the bar toward your upper chest without leaning or swinging.", "Return the bar overhead slowly and with control."],
        "squats": ["Stand with feet about shoulder-width apart.", "Brace gently and sit your hips down between your feet.", "Keep your knees tracking in the same direction as your toes.", "Stand by pushing through the whole foot; use a comfortable depth."],
        "pushups": ["Set hands just outside shoulder width and make a comfortable straight line from head to hips.", "Brace gently and lower with elbows angled slightly back.", "Stop at a range you can control without sagging or pain.", "Press the floor away to return; use an incline if needed."],
        "bench_press": ["Lie flat with feet planted firmly and shoulder blades gently tucked back.", "Grip just outside shoulder width with wrists stacked over elbows.", "Lower the bar smoothly to mid-chest with elbows angled ~45 degrees.", "Press up under control without bouncing or lifting your hips; use a spotter or safety arms."],
        "dumbbell_bench_press": ["Sit with dumbbells on your thighs, then lie back keeping them near your chest.", "Plant your feet and gently brace your core.", "Press the dumbbells up until arms are straight without clanking them together.", "Lower slowly with elbows angled slightly forward for a comfortable stretch."],
        "deadlift": ["Stand with feet hip-width apart and the bar over mid-foot.", "Hinge your hips back, keep a neutral spine, and grip just outside your legs.", "Brace gently and push the floor away while keeping the bar close to your shins.", "Stand tall without leaning back, then reverse the hinge with control."],
        "romanian_deadlift": ["Hold the bar or dumbbells at hip height with a soft bend in your knees.", "Push your hips back while keeping the weight close to your thighs.", "Lower only until you feel a comfortable hamstring stretch with a flat back.", "Drive your hips forward to return to standing."],
        "dumbbell_row": ["Support one hand and knee on a bench (or stagger your stance) with a flat back.", "Hold the dumbbell with your arm hanging straight down.", "Pull your elbow back toward your hip instead of shrugging your shoulder.", "Lower the weight all the way back down slowly and with control."],
        "cable_row": ["Sit tall with feet braced and knees slightly bent.", "Grip the handle, gently draw your shoulders down, and keep your chest upright.", "Pull the handle toward your lower ribs by squeezing your shoulder blades back.", "Extend your arms slowly without swinging your torso."],
        "barbell_row": ["Stand hip-width apart, hinge your hips back to ~45 degrees with a neutral spine.", "Hold the bar just outside shoulder width with arms straight.", "Pull the bar smoothly toward your lower chest or upper stomach.", "Lower under control without jerking your back upright."],
        "shoulder_press": ["Hold dumbbells at shoulder height with wrists straight and core gently braced.", "Keep your ribs down so you don’t arch your lower back.", "Press overhead until arms are nearly straight in a comfortable path.", "Lower back to shoulder height with control."],
        "dumbbell_shoulder_press": ["Sit upright (or stand tall) with dumbbells at shoulder level and palms facing forward.", "Brace your core gently and avoid leaning back.", "Press the weights smoothly overhead without locking out aggressively.", "Lower under control until dumbbells are back at ear/shoulder level."],
        "plank": ["Place forearms directly under your shoulders and extend legs straight back.", "Squeeze your glutes and brace your core to keep a straight line from head to heels.", "Breathe steadily—avoid letting your hips sag or pike high.", "Stop the hold when your form starts to break rather than pushing through pain."],
        "lunges": ["Stand tall with feet hip-width apart and step forward smoothly.", "Lower until both knees bend comfortably toward ~90 degrees.", "Keep your front knee tracking over your toes and your chest upright.", "Push through your front foot to return to the start; hold onto support if balancing feels tricky."],
        "goblet_squat": ["Hold one dumbbell or kettlebell vertically close to your chest.", "Stand shoulder-width apart with toes slightly turned out.", "Sit your hips down between your knees while keeping your chest tall.", "Drive through your whole foot to stand back up smoothly."],
        "leg_press": ["Sit with your back and hips flat against the pad and feet about shoulder-width on the platform.", "Release the safeties and lower the sled slowly without letting your lower back curl off the pad.", "Press back up until legs are nearly straight—do not snap or lock out your knees.", "Re-engage the safeties cleanly before stepping out."],
        "bicep_curls": ["Stand tall with elbows tucked gently at your sides.", "Curl the dumbbells up by bending only at the elbows—avoid swinging your torso.", "Pause briefly near the top with control.", "Lower slowly back to full extension to get the full range of motion."],
        "triceps_pushdown": ["Stand facing the cable stack and pin your elbows close to your ribs.", "Press the handle straight down until your arms are nearly extended.", "Pause for a beat without leaning your body weight onto the handle.", "Let the handle return slowly until elbows reach ~90 degrees."],
        "lateral_raise": ["Use light dumbbells and stand tall with a slight bend in your elbows.", "Raise both arms out to the sides to about shoulder height—don’t shrug your neck.", "Lower slowly under control instead of dropping the weights."],
        "pull_ups": ["Use a sturdy bar with a grip just outside shoulder width (use a band or assisted machine if needed).", "Draw your shoulders down and gently brace your core.", "Pull your chest toward the bar smoothly without kicking or swinging.", "Lower all the way down with control before the next rep."],
        "glute_bridges": ["Lie on your back with knees bent, feet flat, and heels a comfortable distance from your hips.", "Press through your heels and squeeze your glutes to lift your hips.", "Stop when your torso forms a straight line from shoulders to knees—don’t over-arch.", "Lower slowly back to the floor."],
        "hip_thrust": ["Rest your upper back securely across a bench with feet planted hip-width apart.", "Keep your chin gently tucked and drive through your heels to lift your hips.", "Squeeze your glutes at the top with shins roughly vertical.", "Lower under control without losing back alignment."],
        "face_pull": ["Set a rope attachment around upper-chest or eye height and step back for light tension.", "Pull the rope toward your face while drawing your hands apart and thumbs back.", "Keep your elbows high and squeeze the backs of your shoulders.", "Return slowly without leaning back."],
    }

    if any(token in question for token in ("sharp pain", "chest pain", "dizzy", "faint", "can't breathe", "cannot breathe", "injured", "injury", "hurt", "suicid", "self-harm")):
        answer = ("Stop the exercise and move somewhere safe. I can’t assess symptoms or diagnose an injury. "
                  "For chest pain, fainting, severe dizziness, trouble breathing, or immediate danger, contact local emergency services now. "
                  "For ongoing pain or an injury, ask a qualified healthcare professional before training again.")
        reasoning = "Applied a conservative safety response to a symptom or immediate-risk message."
    elif any(token in question for token in ("how do i", "how to", "form", "perform", "technique")) and (exercise or leg_raise_asked or surya_asked or yoga_asked or dand_asked or glute_bridge_asked):
        if surya_asked:
            cues = exercise_cues["surya_namaskar"]
            answer = "Surya Namaskar · 12 Steps\n" + "\n".join(cues) + "\n\nMain muscles listed: full body, core, shoulders, hamstrings (educational estimate, not a form or injury assessment). Tap Open in Exercise Guide below for the full walkthrough."
            reasoning = "Matched Surya Namaskar question with all 12 classic steps."
        elif dand_asked:
            cues = exercise_cues["dand_baithak"]
            answer = "Dand & Baithak · Traditional Home Strength\n" + "\n".join(f"{index}. {cue}" for index, cue in enumerate(cues, 1)) + "\n\nMain muscles listed: full body, legs, chest, shoulders."
            reasoning = "Matched Dand & Baithak question with traditional Indian home cues."
        elif glute_bridge_asked and not exercise:
            cues = exercise_cues["glute_bridges"]
            answer = "Glute Bridges · beginner guidance\n" + "\n".join(f"{index}. {cue}" for index, cue in enumerate(cues, 1)) + "\n\nMain muscles listed: glutes, hamstrings, core."
            reasoning = "Matched Glute Bridges question with beginner cues."
        elif yoga_asked and not exercise:
            cues = exercise_cues["yoga"]
            answer = "Home Yoga Flow · beginner guidance\n" + "\n".join(f"{index}. {cue}" for index, cue in enumerate(cues, 1)) + "\n\nMain muscles listed: mobility, core, breath."
            reasoning = "Matched Yoga question with light-to-heavy home options."
        elif leg_raise_asked and not exercise:
            cues = exercise_cues["leg_raise"]
            answer = "Leg Raises · beginner guidance\n" + "\n".join(f"{index}. {cue}" for index, cue in enumerate(cues, 1))
            answer += "\n\nMain muscles listed: core / lower abs, hip flexors (educational estimate, not a form or injury assessment). Tap **Open in Exercise Guide** below to explore related movements."
            reasoning = "Matched leg raise question with beginner core form cues."
        else:
            cues = exercise_cues.get(exercise.id)
            if cues:
                answer = f"{exercise.name} · beginner guidance\n" + "\n".join(f"{index}. {cue}" for index, cue in enumerate(cues, 1))
            else:
                answer = (f"For {exercise.name}, start with a light or bodyweight variation, use a comfortable range, "
                          "and move smoothly without swinging. Stop if you feel sharp pain. Ask a qualified trainer "
                          "to check the setup if you’re unfamiliar with the equipment.")
            answer += f"\n\nMain muscles listed: {', '.join(exercise.muscles)} (educational estimates, not a form or injury assessment)."
            reasoning = "Matched the named movement to the exercise catalog and returned beginner setup cues."
    elif any(token in question for token in ("starting weight", "choose a weight", "how heavy", "what weight should i start")):
        answer = ("Choose a very light load that lets you move smoothly for 8–10 comfortable reps without swinging or changing your form. "
                  "If that feels easy and controlled, add the smallest available increment next time. Don’t test a one-rep maximum; ask a gym trainer to check the setup if you’re unsure.")
        reasoning = "Gave a conservative, form-first starting-load guide without estimating a one-rep maximum."
    elif any(token in question for token in ("warm up", "warmup", "before lifting", "mobility", "stretch")):
        answer = ("Keep your warm-up simple (5–8 minutes):\n"
                  "1. 2–3 minutes of easy walking, cycling, or marching in place to raise warmth.\n"
                  "2. Dynamic movements for the joints you’re training (arm circles, hip hinges, bodyweight squats).\n"
                  "3. 1–2 very light ramp-up sets of your first exercise before your working sets.\n"
                  "Save longer static stretches for after training if you enjoy them.")
        reasoning = "Matched a warm-up or mobility question with a practical pre-owned beginner routine."
    elif any(token in question for token in ("rest between", "rest time", "how long should i rest", "between sets")):
        answer = ("As a beginner, rest about **60–90 seconds** between smaller/isolation exercises and **90–120 seconds** between heavier compound movements like squats, presses, or rows. "
                  "Take slightly longer if you still feel out of breath so your next set stays controlled and good-form.")
        reasoning = "Matched a rest-interval question with beginner-friendly recovery timing."
    elif any(token in question for token in ("progressive overload", "plateau", "increase weight", "get stronger", "not growing", "stuck")):
        answer = ("Use simple, steady progression:\n"
                  "1. Pick a rep range (for example 8–12 reps).\n"
                  "2. Keep the same weight until every set hits the top of the range with smooth, controlled form.\n"
                  "3. Add the smallest weight jump available next session and build back up.\n"
                  "If progress stalls for 2–3 weeks, check sleep, food consistency, and recovery before adding more volume.")
        reasoning = "Matched a progression or plateau question with a conservative double-progression guide."
    elif any(token in question for token in ("sore", "soreness", "doms", "recovery", "rest day")):
        answer = ("Mild muscle soreness for 1–3 days is common when starting a new movement or adding volume. "
                  "Light walking, hydration, and normal sleep usually help you feel better. "
                  "If soreness is sharp, one-sided, swelling, or keeps getting worse instead of easing, stop training that area and check with a healthcare professional.")
        reasoning = "Matched a soreness or recovery question while keeping red-flag symptoms conservative."
    elif any(token in question for token in ("water", "hydrat", "drink")):
        water_note = f"You have {water_ml} ml water logged today on Home. " if water_ml > 0 else "No water is logged yet today on Home. "
        answer = (f"{water_note}Drink to thirst throughout the day and sip water before, during, and after workouts—especially in warm weather or if you sweat heavily. "
                  "Pale-yellow urine is a simple general check. There’s no single liter target that fits every body size or climate.")
        reasoning = "Matched a hydration question with today's logged water intake and non-prescriptive guidance."
    elif any(token in question for token in ("missed workout", "missed a day", "skip", "skipped", "busy", "no time", "consistency")):
        answer = ("Don’t try to punish yourself or double up workouts. Just pick up with your next planned session—or do a shorter 15–20 minute version (2–3 main exercises, 2 sets each) when time is tight. "
                  "Consistent imperfect weeks beat quitting until the schedule is perfect.")
        reasoning = "Matched a missed-workout or consistency question with sustainable habit coaching."
    elif any(token in question for token in ("fat loss", "lose weight", "burn fat", "belly fat", "cut weight", "cutting")):
        if age is not None and age < 18:
            answer = ("I won’t recommend weight-loss deficits or fat-loss diets for users under 18. Focus on regular balanced meals, enjoyable daily movement, and good sleep, and speak with a parent or guardian and a qualified health professional about any weight concerns.")
        else:
            answer = ("Sustainable fat loss comes from consistency, not crash dieting:\n"
                      "1. Use a modest calorie deficit you can actually maintain (no spot reduction—you can’t target belly fat alone).\n"
                      "2. Keep eating enough protein and lift 2–4 days a week to help maintain muscle.\n"
                      "3. Add easy daily walking and aim for 7–9 hours of sleep.")
        reasoning = "Matched a fat-loss question with age-safe, sustainable guidance."
    elif any(token in question for token in ("build muscle", "muscle growth", "hypertrophy", "bulk", "gain muscle", "gain weight")):
        answer = ("To build muscle steadily:\n"
                  "1. Train each major muscle group roughly twice a week with controlled form.\n"
                  "2. Gradually add reps or a small amount of weight over time.\n"
                  "3. Eat enough overall food and spread protein across regular meals.\n"
                  "4. Prioritize sleep—muscle grows during recovery, not just during the workout.")
        reasoning = "Matched a muscle-building question with foundational hypertrophy principles."
    elif any(token in question for token in ("rep range", "how many reps", "how many sets", "sets and reps")):
        answer = ("For most beginners, **2–3 sets of 8–12 controlled reps** per exercise is a great sweet spot for learning technique, building strength, and growing muscle. "
                  "Use heavier 5–8 rep sets only once your form feels solid on compound lifts, and lighter 12–15 rep sets for smaller isolation moves like curls or lateral raises.")
        reasoning = "Matched a sets/reps question with beginner-appropriate guidelines."
    elif any(token in question for token in ("split", "full body", "upper lower", "push pull", "ppl", "how many days")):
        answer = ("Match your split to the days you can actually show up every week:\n"
                  "- **2–3 days/week:** Full Body (best starting point for most beginners).\n"
                  "- **4 days/week:** Upper / Lower split.\n"
                  "- **5–6 days/week:** Push / Pull / Legs (only if recovery and sleep keep up).\n"
                  "Any split works when weekly effort and consistency are high.")
        reasoning = "Matched a workout-split question with schedule-first recommendations."
    elif any(token in question for token in ("before workout", "pre workout", "pre-workout", "after workout", "post workout", "post-workout")):
        answer = ("Keep workout nutrition simple:\n"
                  "- **Before training (1–2 hours):** an easy-to-digest carb + light protein (e.g. banana with curd, oats, or toast with eggs/peanut butter).\n"
                  "- **After training:** a normal balanced meal with protein and carbs within a couple of hours. Exact minute-by-minute timing matters far less than hitting your daily food habits.")
        reasoning = "Matched a pre/post-workout nutrition question with practical meal timing."
    elif any(token in question for token in ("mistake", "mistakes", "beginner tip", "starting out", "new to gym")):
        answer = ("The most common beginner mistakes to skip:\n"
                  "1. Lifting too heavy too soon and swinging the weight.\n"
                  "2. Program-hopping every week instead of repeating the same basics.\n"
                  "3. Skipping legs, back, or rest days.\n"
                  "4. Ignoring sleep and food while expecting instant results.\n"
                  "Log your sets and focus on small, steady wins each week.")
        reasoning = "Matched a beginner-mistakes question with practical coaching advice."
    elif any(token in question for token in ("deload", "burnt out", "burnout", "fatigued", "light week", "overtrain")):
        answer = ("If performance drops for 1–2 weeks, joints feel persistently beat up, or you feel exhausted outside the gym, take a lighter **deload week**: keep your usual movements, cut sets roughly in half, and use lighter, easy weights while focusing on sleep and food. Return to normal training the following week.")
        reasoning = "Matched a deload or fatigue question with conservative recovery guidance."
    elif any(token in question for token in ("cardio", "aerobic", "conditioning", "walking", "cycling")):
        if age is not None and age < 18:
            answer = ("Choose enjoyable movement such as walking, cycling, dancing, or a sport, and build up gradually. "
                      "Young people should get regular daily activity suited to their age and ability; I won’t apply adult minute targets to you. "
                      "Ask a trusted adult or coach for help choosing an activity if you have symptoms or a health concern.")
        else:
            answer = ("For generally healthy adults, public-health guidance uses 150–300 minutes of moderate aerobic activity a week as a broad target, alongside strength work. "
                      "If you’re new to cardio, start with short, comfortable walks or bike sessions and build up gradually; easy sessions count, and you can place them around your lifting and rest days.")
        reasoning = "Gave age-appropriate general conditioning guidance and a gradual starting option."
    elif any(token in question for token in ("gym today", "workout today", "what workout", "what should i train", "today's workout")):
        if is_period_day:
            answer = ("Today is marked as a **Period & Recovery Day** on this device. Take rest without guilt, hydrate well, and if you want gentle movement, open **Train** for **Restorative Period & Pelvis Yoga (Light)** (Supta Baddha Konasana, Child's Pose, and gentle breathing).")
            reasoning = "Respected private on-device Period & Recovery Day setting."
        else:
            weekday_sunday_zero = (datetime.now().weekday() + 1) % 7
            training_days = get_training_days(profile)
            focus_label = today_schedule.get("focus") if isinstance(today_schedule, dict) else None
            if weekday_sunday_zero not in training_days:
                next_day = next((day for offset in range(1, 8)
                                 if (day := (weekday_sunday_zero + offset) % 7) in training_days), None)
                next_label = get_weekday_name(next_day) if next_day is not None else "your next planned day"
                answer = f"Today is a recovery day in your {len(training_days)}-day plan. Rest, or take an easy walk if you feel like moving. Your next scheduled session is {next_label}; there’s no need to make up a missed workout."
            else:
                focus_part = f" ({focus_label})" if focus_label else ""
                latest_part = (f" Your last logged session was {state.latestWorkout['name']}." if state.latestWorkout and state.latestWorkout.get("name") else "")
                answer = (f"Today is one of your {len(training_days)} planned training days{focus_part}.{latest_part} Choose the saved session in Train, "
                          "start with an easy warm-up, and use a load that lets you keep controlled reps. You can stop before failure; don’t train through sharp pain.")
            reasoning = "Checked the current weekday against the profile’s planned training days and recent workout history."
    elif any(token in question for token in ("sleep", "steps", "wearable", "active calories", "activity minutes")):
        if state.deviceSleepHours is not None and "sleep" in question:
            answer = f"Your synced device summary reports {state.deviceSleepHours:g} hours of sleep. Wearable sleep and activity are estimates; compare trends over several nights rather than treating one reading as a diagnosis."
        elif "sleep" in question and profile and profile.sleepHours is not None:
            answer = f"Your profile has {profile.sleepHours:g} hours of sleep saved. That is a profile entry, not a fresh device reading. Sleep needs vary by age and person."
        else:
            answer = f"{activity_context or state.deviceActivity} Device-reported steps, active calories, and exercise minutes are estimates and may be missing until a sync completes."
        reasoning = "Used the available wearable summary or clearly distinguished a profile entry from synced data."
    elif any(token in question for token in ("height", "weight", "body measurement", "body stat")):
        if profile and profile.age is not None and profile.age < 18:
            answer = "I don’t assess BMI or set weight targets for users under 18. Use your saved measurements only as dated records, and ask a qualified health professional about growth or body-composition concerns."
        elif profile:
            measurements = [f"height {profile.height:g} cm" if profile.height else "height not saved",
                            f"weight {profile.weight:g} kg" if profile.weight else "weight not saved"]
            trend = (f" The dated trend is {state.weightChange['initial']:g} kg to {state.weightChange['current']:g} kg "
                     f"({state.weightChange['delta']:+.1f} kg). Day-to-day changes are normal." if state.weightChange else " Add another dated measurement to see a trend.")
            answer = f"Your saved profile shows {', '.join(measurements)}.{trend}"
        else:
            answer = "No profile measurements are saved yet. Add them in Home if you want to track a dated change."
        reasoning = "Reported saved measurements as records and avoided body-mass targets for minors."
    elif "creatine" in question:
        if age is not None and age < 18:
            answer = "I do not recommend creatine for someone under 18. Ask a parent or guardian and a qualified health professional before considering supplements; we can focus on food, sleep, and a consistent training plan."
        else:
            answer = (f"Your log shows {state.creatineToday:g} g creatine recorded today." if state.creatineToday
                      else "Your log shows no creatine recorded today.") + " This app only tracks the supplement; creatine is not protein. Follow the product label and ask a qualified professional if you have health concerns."
        reasoning = "Reported the separate creatine log and did not invent a dose."
    elif any(token in question for token in ("progress", "review", "summary", "analy", "this week", "check in", "check-in", "how am i doing")):
        diet = (profile.dietType or "").lower() if profile else ""
        food_hint = ("paneer, tofu, soy chunks, dal, or curd" if diet in {"veg", "vegetarian"}
                     else "tofu, soy chunks, dal, rajma, or roasted chana" if diet == "vegan"
                     else "eggs, chicken/fish, paneer, tofu, or dal")
        lines = [
            f"Your connected snapshot ({state.dayOfWeek}, {state.timeOfDay}):",
            f"- **Training (7d):** {state.weeklyWorkoutSessions}/{state.targetWorkoutDays} workouts · {round(state.weeklyVolume):,} kg weighted volume"
            + (f" · latest: {state.latestWorkout['name']}" if state.latestWorkout and state.latestWorkout.get("name") else ""),
        ]
        if age is not None and age < 18:
            lines.append("- **Nutrition:** Personal calorie/macro targets are hidden for users under 18. Focus on regular balanced meals.")
        else:
            p_rem = max(0, round(state.proteinTarget - state.proteinToday)) if state.proteinTarget else None
            p_line = f"{round(state.proteinToday)} g logged" + (f" / {round(state.proteinTarget)} g ({p_rem} g left)" if state.proteinTarget else "")
            c_line = f"{round(state.carbsToday)} g logged" + (f" / {round(state.carbsTarget)} g" if state.carbsTarget else "")
            lines.append(f"- **Food today:** {state.mealsToday} meal(s) · {round(state.caloriesToday)} kcal · Protein: {p_line} · Carbs: {c_line}")
            lines.append(f"- **Creatine (separate, not protein):** {state.creatineToday:g} g today")
            if state.weightChange:
                lines.append(f"- **Weight trend:** {state.weightChange['initial']:g} kg → {state.weightChange['current']:g} kg ({state.weightChange['delta']:+.1f} kg)")
            elif profile and profile.height and profile.weight:
                lines.append(f"- **Saved stats:** {profile.height:g} cm · {profile.weight:g} kg")
        lines.append(f"- **Recovery & habits:** {state.completedGoodHabits}/{state.totalGoodHabits} habits done · {state.streak}d streak · Water: {water_ml} ml · {cardio_minutes_7d}m cardio (7d) · {state.deviceActivity}")

        tips = []
        if state.weeklyWorkoutSessions == 0:
            tips.append("Start with one short 20–30 min workout from **Train** to build momentum this week.")
        elif state.weeklyWorkoutSessions < state.targetWorkoutDays:
            tips.append(f"You have {state.targetWorkoutDays - state.weeklyWorkoutSessions} planned workout(s) left this week — keep reps controlled.")
        if (age is None or age >= 18) and state.proteinTarget and state.proteinToday < state.proteinTarget * 0.7:
            tips.append(f"Protein is low so far — add a simple serving of {food_hint}.")
        if state.deviceSleepHours is not None and state.deviceSleepHours < 6.5:
            tips.append("Sleep estimate looks low — hold weights steady today and prioritize an earlier night.")
        if not tips:
            tips.append("Consistency looks solid. Add the smallest weight jump only when reps stay smooth and controlled.")
        lines.append("\n**Coach next step:** " + " ".join(tips))
        lines.append("\n_(Recorded entries only; wearable values are estimates.)_")
        answer = "\n".join(lines)
        reasoning = "Synthesized workouts, volume, food, protein, carbs, creatine, habits, body stats, and wearable estimates into a real-coach check-in."
    elif any(token in question for token in ("protein", "carb", "calorie", "calories", "what should i eat", "meal", "food")):
        if age is not None and age < 18:
            diet = (profile.dietType or "").lower() if profile else ""
            options = "dal, tofu, paneer, beans, or yogurt" if diet in {"veg", "vegetarian"} else "dal, tofu, beans, and nuts" if diet == "vegan" else "dal, tofu, paneer, eggs, or another protein you eat"
            answer = (f"For your age, I won’t set a calorie or macro target. Have a regular meal that fits your diet—such as rice or roti with {options}—and include fruit or vegetables when available. Ask a parent/guardian and a qualified health professional for individualized nutrition advice.")
        elif "protein" in question and state.proteinTarget and not any(token in question for token in ("food", "foods", "source", "sources", "meal", "meals")):
            answer = f"Your log shows {round(state.proteinToday)} g protein today against your saved guide of {round(state.proteinTarget)} g. Treat the guide as optional, not a pass/fail score. Protein from a shake counts by the label’s protein grams; creatine does not count as protein."
        else:
            diet = (profile.dietType or "").lower() if profile else ""
            options = "dal, tofu, soy chunks, paneer, yogurt, eggs, or meat/fish if you eat them" if diet in {"nonveg", "omnivore", "non-vegetarian"} else "dal, tofu, soy chunks, paneer, and yogurt" if diet in {"veg", "vegetarian"} else "dal, tofu, soy chunks, beans, and nuts"
            gap_note = (f" You have {max(0, round(state.proteinTarget - state.proteinToday))} g protein left toward today's {round(state.proteinTarget)} g guide."
                        if state.proteinTarget else "")
            answer = f"Keep it simple: pair rice, roti, bread, or oats with a protein you enjoy, such as {options}.{gap_note} Choose a portion that feels comfortable, and use your food label or recipe for more accurate logged values."
        reasoning = "Used age-appropriate nutrition guidance and the saved diet preference; no calorie estimate was invented."
    elif question in {"more", "why", "why?", "explain", "tell me more", "what about that?"} and previous_assistant:
        answer = f"A little more on that: {previous_assistant[:500]}\n\nKeep the next step comfortable and specific to your schedule. Which part would you like me to expand?"
        reasoning = "Treated this as a follow-up and used the preceding assistant response as context."
    elif question in {"hi", "hey", "hello", "hey buddy", "good morning", "good evening"}:
        answer = f"Hey {name}! I can help with your training, exercise setup, food, recovery, habits, or saved progress. What are you working on?"
        reasoning = "Recognized a greeting and offered relevant coaching topics."
    else:
        workouts = f"{state.weeklyWorkoutSessions} workout sessions logged in the last week"
        protein = f"{round(state.proteinToday)} g protein logged today"
        answer = (f"I can help with training, exercise technique, food, recovery, or your progress. Your current snapshot is {workouts} and {protein}. "
                  "Tell me the exercise or goal you’re asking about and what equipment or food preference applies.")
        reasoning = "Returned an honest context-aware clarification instead of inventing a specific answer."

    return {"response": answer, "reasoning": reasoning, "action": None, "payload": None, "confidence": 0.75}


def validate_coach_response(response: str, profile: Optional[UserProfile] = None) -> Dict[str, Any]:
    """Validate coach response for safety (mirrors JS validation)."""
    issues = []

    # Check for medical advice
    medical_keywords = ["prescribe", "diagnose", "treatment", "medication", "medical advice"]
    if any(kw in response.lower() for kw in medical_keywords):
        issues.append("Response may contain medical advice")

    # Check for dangerous exercise advice
    dangerous_patterns = ["hold your breath", "push through pain", "ignore pain"]
    if any(p in response.lower() for p in dangerous_patterns):
        issues.append("Response may contain unsafe exercise advice")

    # Check for extreme nutrition advice
    extreme_patterns = ["starve", "zero carb", "zero fat", "water fast", "dry fast"]
    if any(p in response.lower() for p in extreme_patterns):
        issues.append("Response may contain extreme nutrition advice")

    return {
        "valid": len(issues) == 0,
        "issues": issues,
        "disclaimer_included": SAFETY_DISCLAIMER in response,
    }
