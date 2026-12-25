import { useRef, useState } from "react";
import { ArrowLeft, Check, Crown, Download, Moon, Sun, Upload, Cpu, Watch } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { createLocalBackup, restoreLocalBackup } from "@/lib/localDatabase";
import { Capacitor } from "@capacitor/core";
import { Health } from "@capgo/capacitor-health";
import { downloadOnDeviceModel, getInitializedModelPath, getOnDeviceModelPath, isOnDeviceCoachEnabled, setOnDeviceCoachEnabled } from "@/lib/onDeviceCoach";
import { WEB_QWEN_DOWNLOAD_MB } from "@/lib/webQwenCoach";
import { wearableConnectionDB } from "@/lib/localDatabase";
import { useAuth } from "@/contexts/AuthContext";
import { isProActive } from "@/lib/subscription";
const SettingsPage = () => {
    const navigate = useNavigate();
    const { profile } = useAuth();
    const inputRef = useRef(null);
    const [theme, setTheme] = useState(() => localStorage.getItem("app_theme") === "dark" ? "dark" : "light");
    const [units, setUnits] = useState(() => localStorage.getItem("measurement_system") === "imperial" ? "imperial" : "metric");
    const [message, setMessage] = useState("");
    const [modelPath, setModelPath] = useState(getOnDeviceModelPath);
    const [modelEnabled, setModelEnabled] = useState(isOnDeviceCoachEnabled);
    const [downloadProgress, setDownloadProgress] = useState(null);
    const [healthConnected] = useState(() => !!wearableConnectionDB.get());
    const isAndroid = Capacitor.getPlatform() === "android";
    const isWebVersion = Capacitor.getPlatform() === "web";
    const selectTheme = (next) => {
        setTheme(next);
        localStorage.setItem("app_theme", next);
        document.documentElement.classList.toggle("light", next === "light");
        document.documentElement.classList.toggle("dark", next === "dark");
    };
    const selectUnits = (next) => {
        setUnits(next);
        localStorage.setItem("measurement_system", next);
    };
    const downloadModel = async () => {
        setDownloadProgress(0);
        setMessage("");
        try {
            const path = await downloadOnDeviceModel(setDownloadProgress);
            setModelPath(path);
            setModelEnabled(true);
            setMessage(isWebVersion ? "GymTrainerAi is ready in this browser. Your chat messages stay on this computer." : "On-device coach is ready. Your prompts stay on this phone.");
        }
        catch (error) {
            setModelEnabled(false);
            setOnDeviceCoachEnabled(false);
            setMessage(error instanceof Error ? `GymTrainerAi setup failed on this device: ${error.message}. The built-in offline coach still works.` : "GymTrainerAi setup failed on this device. The built-in offline coach still works.");
        }
        finally {
            setDownloadProgress(null);
        }
    };
    const toggleModel = async () => {
        const next = !modelEnabled;
        try {
            if (next && modelPath)
                await getInitializedModelPath();
        }
        catch (error) {
            setMessage(error instanceof Error ? `GymTrainerAi could not start here: ${error.message}. The built-in offline coach remains available.` : "GymTrainerAi could not start here. The built-in offline coach remains available.");
            return;
        }
        setOnDeviceCoachEnabled(next);
        setModelEnabled(next);
    };
    const exportBackup = () => {
        try {
            const blob = new Blob([JSON.stringify(createLocalBackup(), null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `levelup-backup-${new Date().toISOString().slice(0, 10)}.json`;
            link.click();
            URL.revokeObjectURL(url);
            setMessage("Backup downloaded to this device.");
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not create this backup.");
        }
    };
    const importBackup = async (file) => {
        if (!file)
            return;
        if (file.size > 10 * 1024 * 1024) {
            setMessage("This backup is larger than 10 MB and cannot be imported safely.");
            if (inputRef.current)
                inputRef.current.value = "";
            return;
        }
        if (!window.confirm("Importing a backup replaces the app’s local data on this device. Continue?")) {
            if (inputRef.current)
                inputRef.current.value = "";
            return;
        }
        try {
            restoreLocalBackup(JSON.parse(await file.text()));
            setMessage("Backup restored. Reloading the app…");
            window.setTimeout(() => window.location.reload(), 400);
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not read this backup.");
        }
        finally {
            if (inputRef.current)
                inputRef.current.value = "";
        }
    };
    return (<main className="mx-auto max-w-xl space-y-5 px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <button onClick={() => navigate("/profile")} className="flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16}/> Profile</button>
      <header>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">Preferences</p>
        <h1 className="mt-2 text-2xl font-bold">Settings & backup</h1>
        <p className="mt-1 text-sm text-muted-foreground">Keep the app comfortable and protect your local progress.</p>
      </header>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <div>
          <h2 className="text-sm font-semibold">Appearance</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {[{ id: "dark", label: "Dark", icon: Moon }, { id: "light", label: "Light", icon: Sun }].map(option => <button key={option.id} onClick={() => selectTheme(option.id)} aria-pressed={theme === option.id} className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border text-xs font-medium ${theme === option.id ? "border-primary bg-primary/10 text-primary" : "border-border bg-secondary/50 text-muted-foreground"}`}><option.icon size={15}/>{option.label}{theme === option.id && <Check size={14}/>}</button>)}
          </div>
        </div>
        <div>
          <h2 className="text-sm font-semibold">Units</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {[{ id: "metric", label: "Metric · kg, cm" }, { id: "imperial", label: "Imperial · lb, in" }].map(option => <button key={option.id} onClick={() => selectUnits(option.id)} aria-pressed={units === option.id} className={`min-h-11 rounded-xl border px-3 text-xs font-medium ${units === option.id ? "border-primary bg-primary/10 text-primary" : "border-border bg-secondary/50 text-muted-foreground"}`}>{option.label}</button>)}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-start gap-3"><Watch size={18} className="mt-0.5 text-primary"/><div><h2 className="text-sm font-semibold">Device activity & recovery</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{healthConnected ? "Connected activity and sleep summaries are stored on this device." : "Connect Apple Health or Health Connect from Home. Only steps, active calories, exercise minutes, workouts, and sleep duration are requested."} You can disconnect and clear saved summaries from Home. Read only; no heart rate data.</p></div></div>
        {Capacitor.getPlatform() === "android" && <button onClick={() => void Health.openHealthConnectSettings().catch(() => undefined)} className="min-h-10 rounded-lg bg-secondary px-3 text-xs font-medium">Manage Health Connect access</button>}
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-start gap-3">
          <Cpu size={18} className="mt-0.5 text-primary"/>
          <div>
            <h2 className="text-sm font-semibold">Optional on-device coach</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {isWebVersion
            ? `Use GymTrainerAi in this browser with WebGPU. The first setup downloads about ${WEB_QWEN_DOWNLOAD_MB} MB of quantized model files and caches them in this browser. Prompts stay on this computer; only model files are fetched online. WebGPU and extra system memory are required, so some mobile browsers cannot run it.`
            : "Download GymTrainerAi (~347 MB) once to run a local language model on this phone. Setup needs internet once; no account or hosted inference is used. CPU inference may use around 1 GB of memory, so lower-memory phones may fall back."} Each installation has its own model and settings. The built-in offline coach remains available on every supported device.
            </p>
          </div>
        </div>
        {(profile?.age || 18) < 18 ? (<p className="rounded-lg bg-secondary/50 p-3 text-xs text-muted-foreground">The on-device language model is available for adult profiles only. The family-friendly offline coach remains available.</p>) : !isProActive() ? (<button type="button" onClick={() => navigate("/upgrade")} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"><Crown size={15}/> Unlock neural GymTrainerAi · ₹1/day</button>) : !Capacitor.isNativePlatform() && !isWebVersion ? (<p className="rounded-lg bg-secondary/50 p-3 text-xs text-muted-foreground">On-device GymTrainerAi is unavailable on this platform. The offline coach remains available.</p>) : modelPath ? (<>
            <p className="text-[10px] text-muted-foreground">{modelEnabled ? "GymTrainerAi is selected here; the app verifies it when you send a coach message." : isWebVersion ? "GymTrainerAi was set up in this browser. It is not shared with other browsers or devices." : "GymTrainerAi setup is saved on this phone. It is not shared with other installs."}</p>
            <button onClick={() => void toggleModel()} className="min-h-11 w-full rounded-xl bg-secondary px-4 text-sm font-medium">{modelEnabled ? "Use built-in offline coach" : isWebVersion ? "Enable GymTrainerAi for this browser" : "Enable GymTrainerAi on this phone"}</button>
            <p className="text-[10px] text-muted-foreground">{isWebVersion ? "Model files stay in this browser cache; clearing site data removes them." : "Model files are saved on this phone; uninstalling or clearing app data removes them."}</p>
          </>) : (<button onClick={() => void downloadModel()} disabled={downloadProgress !== null} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            <Download size={15}/>{downloadProgress !== null ? `Downloading ${Math.round(downloadProgress)}%` : isWebVersion ? `Download GymTrainerAi for web · ~${WEB_QWEN_DOWNLOAD_MB} MB` : "Download GymTrainerAi · 347 MB"}
          </button>)}
        {downloadProgress !== null && <progress className="h-2 w-full accent-primary" value={downloadProgress} max={100}/>}
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div><h2 className="text-sm font-semibold">Back up your progress</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Your profile, workouts, food log, and coach chat stay on this device. Export a file before changing phones or clearing app data.</p></div>
        <button onClick={exportBackup} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"><Download size={16}/>Export backup</button>
        <button onClick={() => inputRef.current?.click()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-secondary px-4 text-sm font-medium text-foreground"><Upload size={16}/>Import backup</button>
        <input ref={inputRef} type="file" accept="application/json,.json" className="hidden" onChange={event => { void importBackup(event.target.files?.[0]); }}/>
        {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
      </section>

      <p className="rounded-xl bg-secondary/40 p-3 text-[10px] leading-relaxed text-muted-foreground">This is an offline prototype with optional read-only device activity and an optional on-device model. No health or coach data is sent to a server. Keep your backup somewhere private; it may contain personal profile and activity information.</p>
    </main>);
};
export default SettingsPage;
