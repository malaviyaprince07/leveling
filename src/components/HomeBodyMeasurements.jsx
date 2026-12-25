import { useEffect, useState } from "react";
import { Ruler, Weight } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { bodyStatsHistoryDB } from "@/lib/localDatabase";
import { getLocalDateKey } from "@/lib/foodDatabase";
import { runPythonCore } from "@/lib/pythonRuntime";
import { pushBodyStatToCloud } from "@/lib/cloudSync";
export default function HomeBodyMeasurements() {
    const { profile, sessionUser, updateProfile } = useAuth();
    const [editing, setEditing] = useState(false);
    const [weight, setWeight] = useState(String(profile?.weight || ""));
    const [height, setHeight] = useState(String(profile?.height || ""));
    const [error, setError] = useState("");
    useEffect(() => {
        if (profile?.weight && profile.height && bodyStatsHistoryDB.getAll().length === 0)
            bodyStatsHistoryDB.add({ date: getLocalDateKey(), weight: profile.weight, height: profile.height });
    }, [profile?.weight, profile?.height]);
    const w = Number(profile?.weight || 0), h = Number(profile?.height || 0);
    const allHistory = bodyStatsHistoryDB.getAll();
    const latest = allHistory.at(-1);
    const cutoff30 = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const trendPoints = allHistory
        .filter(item => {
            const ts = new Date(`${item.date}T00:00:00`).getTime();
            return Number.isFinite(ts) && ts >= cutoff30 && Number(item.weight) >= 30 && Number(item.weight) <= 350;
        })
        .slice(-30);
    const chartWidth = 280;
    const chartHeight = 64;
    const chartPad = 8;
    const weights = trendPoints.map(item => Number(item.weight));
    const minW = weights.length ? Math.min(...weights) : 0;
    const maxW = weights.length ? Math.max(...weights) : 0;
    const spanW = Math.max(0.5, maxW - minW);
    const coords = trendPoints.map((item, idx) => {
        const x = trendPoints.length === 1
            ? chartWidth / 2
            : chartPad + (idx / (trendPoints.length - 1)) * (chartWidth - chartPad * 2);
        const y = chartHeight - chartPad - ((Number(item.weight) - minW) / spanW) * (chartHeight - chartPad * 2);
        return { x, y, date: item.date, weight: Number(item.weight) };
    });
    const linePath = coords.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const delta30 = trendPoints.length >= 2 ? Number(trendPoints.at(-1).weight) - Number(trendPoints[0].weight) : null;
    const save = () => {
        const result = runPythonCore("validateMeasurements", { weight, height });
        if (!result.ok) {
            setError(result.message);
            return;
        }
        const statEntry = { date: getLocalDateKey(), weight: result.weight, height: result.height };
        bodyStatsHistoryDB.add(statEntry);
        void pushBodyStatToCloud(sessionUser?.id, statEntry);
        updateProfile({ weight: result.weight, height: result.height });
        setEditing(false);
        setError("");
    };
    if (profile && profile.age < 18)
        return null;
    return <section aria-label="Body measurements and progress" className="space-y-3 rounded-2xl border border-border bg-card p-4">
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold">Body measurements</h2><p className="mt-1 text-[11px] text-muted-foreground">Optional · saved on this device</p></div><button type="button" onClick={() => { setWeight(String(w || "")); setHeight(String(h || "")); setEditing(value => !value); }} className="min-h-9 rounded-lg border border-border px-3 text-xs font-semibold">{editing ? "Close" : w && h ? "Log update" : "Add stats"}</button></div>
    <div className="grid grid-cols-2 gap-2"><div className="rounded-xl bg-secondary/45 p-3"><p className="flex items-center gap-1 text-[11px] text-muted-foreground"><Ruler size={11}/> Height</p><p className="mt-1 text-lg font-semibold">{h >= 120 && h <= 230 ? `${h} cm` : "Not set"}</p></div><div className="rounded-xl bg-secondary/45 p-3"><p className="flex items-center gap-1 text-[11px] text-muted-foreground"><Weight size={11}/> Current weight</p><p className="mt-1 text-lg font-semibold">{w >= 30 && w <= 350 ? `${w} kg` : "Not set"}</p></div></div>
    {coords.length >= 2 && <div className="rounded-xl bg-secondary/35 p-3">
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className="font-medium text-muted-foreground">30-day weight trend</span>
        <span className="tabular-nums font-semibold text-foreground">{delta30 !== null ? `${delta30 > 0 ? "+" : ""}${delta30.toFixed(1)} kg` : ""}</span>
      </div>
      <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="h-16 w-full text-foreground" role="img" aria-label={`Weight trend over ${coords.length} logged days`}>
        <path d={linePath} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        {coords.map(pt => <circle key={pt.date} cx={pt.x} cy={pt.y} r="3" fill="currentColor"/>)}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{trendPoints[0].date} · {Number(trendPoints[0].weight).toFixed(1)} kg</span>
        <span>{trendPoints.at(-1).date} · {Number(trendPoints.at(-1).weight).toFixed(1)} kg</span>
      </div>
    </div>}
    <p className="text-[11px] text-muted-foreground">{latest ? `Last logged ${latest.date}` : "Log updates on different days to see your trend."}</p>
    {editing && <div className="grid grid-cols-2 gap-2"><label className="text-[11px] text-muted-foreground">Weight (kg)<input type="number" min="30" max="350" step="0.1" value={weight} onChange={e => setWeight(e.target.value)} className="mt-1 w-full rounded-lg bg-secondary px-3 py-2 text-xs text-foreground"/></label><label className="text-[11px] text-muted-foreground">Height (cm)<input type="number" min="120" max="230" step="0.1" value={height} onChange={e => setHeight(e.target.value)} className="mt-1 w-full rounded-lg bg-secondary px-3 py-2 text-xs text-foreground"/></label><button type="button" onClick={save} className="col-span-2 min-h-10 rounded-lg bg-primary text-xs font-semibold text-primary-foreground">Save measurements</button>{error && <p role="alert" className="col-span-2 text-xs text-destructive">{error}</p>}</div>}
  </section>;
}
