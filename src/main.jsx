import { createRoot } from "react-dom/client";
import "./index.css";
import { Capacitor } from "@capacitor/core";
import { initPythonRuntime } from "@/lib/pythonRuntime";
import { installErrorTracking } from "@/lib/errorTracking";
installErrorTracking();
const storedTheme = localStorage.getItem("app_theme");
document.documentElement.classList.toggle("dark", storedTheme === "dark");
document.documentElement.classList.toggle("light", storedTheme !== "dark");
if (import.meta.env.PROD && !Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => undefined);
    }, { once: true });
}
const root = createRoot(document.getElementById("root"));
root.render(<main className="python-engine-startup" role="status">Starting the offline Python engine…</main>);
initPythonRuntime().then(async () => {
    const { default: App } = await import("./App.jsx");
    root.render(<App />);
}).catch(error => {
    console.error("Local Python engine failed to start", error);
    root.render(<main className="python-engine-startup" role="alert">
        <h1>Could not start the offline engine</h1>
        <p>The app needs its bundled Python runtime to calculate plans and targets. Check that app files are complete, then reload.</p>
    </main>);
});
