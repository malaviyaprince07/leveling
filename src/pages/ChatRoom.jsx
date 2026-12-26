import { useState, useRef, useEffect } from "react";
import { ArrowLeft, ArrowRight, Send, User, Zap, MessageSquare, Trash2, Check, Sparkles, Dumbbell } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { exerciseDatabase } from "@/lib/exerciseDatabase";
import { useAuth } from "@/contexts/AuthContext";
import { coachProviders } from "@/lib/offlineCoachProvider";
import { chatDB, dailyStatsDB, growthDB, habitDB, supplementDB } from "@/lib/localDatabase";
import { getPersona } from "@/lib/aiPersonas";
import { usageAnalytics } from "@/lib/usageAnalytics";
import { getTodayActivity } from "@/lib/activityHealth";
import { getWorkoutHistory } from "@/lib/workoutUtils";
import { getCoachRuntimeStatus, isMalformedOnDeviceReply, isOnDeviceCoachEnabled } from "@/lib/onDeviceCoach";
import { bodyStatsHistoryDB } from "@/lib/localDatabase";
import { getLocalDateKey, getNutritionEntries } from "@/lib/foodDatabase";
import { getTrainingDays, getTrainingMode } from "@/lib/trainingSchedule";
import { getScheduledWorkout } from "@/lib/trainingProgram";
import { proposeGoalFromRequest } from "@/lib/coachGoalAction";
import { isPeriodRestDay } from "@/lib/cycleRecovery";
import { runPythonCore } from "@/lib/pythonRuntime";
const DEFAULT_QUICK_PROMPTS = [
    "Analyze my full progress today",
    "What should I train today?",
    "How do I do Surya Namaskar?",
    "How do I do a bench press?",
    "How do I do leg raises?",
    "What should I eat for protein?",
    "How long should I rest between sets?",
    "How do I apply progressive overload?",
    "I feel sore — how should I recover?",
];

function findGuideMatch(messageText) {
    const q = String(messageText || "").toLowerCase();
    if (!/(how (?:do i|to)|form|guide|technique|perform|tutorial|show me)/i.test(q))
        return null;
    if (/leg raises?/.test(q))
        return { id: "Dead Bug", label: "Leg Raises & Core" };
    if (/surya\s*namaskar|sun salutation/.test(q))
        return { id: "Surya Namaskar (Sun Salutation - 12 Steps)", label: "Surya Namaskar (12 Steps)" };
    if (/dand|baithak/.test(q))
        return { id: "Dand & Baithak (Traditional Indian Strength)", label: "Dand & Baithak" };
    if (/glute\s*bridge/.test(q))
        return { id: "Glute Bridges", label: "Glute Bridges" };
    if (/yoga/.test(q))
        return { id: "Gentle Morning Yoga Flow", label: "Gentle Morning Yoga Flow" };
    const matched = exerciseDatabase.find(ex => q.includes(ex.name.toLowerCase()) || (ex.id && q.includes(ex.id.replace(/_/g, " "))));
    return matched ? { id: matched.id || matched.name, label: matched.name } : null;
}

