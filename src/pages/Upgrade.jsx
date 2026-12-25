import { useState } from "react";
import { ArrowLeft, Check, Crown, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
    PLANS,
    activateProSubscription,
    cancelSubscription,
    getDaysRemaining,
    getRazorpayKeyId,
    getSubscription,
    startRazorpayCheckout,
} from "@/lib/subscription";
import { setOnDeviceCoachEnabled } from "@/lib/onDeviceCoach";

const FREE_FEATURES = [
    "Workout logging, Rest Timer & Wake Lock",
    "Repeat Last Workout & 30-day weight trend",
    "Indian-diet food log & quick-add water/protein",
    "Built-in offline GymTrainerAi coach (0 MB)",
];

const PRO_FEATURES = [
    "On-device neural GymTrainerAi LLM access",
    "Smart AI plan, macro & deload proposals",
    "Advanced weekly consistency & PR tracking",
    "Priority real-life coach check-ins (upcoming)",
];

const Upgrade = () => {
    const navigate = useNavigate();
    const { profile } = useAuth();
    const [selectedPlan, setSelectedPlan] = useState("pro_yearly");
    const [subscription, setSubscription] = useState(() => getSubscription());
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [showProtoModal, setShowProtoModal] = useState(false);
    const hasLiveTestKey = Boolean(getRazorpayKeyId());

    const handlePay = async () => {
        setBusy(true);
        setMessage("");
        try {
            const result = await startRazorpayCheckout({
                planId: selectedPlan,
                userName: profile?.name || "Gym Member",
            });
            if (result.fallbackToPrototype) {
                setShowProtoModal(true);
            }
            else {
                setSubscription(result.subscription);
                setMessage("Pro unlocked via Razorpay Test Mode!");
            }
        }
        catch (err) {
            setMessage(err instanceof Error ? err.message : "Could not complete checkout.");
        }
        finally {
            setBusy(false);
        }
    };

    const confirmPrototypePayment = () => {
        const sub = activateProSubscription(selectedPlan, `proto_${Date.now()}`, "prototype");
        setSubscription(sub);
        setShowProtoModal(false);
        setMessage(`Prototype checkout complete — ${PLANS[selectedPlan].name} is now active locally.`);
    };

    const handleCancel = () => {
        setOnDeviceCoachEnabled(false);
        setSubscription(cancelSubscription());
        setMessage("Subscription cancelled. Switched back to the free offline coach.");
    };

    return (<main className="mx-auto max-w-xl space-y-5 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-muted-foreground">
        <ArrowLeft size={16}/> Back
      </button>

      <header className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[11px] font-semibold text-foreground">
          <Crown size={13}/> Leveling Pro
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">A real-life coach for ₹1 a day</h1>
        <p className="text-sm text-muted-foreground">
          Keep the built-in offline coach free forever, or unlock neural GymTrainerAi and upcoming real-coach check-ins.
        </p>
      </header>

      {subscription.active && (<section className="rounded-2xl border border-primary/40 bg-primary/10 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground"><Crown size={15}/> Pro active</span>
            <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">{subscription.mode === "razorpay-test" ? "Razorpay Test" : "Local Prototype"}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {subscription.planName} · Payment ref: <span className="font-mono">{subscription.paymentId}</span>
          </p>
          <p className="text-xs text-muted-foreground">Valid until {new Date(subscription.expiresAt).toLocaleDateString()} ({getDaysRemaining(subscription)} {getDaysRemaining(subscription) === 1 ? "day" : "days"} left).</p>
          <button type="button" onClick={handleCancel} className="mt-2 min-h-10 rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground">
            Cancel prototype plan
          </button>
        </section>)}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Choose a plan">
        {Object.values(PLANS).map(plan => {
            const selected = selectedPlan === plan.id;
            return (<button key={plan.id} type="button" aria-pressed={selected} onClick={() => setSelectedPlan(plan.id)} className={`relative rounded-2xl border p-4 text-left transition ${selected ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/40"}`}>
              {plan.badge && <span className="absolute right-3 top-3 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">{plan.badge}</span>}
              <p className="text-xs font-medium text-muted-foreground">{plan.name}</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{plan.priceLabel}<span className="ml-1 text-xs font-normal text-muted-foreground">{plan.cadence}</span></p>
              <p className="mt-2 text-xs text-muted-foreground">{plan.description}</p>
            </button>);
        })}
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Zap size={13}/> Free forever</p>
          <ul className="space-y-2 text-xs text-muted-foreground">
            {FREE_FEATURES.map(item => <li key={item} className="flex items-start gap-2"><Check size={14} className="mt-0.5 shrink-0 text-foreground"/><span>{item}</span></li>)}
          </ul>
        </div>
        <div className="rounded-2xl border border-primary/30 bg-card p-4 space-y-2.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground"><Sparkles size={13}/> Included in Pro</p>
          <ul className="space-y-2 text-xs text-foreground">
            {PRO_FEATURES.map(item => <li key={item} className="flex items-start gap-2"><Check size={14} className="mt-0.5 shrink-0 text-primary"/><span>{item}</span></li>)}
          </ul>
        </div>
      </section>

      {!subscription.active && (<button type="button" disabled={busy} onClick={() => void handlePay()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60">
          {busy ? "Opening checkout…" : `Upgrade with Razorpay · ${PLANS[selectedPlan].priceLabel}${PLANS[selectedPlan].cadence}`}
        </button>)}

      {message && <p role="status" className="rounded-xl border border-border bg-secondary/60 p-3 text-xs text-foreground">{message}</p>}

      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
        <ShieldCheck size={14} className="mt-0.5 shrink-0"/>
        <span>
          {hasLiveTestKey
            ? "Razorpay Test Mode enabled via VITE_RAZORPAY_KEY_ID. Before taking real money, verify payment signatures on a backend server."
            : "Local prototype mode — no real money is charged. Add VITE_RAZORPAY_KEY_ID (rzp_test_...) in .env to open Razorpay Test Checkout."}
        </span>
      </p>

      {showProtoModal && (<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="proto-checkout-title">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Razorpay Prototype Checkout</p>
              <h2 id="proto-checkout-title" className="text-lg font-semibold">{PLANS[selectedPlan].name}</h2>
              <p className="text-2xl font-bold tabular-nums">{PLANS[selectedPlan].priceLabel}<span className="ml-1 text-xs font-normal text-muted-foreground">{PLANS[selectedPlan].cadence}</span></p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Simulated local test payment (UPI / Card / Netbanking). No real charge is made because <code className="rounded bg-secondary px-1">VITE_RAZORPAY_KEY_ID</code> is not set.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowProtoModal(false)} className="min-h-11 flex-1 rounded-xl border border-border text-sm font-medium">Cancel</button>
              <button type="button" onClick={confirmPrototypePayment} className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-semibold text-primary-foreground">Simulate Pay</button>
            </div>
          </div>
        </div>)}
    </main>);
};

export default Upgrade;
