import { useState } from "react";
import { ArrowRight, Dumbbell, Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

const Login = () => {
    const auth = useAuth();
    const navigate = useNavigate();
    const isCloud = auth.authMode === "supabase";
    const [mode, setMode] = useState("login");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const minPasswordLen = isCloud ? 6 : 4;

    const submit = async event => {
        event.preventDefault();
        const trimmedEmail = email.trim();
        if (!trimmedEmail || !trimmedEmail.includes("@")) {
            setError("Please enter a valid email address.");
            return;
        }
        if (password.length < minPasswordLen) {
            setError(`Password must be at least ${minPasswordLen} characters.`);
            return;
        }
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const result = mode === "login"
                ? await auth.login(trimmedEmail, password)
                : await auth.signup(trimmedEmail, password);
            if (!result.ok) {
                setError(result.error || "Could not sign in. Please check your details and try again.");
                return;
            }
            if (result.emailConfirmationRequired) {
                setNotice("Account created! Check your email inbox to confirm your address, then sign in.");
                setMode("login");
                return;
            }
            navigate(result.needsOnboarding ? "/onboarding" : "/");
        }
        catch (err) {
            setError(err instanceof Error ? err.message : "Authentication failed. Please try again.");
        }
        finally {
            setBusy(false);
        }
    };

    return (<main className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-8 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md space-y-6">
        <header className="space-y-2 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <Dumbbell size={22}/>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Leveling</h1>
          <p className="text-sm text-muted-foreground">
            {mode === "login" ? "Welcome back. Sign in to continue training." : "Create your account and start leveling up."}
          </p>
        </header>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1" role="tablist" aria-label="Authentication mode">
            <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => { setMode("login"); setError(""); setNotice(""); }} className={`min-h-10 rounded-lg text-xs font-semibold transition ${mode === "login" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
              Sign in
            </button>
            <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => { setMode("signup"); setError(""); setNotice(""); }} className={`min-h-10 rounded-lg text-xs font-semibold transition ${mode === "signup" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
              Create account
            </button>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
              <span>Email</span>
              <span className="relative block">
                <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
                <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-input bg-background py-3 pl-9 pr-3 text-base text-foreground outline-none focus:ring-1 focus:ring-ring sm:text-sm"/>
              </span>
            </label>

            <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
              <span>Password</span>
              <span className="relative block">
                <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
                <input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder={`At least ${minPasswordLen} characters`} className="w-full rounded-xl border border-input bg-background py-3 pl-9 pr-11 text-base text-foreground outline-none focus:ring-1 focus:ring-ring sm:text-sm"/>
                <button type="button" onClick={() => setShowPassword(prev => !prev)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
                  {showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </span>
            </label>

            {error && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
            {notice && <p role="status" className="rounded-lg border border-primary/25 bg-primary/10 p-3 text-xs text-foreground">{notice}</p>}

            <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60">
              {busy ? (mode === "login" ? "Signing in…" : "Creating account…") : (mode === "login" ? "Sign in" : "Create account")} {!busy && <ArrowRight size={15}/>}
            </button>
          </form>

          <button type="button" onClick={() => navigate("/onboarding")} className="min-h-10 w-full rounded-xl text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">
            Skip login and continue offline
          </button>
        </section>

        <p className="flex items-start justify-center gap-2 px-2 text-center text-[11px] leading-relaxed text-muted-foreground">
          <ShieldCheck size={14} className="mt-0.5 shrink-0"/>
          <span>
            {isCloud
                ? "Secured by Supabase Auth & PostgreSQL with Row-Level Security."
                : "Offline local mode — add VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY to enable free cloud login."}
          </span>
        </p>
      </div>
    </main>);
};

export default Login;