const ChatRoom = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { personaId } = useParams();
    const persona = getPersona(personaId);
    const PersonaIcon = persona.icon;
    const auth = useAuth();
    const [input, setInput] = useState("");
    const [messages, setMessages] = useState([]);
    const [isTyping, setIsTyping] = useState(false);
    const scrollRef = useRef(null);
    const messagesRef = useRef([]);
    const responseQueueRef = useRef([]);
    const processingRef = useRef(false);
    const responseTimerRef = useRef(null);
    const chatGenerationRef = useRef(0);
    const [onDeviceEnabled] = useState(isOnDeviceCoachEnabled);
    const [coachStatus, setCoachStatus] = useState(getCoachRuntimeStatus);
    const activeWorkoutContext = location.state?.activeWorkout;
    const buildPersonalCoachContext = () => runPythonCore("buildCoachContext", {
        profile: auth.profile,
        today: getLocalDateKey(),
        now: new Date().toISOString(),
        workouts: getWorkoutHistory(),
        foods: getNutritionEntries(),
        supplements: supplementDB.getAll(),
        bodyStats: bodyStatsHistoryDB.getAll(),
        wearable: getTodayActivity(),
        habits: habitDB.getAll(),
        growth: growthDB.getState(),
        trainingDays: getTrainingDays(auth.profile?.gymFrequency || (auth.profile?.activityLevel === "Beginner" ? 3 : auth.profile?.activityLevel === "Advanced" ? 5 : 4)),
        trainingMode: getTrainingMode(),
        activeWorkout: activeWorkoutContext,
        todaySchedule: getScheduledWorkout(
            getTrainingDays(auth.profile?.gymFrequency || (auth.profile?.activityLevel === "Beginner" ? 3 : auth.profile?.activityLevel === "Advanced" ? 5 : 4)),
            new Date().getDay(),
            getTrainingMode(),
        ),
        questTemplates: runPythonCore("appCatalogs").questTemplates,
        foodCatalogEntries: runPythonCore("foodsForDiet", { dietType: auth.profile?.dietType || "nonveg" }).slice(0, 5),
        conversation: messagesRef.current,
    });
    const updateMessages = (next) => {
        messagesRef.current = next;
        setMessages(next);
    };
    useEffect(() => {
        usageAnalytics.track("chat", "open_room", { persona: persona.id });
        chatDB.markOpened(persona.id);
        const saved = chatDB.getMessages(persona.id);
        if (saved.length > 0) {
            const repaired = saved.map(message => message.role === "assistant" && isMalformedOnDeviceReply(message.content)
                ? { ...message, content: "That earlier AI reply was garbled. Send your question again and I’ll give it another try." }
                : message);
            updateMessages(repaired);
            return;
        }
        const hour = new Date().getHours();
        const timeGreeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : hour < 21 ? "Good evening" : "Hey night owl";
        const welcome = {
            id: "welcome-" + persona.id,
            role: "assistant",
            content: `${timeGreeting}${auth.profile ? `, ${auth.profile.name}` : ""}.\n\nI'm **${persona.name}**. ${persona.tagline}.\n\nI'm an offline coach that uses your saved profile and activity where available. Keep sending messages, and try follow-ups like **“more”** or **“why?”**.`,
            timestamp: new Date().toISOString(),
        };
        updateMessages([welcome]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [persona.id]);
    useEffect(() => {
        scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, isTyping]);
    useEffect(() => () => {
        chatGenerationRef.current += 1;
        if (responseTimerRef.current)
            clearTimeout(responseTimerRef.current);
    }, []);
    useEffect(() => {
        if (messages.length > 0)
            chatDB.saveMessages(persona.id, messages);
    }, [messages, persona.id]);
    const clearChat = () => {
        chatDB.clear(persona.id);
        responseQueueRef.current = [];
        processingRef.current = false;
        chatGenerationRef.current += 1;
        if (responseTimerRef.current)
            clearTimeout(responseTimerRef.current);
        responseTimerRef.current = null;
        setIsTyping(false);
        updateMessages([
            {
                id: "welcome-" + Date.now(),
                role: "assistant",
                content: `Conversation cleared. What would you like help with, ${auth.profile?.name || "there"}?`,
                timestamp: new Date().toISOString(),
            },
        ]);
    };
    const sendMessage = (text) => {
        if (!text.trim())
            return;
        const userMsg = {
            id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
            role: "user",
            content: text.trim(),
            timestamp: new Date().toISOString(),
        };
        const context = messagesRef.current.slice(-8);
        updateMessages([...messagesRef.current, userMsg]);
        responseQueueRef.current.push({ text: text.trim(), context });
        setInput("");
        setIsTyping(true);
        usageAnalytics.track("chat", "chat_message", { persona: persona.id, length: text.length });
        const processNextResponse = async () => {
            if (processingRef.current)
                return;
            const next = responseQueueRef.current.shift();
            if (!next) {
                setIsTyping(false);
                return;
            }
            processingRef.current = true;
            const generation = chatGenerationRef.current;
            try {
                const personalContext = buildPersonalCoachContext();
                const goalAction = proposeGoalFromRequest(next.text, {
                    personaId: persona.id,
                    ageBand: personalContext.ageBand,
                    trainingDayCount: personalContext.trainingDayCount,
                    trainingDayNames: personalContext.trainingDayNames,
                    loggedMealDaysThisWeek: personalContext.loggedMealDaysThisWeek,
                    activeGoals: personalContext.activeGoals,
                });
                const goalActionReply = goalAction
                    ? `${goalAction.rationale}\n\nSuggested goal: **${goalAction.proposal.title}**\n\n${goalAction.proposal.description}\n\nSave it to Growth only if this feels realistic for you.`
                    : null;
                const request = {
                    message: next.text,
                    conversation: next.context.map(({ role, content }) => ({ role, content })),
                    ageBand: personalContext.ageBand,
                    locale: "en",
                    personaId: persona.id,
                    profileContext: auth.profile,
                    workoutMode: getTrainingMode(),
                    activityContext: personalContext.activityContext,
                    habits: habitDB.getAll(),
                    supplements: supplementDB.getAll(),
                    workouts: getWorkoutHistory(),
                    foods: getNutritionEntries(),
                    bodyStatsHistory: bodyStatsHistoryDB.getAll(),
                    wearable: getTodayActivity(),
                    waterMl: Number(dailyStatsDB.getToday()?.waterMl) || 0,
                    isPeriodDay: isPeriodRestDay(getLocalDateKey(), auth.profile).isPeriodDay,
                    ...personalContext,
                };
                const guideMatch = findGuideMatch(next.text);
                const replyWithTimeout = async () => {
                    if (goalActionReply)
                        return goalActionReply;
                    let timeoutId;
                    const timeoutPromise = new Promise((_, reject) => {
                        timeoutId = setTimeout(() => reject(new Error("Coach response timed out.")), 15000);
                    });
                    try {
                        return await Promise.race([coachProviders.reply(request), timeoutPromise]);
                    }
                    catch {
                        return await coachProviders.offline.reply(request);
                    }
                    finally {
                        if (timeoutId)
                            clearTimeout(timeoutId);
                    }
                };
                const response = await replyWithTimeout();
                if (generation !== chatGenerationRef.current)
                    return;
                setCoachStatus(getCoachRuntimeStatus());
                const assistantMsg = {
                    id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
                    role: "assistant",
                    content: response,
                    timestamp: new Date().toISOString(),
                    ...(goalAction ? { goalProposal: goalAction.proposal } : {}),
                    ...(guideMatch ? { exerciseGuide: guideMatch } : {}),
                };
                updateMessages([...messagesRef.current, assistantMsg]);
            }
            catch {
                if (generation !== chatGenerationRef.current)
                    return;
                setCoachStatus(getCoachRuntimeStatus());
                updateMessages([...messagesRef.current, {
                        id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
                        role: "assistant",
                        content: "I couldn't prepare a reply just now. Your saved chat is safe—try sending that message again.",
                        timestamp: new Date().toISOString(),
                    }]);
            }
            finally {
                if (generation === chatGenerationRef.current) {
                    processingRef.current = false;
                    responseTimerRef.current = null;
                    void processNextResponse();
                }
            }
        };
        void processNextResponse();
    };
    const handleSubmit = (e) => {
        e.preventDefault();
        sendMessage(input);
    };
    const saveProposedGoal = (messageId) => {
        const message = messagesRef.current.find(item => item.id === messageId);
        if (!message?.goalProposal || message.goalSaved)
            return;
        const proposal = message.goalProposal;
        const existing = growthDB.getState().goals.some(goal => !goal.completedAt && goal.domain === proposal.domain && goal.title === proposal.title);
        if (!existing) {
            growthDB.addGoal({ ...proposal, id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, createdAt: new Date().toISOString() });
        }
        updateMessages(messagesRef.current.map(item => item.id === messageId ? { ...item, goalSaved: true } : item));
    };
    // Render the small markdown subset as React text nodes so chat content is never parsed as HTML.
    const renderMessage = (text) => text.split(/(\*\*.*?\*\*|_.*?_|\n)/g).map((part, index) => {
        if (part === "\n")
            return <br key={index}/>;
        if (part.startsWith("**") && part.endsWith("**")) {
            return <strong className="font-semibold" key={index}>{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith("_") && part.endsWith("_")) {
            return <em className="opacity-80" key={index}>{part.slice(1, -1)}</em>;
        }
        return part;
    });
    const formatTime = (ts) => {
        try {
            return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        }
        catch {
            return "";
        }
    };
    return (<div className="h-dvh overflow-hidden flex flex-col bg-background">
      {/* Header */}
      <div className="shrink-0 bg-card/95 backdrop-blur-lg border-b border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/")} className="p-2 rounded-lg bg-secondary hover:bg-secondary/80 transition-all" aria-label="Back to home">
            <ArrowLeft size={18} className="text-foreground"/>
          </button>
          <div className="flex items-center gap-2">
            <div className={`w-9 h-9 rounded-full ${persona.accentBg} flex items-center justify-center`}>
              <PersonaIcon size={18} className={persona.accentText}/>
            </div>
            <div>
              <h1 className="text-sm font-semibold flex items-center gap-1 text-foreground">
                {persona.name} <Sparkles size={12} className={persona.accentText}/>
              </h1>
              <p className="text-xs text-muted-foreground">{persona.tagline}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={clearChat} className="p-2 rounded-lg bg-secondary hover:bg-destructive/20 transition-all" title="Clear chat">
              <Trash2 size={14} className="text-muted-foreground"/>
            </button>
            <div className={`flex items-center gap-1.5 text-[11px] font-medium ${persona.accentBg} ${persona.accentText} px-2.5 py-1.5 rounded-full`} title={coachStatus.message || "Your coaching stays on this device."}>
              <Zap size={12}/> {coachStatus.provider === "on-device" ? "GymTrainerAi · on this device" : coachStatus.provider === "python-core" ? "Python offline coach" : onDeviceEnabled && (auth.profile?.age || 18) >= 18 ? "Built-in coach · local fallback" : "Built-in offline coach"}
            </div>
          </div>
        </div>
      </div>

      {coachStatus.message && (<button onClick={() => navigate("/settings")} className="shrink-0 border-b border-border bg-secondary/60 px-4 py-2 text-left text-[11px] leading-relaxed text-muted-foreground">
          {coachStatus.message} <span className="font-semibold text-foreground">Review AI settings</span>
        </button>)}

      {/* Messages */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 space-y-4">
        {messages.map((msg) => (<div key={msg.id} className={`flex gap-2 ${msg.role === "user" ? "flex-row-reverse" : ""} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
            <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-1 ${msg.role === "assistant" ? persona.accentBg : "bg-primary/20"}`}>
              {msg.role === "assistant" ? <PersonaIcon size={14} className={persona.accentText}/> : <User size={14} className="text-primary"/>}
            </div>
            <div className={`min-w-0 max-w-[80%] rounded-2xl px-4 py-3 ${msg.role === "assistant"
                ? "bg-card border border-border rounded-bl-md"
                : `${persona.sendBg} ${persona.sendText} rounded-br-md`}`}>
              <div className={`text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] ${msg.role === "assistant" ? "text-foreground" : ""}`}>{renderMessage(msg.content)}</div>
              {msg.goalProposal && (<button onClick={() => saveProposedGoal(msg.id)} disabled={msg.goalSaved} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:cursor-default disabled:bg-primary/15 disabled:text-primary">
                  {msg.goalSaved ? <><Check size={14}/> Saved to Growth</> : <><MessageSquare size={14}/> Save goal to Growth</>}
                </button>)}
              {msg.exerciseGuide && (<button type="button" onClick={() => navigate(`/gym?guide=1&exercise=${encodeURIComponent(msg.exerciseGuide.id)}`)} className="mt-3 flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40">
                  <span className="inline-flex items-center gap-1.5"><Dumbbell size={14}/> Open {msg.exerciseGuide.label} in Exercise Guide</span>
                  <ArrowRight size={14} className="shrink-0 text-muted-foreground"/>
                </button>)}
              <p className={`text-[11px] mt-2 ${msg.role === "assistant" ? "text-muted-foreground" : "opacity-70"}`}>{formatTime(msg.timestamp)}</p>
            </div>
          </div>))}

        {isTyping && (<div className="flex gap-2 animate-in fade-in duration-200">
            <div className={`w-7 h-7 rounded-full ${persona.accentBg} flex items-center justify-center flex-shrink-0`}>
              <PersonaIcon size={14} className={persona.accentText}/>
            </div>
            <div className="bg-card border border-border rounded-2xl rounded-bl-md px-4 py-3">
              <div className="flex gap-1.5 items-center">
                <span className="text-xs text-muted-foreground mr-1">{persona.name} is thinking</span>
                <span className={`w-1.5 h-1.5 rounded-full ${persona.accentBg.replace("/20", "")} animate-bounce`} style={{ animationDelay: "0ms" }}/>
                <span className={`w-1.5 h-1.5 rounded-full ${persona.accentBg.replace("/20", "")} animate-bounce`} style={{ animationDelay: "150ms" }}/>
                <span className={`w-1.5 h-1.5 rounded-full ${persona.accentBg.replace("/20", "")} animate-bounce`} style={{ animationDelay: "300ms" }}/>
              </div>
            </div>
          </div>)}
        <div ref={scrollRef}/>
      </div>

      {/* Quick suggestions */}
      <div className="shrink-0 px-4 pb-2">
          <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
            <MessageSquare size={13}/> Explore a topic
          </p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[...new Set([...DEFAULT_QUICK_PROMPTS, ...(persona.suggestions || [])])].map((s) => (<button key={s} onClick={() => sendMessage(s)} className="min-h-10 text-xs px-3 rounded-full bg-secondary hover:bg-secondary/80 text-foreground transition-colors border border-border hover:border-primary/30 whitespace-nowrap flex-shrink-0">
                {s}
              </button>))}
          </div>
      </div>

      {/* Input */}
      <div className="z-10 shrink-0 bg-card/95 backdrop-blur-lg border-t border-border px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Message ${persona.name}…`} className="flex-1 bg-secondary rounded-xl px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary transition-all"/>
          <button type="submit" disabled={!input.trim()} className={`p-2.5 rounded-xl ${persona.sendBg} ${persona.sendText} transition-all hover:opacity-90 disabled:opacity-40`}>
            <Send size={16}/>
          </button>
        </form>
      </div>
    </div>);
};
export default ChatRoom;
