import { useState } from "react";
import { Rotate3D } from "lucide-react";

/**
 * Consistent single-character studio pose renderer with fast offline 2D / 3D orbit view.
 * Zero WebGL/Three.js overhead — runs at 60fps on every Android phone & works 100% offline.
 *
 * Joint coordinates in a 220x130 viewBox (floor y = 108).
 */

const POSES = {
    // --- Standing & Yoga Poses ---
    prayer: { head: [110, 26], shoulder: [110, 44], hip: [110, 72], elbow: [118, 54], hand: [120, 44], knee: [110, 90], foot: [110, 108], knee2: [106, 90], foot2: [106, 108] },
    archUp: { head: [102, 24], shoulder: [108, 42], hip: [112, 72], elbow: [100, 24], hand: [92, 11], knee: [112, 90], foot: [112, 108], knee2: [108, 90], foot2: [108, 108] },
    forwardFold: { head: [126, 86], shoulder: [122, 69], hip: [102, 62], elbow: [120, 88], hand: [118, 106], knee: [104, 86], foot: [104, 108], knee2: [100, 86], foot2: [100, 108] },
    lowLunge: { head: [128, 50], shoulder: [122, 64], hip: [104, 84], elbow: [124, 85], hand: [126, 106], knee: [126, 82], foot: [128, 108], knee2: [74, 103], foot2: [48, 106] },
    plankHigh: { head: [164, 58], shoulder: [148, 66], hip: [102, 82], elbow: [148, 86], hand: [148, 106], knee: [72, 94], foot: [42, 106], knee2: [72, 94], foot2: [42, 106] },
    plankMid: { head: [165, 71], shoulder: [147, 77], hip: [101, 87], elbow: [136, 88], hand: [147, 106], knee: [72, 96], foot: [42, 106], knee2: [72, 96], foot2: [42, 106] },
    plankLow: { head: [166, 84], shoulder: [146, 88], hip: [100, 92], elbow: [132, 94], hand: [146, 106], knee: [72, 99], foot: [42, 106], knee2: [72, 99], foot2: [42, 106] },
    inclinePushup: { head: [160, 40], shoulder: [146, 50], hip: [98, 76], elbow: [146, 66], hand: [152, 74], knee: [70, 92], foot: [42, 106], knee2: [70, 92], foot2: [42, 106] },
    ashtanga: { head: [166, 98], shoulder: [148, 96], hip: [108, 76], elbow: [136, 88], hand: [146, 106], knee: [86, 104], foot: [54, 106], knee2: [86, 104], foot2: [54, 106] },
    cobra: { head: [158, 56], shoulder: [148, 72], hip: [104, 102], elbow: [142, 88], hand: [146, 106], knee: [72, 104], foot: [42, 106], knee2: [72, 104], foot2: [42, 106] },
    downDog: { head: [134, 72], shoulder: [138, 66], hip: [108, 38], elbow: [152, 86], hand: [168, 106], knee: [78, 74], foot: [52, 106], knee2: [78, 74], foot2: [52, 106] },
    childsPose: { head: [152, 98], shoulder: [132, 92], hip: [78, 86], elbow: [156, 103], hand: [176, 106], knee: [94, 104], foot: [62, 106], knee2: [94, 104], foot2: [62, 106] },
    catCow: { head: [154, 62], shoulder: [140, 68], hip: [84, 66], elbow: [140, 88], hand: [140, 106], knee: [84, 88], foot: [60, 106], knee2: [84, 88], foot2: [60, 106] },
    seatedMeditate: { head: [110, 38], shoulder: [110, 56], hip: [110, 96], elbow: [122, 76], hand: [134, 90], knee: [136, 102], foot: [114, 105], knee2: [84, 102], foot2: [106, 105] },
    seatedTwist: { head: [114, 38], shoulder: [118, 56], hip: [110, 96], elbow: [92, 68], hand: [78, 92], knee: [136, 102], foot: [114, 105], knee2: [84, 102], foot2: [106, 105] },
    savasana: { head: [54, 98], shoulder: [74, 100], hip: [118, 100], elbow: [86, 105], hand: [104, 106], knee: [146, 101], foot: [176, 104], knee2: [148, 101], foot2: [178, 104] },
    legsUpWall: { head: [66, 98], shoulder: [84, 100], hip: [132, 100], elbow: [92, 104], hand: [108, 105], knee: [144, 62], foot: [148, 22], knee2: [148, 62], foot2: [152, 22] },
    suptaBaddha: { head: [66, 98], shoulder: [84, 99], hip: [124, 100], elbow: [94, 104], hand: [112, 105], knee: [142, 90], foot: [158, 106], knee2: [148, 94], foot2: [158, 106] },
    birdDog: { head: [154, 62], shoulder: [140, 68], hip: [84, 68], elbow: [164, 62], hand: [184, 58], knee: [84, 88], foot: [60, 106], knee2: [58, 66], foot2: [32, 64] },
    boatPose: { head: [78, 56], shoulder: [88, 70], hip: [110, 98], elbow: [110, 74], hand: [132, 72], knee: [134, 72], foot: [156, 52], knee2: [136, 76], foot2: [158, 56] },

    // --- Home, Women's & Strength Poses ---
    standing: { head: [110, 26], shoulder: [110, 44], hip: [110, 74], elbow: [112, 62], hand: [114, 78], knee: [110, 91], foot: [110, 108], knee2: [106, 91], foot2: [106, 108] },
    squatHalf: { head: [116, 38], shoulder: [112, 54], hip: [96, 80], elbow: [128, 56], hand: [144, 54], knee: [124, 88], foot: [112, 108], knee2: [120, 88], foot2: [108, 108] },
    squatDeep: { head: [118, 48], shoulder: [112, 64], hip: [86, 88], elbow: [130, 64], hand: [148, 60], knee: [126, 86], foot: [112, 108], knee2: [122, 86], foot2: [108, 108] },
    hinge: { head: [140, 48], shoulder: [126, 56], hip: [94, 70], elbow: [128, 76], hand: [130, 92], knee: [108, 90], foot: [106, 108], knee2: [104, 90], foot2: [102, 108] },
    lungeDeep: { head: [112, 42], shoulder: [112, 58], hip: [112, 82], elbow: [118, 74], hand: [122, 88], knee: [136, 84], foot: [138, 108], knee2: [88, 102], foot2: [66, 106] },
    splitSquat: { head: [118, 46], shoulder: [118, 62], hip: [114, 86], elbow: [124, 76], hand: [126, 88], knee: [138, 86], foot: [140, 108], knee2: [86, 94], foot2: [60, 80] },
    wallSit: { head: [98, 44], shoulder: [98, 62], hip: [98, 86], elbow: [114, 76], hand: [128, 84], knee: [130, 86], foot: [130, 108], knee2: [126, 86], foot2: [126, 108] },
    supineRest: { head: [66, 98], shoulder: [84, 100], hip: [122, 100], elbow: [98, 104], hand: [116, 105], knee: [142, 80], foot: [158, 106], knee2: [146, 80], foot2: [162, 106] },
    gluteBridge: { head: [66, 98], shoulder: [84, 98], hip: [122, 74], elbow: [102, 104], hand: [120, 105], knee: [144, 68], foot: [156, 106], knee2: [148, 68], foot2: [160, 106] },
    clamshell: { head: [64, 94], shoulder: [82, 96], hip: [118, 98], elbow: [78, 106], hand: [94, 104], knee: [136, 76], foot: [158, 98], knee2: [138, 94], foot2: [158, 104] },
    sideLegLift: { head: [64, 94], shoulder: [82, 96], hip: [118, 98], elbow: [78, 106], hand: [94, 104], knee: [148, 80], foot: [176, 62], knee2: [148, 100], foot2: [176, 104] },
    deadBug: { head: [66, 98], shoulder: [84, 100], hip: [124, 100], elbow: [90, 74], hand: [92, 50], knee: [126, 72], foot: [148, 70], knee2: [152, 92], foot2: [176, 98] },
    pilatesHundred: { head: [72, 78], shoulder: [86, 88], hip: [118, 98], elbow: [108, 88], hand: [130, 86], knee: [136, 74], foot: [158, 72], knee2: [138, 76], foot2: [160, 74] },
    legRaiseUp: { head: [66, 98], shoulder: [84, 100], hip: [124, 100], elbow: [96, 104], hand: [112, 105], knee: [128, 66], foot: [130, 34], knee2: [132, 66], foot2: [134, 34] },
    pressStart: { head: [110, 26], shoulder: [110, 44], hip: [110, 74], elbow: [124, 52], hand: [126, 38], knee: [110, 91], foot: [110, 108], knee2: [106, 91], foot2: [106, 108] },
    pressTop: { head: [110, 26], shoulder: [110, 44], hip: [110, 74], elbow: [114, 28], hand: [116, 12], knee: [110, 91], foot: [110, 108], knee2: [106, 91], foot2: [106, 108] },
    curlTop: { head: [110, 26], shoulder: [110, 44], hip: [110, 74], elbow: [114, 62], hand: [126, 46], knee: [110, 91], foot: [110, 108], knee2: [106, 91], foot2: [106, 108] },
    rowPull: { head: [138, 48], shoulder: [124, 58], hip: [94, 72], elbow: [108, 60], hand: [112, 70], knee: [106, 90], foot: [104, 108], knee2: [102, 90], foot2: [100, 108] },
    cardioRun: { head: [118, 28], shoulder: [114, 46], hip: [108, 72], elbow: [128, 56], hand: [138, 46], knee: [132, 74], foot: [128, 96], knee2: [86, 86], foot2: [68, 104] },
    skater: { head: [124, 34], shoulder: [116, 52], hip: [104, 76], elbow: [136, 62], hand: [148, 54], knee: [124, 88], foot: [120, 108], knee2: [78, 88], foot2: [54, 98] },
    stepTouch: { head: [114, 26], shoulder: [112, 44], hip: [110, 74], elbow: [126, 58], hand: [136, 48], knee: [124, 90], foot: [130, 108], knee2: [94, 90], foot2: [88, 108] },
};

const SURYA_SEQUENCE = [
    "prayer", "archUp", "forwardFold", "lowLunge", "plankHigh", "ashtanga",
    "cobra", "downDog", "lowLunge", "forwardFold", "archUp", "prayer",
];

/** Exercises that benefit especially from 3D angle inspection (hip/knee/elbow/rotation depth). */
export function supports3DView(exercise) {
    const name = String(exercise?.name || "").toLowerCase();
    const cat = String(exercise?.category || "").toLowerCase();
    return cat === "yoga" || /squat|lunge|pushup|dand|baithak|bridge|clamshell|bird-dog|dead bug|pilates|plank|deadlift|row|press|skater|wall sit/.test(name);
}

function getPoseKey(exercise, stepText = "", stepIndex = 0, totalSteps = 1) {
    const name = String(exercise?.name || "").toLowerCase();
    const text = String(stepText || "").toLowerCase();
    const cat = String(exercise?.category || "").toLowerCase();

    if (/surya namaskar|sun salutation/.test(name)) {
        return SURYA_SEQUENCE[stepIndex % SURYA_SEQUENCE.length];
    }

    if (/savasana/.test(text)) return "savasana";
    if (/boat|navasana/.test(text)) return "boatPose";
    if (/twist/.test(text)) return "seatedTwist";
    if (/child/.test(text)) return "childsPose";
    if (/cat-cow/.test(text)) return "catCow";
    if (/baddha konasana/.test(text)) return "suptaBaddha";
    if (/legs up the wall|viparita/.test(text)) return "legsUpWall";
    if (/knees-to-chest|apanasana/.test(text)) return "deadBug";
    if (/downward/.test(text)) return "downDog";
    if (/cobra|bhujanga/.test(text)) return "cobra";
    if (/plank|chaturanga/.test(text)) return /lower|mid/.test(text) ? "plankMid" : "plankHigh";
    if (/pranayama|anulom|bhramari|seated/.test(text + " " + name)) return "seatedMeditate";
    if (/warrior/.test(text)) return "lungeDeep";
    if (/chair/.test(text) && /yoga|vinyasa/.test(name)) return "squatHalf";
    if (/bird-dog/.test(name)) return stepIndex === 0 ? "catCow" : "birdDog";

    if (/incline|knee pushup/.test(name)) return stepIndex === 1 ? "plankMid" : "inclinePushup";
    if (/pushup|dand/.test(name)) {
        if (/dand/.test(text) && /cobra/.test(text)) return "cobra";
        return ["plankHigh", "plankMid", "plankLow", "plankHigh", "plankHigh"][stepIndex % 5];
    }
    if (/plank/.test(name)) return "plankHigh";
    if (/clamshell|side-lying/.test(name)) return /straight|lift/.test(text) ? "sideLegLift" : "clamshell";
    if (/glute bridge|hip thrust/.test(name)) return stepIndex === 0 || stepIndex === totalSteps - 1 ? "supineRest" : "gluteBridge";
    if (/pilates/.test(name)) return stepIndex === 0 ? "supineRest" : "pilatesHundred";
    if (/dead bug|leg raise|crunch|sit-up/.test(name)) return stepIndex === 0 ? "supineRest" : stepIndex === 2 ? "legRaiseUp" : "deadBug";
    if (/bulgarian|split squat/.test(name)) return stepIndex === 0 ? "standing" : "splitSquat";
    if (/squat|baithak/.test(name)) return ["standing", "squatHalf", "squatDeep", "standing", "squatHalf"][stepIndex % 5];
    if (/wall sit/.test(name)) return stepIndex === 0 ? "standing" : "wallSit";
    if (/lunge/.test(name)) return stepIndex === 0 ? "standing" : "lungeDeep";
    if (/deadlift|rdl/.test(name)) return stepIndex === 0 || stepIndex === totalSteps - 1 ? "standing" : "hinge";
    if (/row|face pull/.test(name)) return stepIndex === 0 ? "hinge" : "rowPull";
    if (/shoulder press|overhead/.test(name)) return stepIndex === 1 || stepIndex === 2 ? "pressTop" : "pressStart";
    if (/curl/.test(name)) return stepIndex === 1 || stepIndex === 2 ? "curlTop" : "standing";
    if (/bench press/.test(name)) return stepIndex === 2 ? "plankLow" : "supineRest";
    if (/high knees|skater/.test(name)) return /skater/.test(text) || stepIndex === 1 ? "skater" : "cardioRun";
    if (/step touch/.test(name)) return stepIndex % 2 === 0 ? "standing" : "stepTouch";
    if (cat === "cardio" || /burpee|jump/.test(name)) return stepIndex % 2 === 0 ? "standing" : "cardioRun";

    if (cat === "yoga") return ["seatedMeditate", "catCow", "childsPose", "prayer"][stepIndex % 4];
    if (cat === "core") return stepIndex % 2 === 0 ? "supineRest" : "deadBug";
    if (cat === "legs") return stepIndex % 2 === 0 ? "standing" : "squatHalf";
    if (cat === "back") return stepIndex % 2 === 0 ? "standing" : "rowPull";
    if (cat === "shoulders") return stepIndex % 2 === 0 ? "pressStart" : "pressTop";
    if (cat === "arms") return stepIndex % 2 === 0 ? "standing" : "curlTop";
    return stepIndex % 2 === 0 ? "standing" : "squatHalf";
}

function breathBadgeClasses(phase) {
    if (phase === "inhale") return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    if (phase === "exhale") return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30";
    return "bg-secondary text-muted-foreground border-border";
}

const ANGLES_3D = [
    { id: "side", label: "Side", rotX: 0, rotY: 0 },
    { id: "iso", label: "3/4 3D", rotX: 16, rotY: -28 },
    { id: "front", label: "Angle", rotX: 10, rotY: 32 },
    { id: "top", label: "Top", rotX: 48, rotY: 0 },
];

export default function ExerciseStepVisual({ exercise, stepText = "", stepIndex = 0, totalSteps = 1, compact = false, breathCue = null }) {
    const [mode3D, setMode3D] = useState(false);
    const [angleIdx, setAngleIdx] = useState(1);
    const poseKey = getPoseKey(exercise, stepText, stepIndex, totalSteps);
    const p = POSES[poseKey] || POSES.standing;
    const isYoga = String(exercise?.category || "").toLowerCase() === "yoga";
    const show3DButton = !compact && supports3DView(exercise);
    const activeAngle = ANGLES_3D[angleIdx];

    const stageTransform = mode3D
        ? `perspective(620px) rotateX(${activeAngle.rotX}deg) rotateY(${activeAngle.rotY}deg)`
        : "none";

    return (<div className={`relative overflow-hidden rounded-xl border border-border bg-secondary/45 ${compact ? "h-16 w-20 shrink-0" : "h-48 w-full sm:h-56"}`}>
      <div className="h-full w-full" style={{ transform: stageTransform, transformStyle: "preserve-3d", transition: "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
        <svg viewBox="0 0 220 130" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={`studio-bg-${compact ? "s" : "l"}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.03"/>
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.09"/>
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="220" height="130" fill={`url(#studio-bg-${compact ? "s" : "l"})`}/>
          {/* Subtle 3D perspective floor grid when 3D view is active */}
          {mode3D && !compact && (
            <g stroke="currentColor" strokeOpacity="0.12" strokeWidth="1">
              <line x1="20" y1="114" x2="200" y2="114"/>
              <line x1="34" y1="106" x2="186" y2="106"/>
              <line x1="48" y1="98" x2="172" y2="98"/>
              <line x1="60" y1="98" x2="36" y2="122"/>
              <line x1="110" y1="98" x2="110" y2="122"/>
              <line x1="160" y1="98" x2="184" y2="122"/>
            </g>
          )}
          <line x1="12" y1="110" x2="208" y2="110" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.5"/>
          <rect x="28" y="106.5" width="164" height="5" rx="2.5" fill="currentColor" fillOpacity={isYoga ? "0.28" : "0.18"}/>

          {/* Back leg */}
          <g stroke="currentColor" strokeOpacity="0.42" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" style={{ transition: "all 400ms ease-in-out" }}>
            <line x1={p.hip[0]} y1={p.hip[1]} x2={p.knee2[0]} y2={p.knee2[1]}/>
            <line x1={p.knee2[0]} y1={p.knee2[1]} x2={p.foot2[0]} y2={p.foot2[1]}/>
          </g>

          {/* Torso & head */}
          <g stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" style={{ transition: "all 400ms ease-in-out" }}>
            <line x1={p.shoulder[0]} y1={p.shoulder[1]} x2={p.hip[0]} y2={p.hip[1]}/>
          </g>
          <circle cx={p.head[0]} cy={p.head[1]} r="9.5" fill="currentColor" style={{ transition: "all 400ms ease-in-out" }}/>

          {/* Front leg */}
          <g stroke="currentColor" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" fill="none" style={{ transition: "all 400ms ease-in-out" }}>
            <line x1={p.hip[0]} y1={p.hip[1]} x2={p.knee[0]} y2={p.knee[1]}/>
            <line x1={p.knee[0]} y1={p.knee[1]} x2={p.foot[0]} y2={p.foot[1]}/>
          </g>

          {/* Front arm */}
          <g stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" style={{ transition: "all 400ms ease-in-out" }}>
            <line x1={p.shoulder[0]} y1={p.shoulder[1]} x2={p.elbow[0]} y2={p.elbow[1]}/>
            <line x1={p.elbow[0]} y1={p.elbow[1]} x2={p.hand[0]} y2={p.hand[1]}/>
          </g>

          {/* Breath cue arrow */}
          {!compact && breathCue && breathCue.phase === "inhale" && (
            <path d="M 192 52 L 192 26 M 186 33 L 192 26 L 198 33" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
          )}
          {!compact && breathCue && breathCue.phase === "exhale" && (
            <path d="M 192 26 L 192 52 M 186 45 L 192 52 L 198 45" stroke="#0ea5e9" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
          )}
        </svg>
      </div>

      {!compact && (
        <span className="absolute left-3 top-2.5 rounded-full bg-background/85 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-foreground backdrop-blur">
          Step {stepIndex + 1} / {totalSteps}
        </span>
      )}
      {!compact && breathCue && (
        <span className={`absolute right-3 top-2.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur ${breathBadgeClasses(breathCue.phase)}`}>
          {breathCue.phase === "inhale" ? "↑ " : breathCue.phase === "exhale" ? "↓ " : "⇄ "}
          {breathCue.label}
        </span>
      )}

      {show3DButton && (
        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMode3D(prev => !prev)}
            aria-pressed={mode3D}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur transition ${mode3D ? "border-foreground bg-foreground text-background" : "border-border bg-background/85 text-foreground hover:bg-background"}`}
          >
            <Rotate3D size={12}/> {mode3D ? "3D View On" : "3D View"}
          </button>
          {mode3D && (
            <div className="flex gap-1 rounded-full border border-border bg-background/85 p-0.5 backdrop-blur">
              {ANGLES_3D.map((ang, idx) => (
                <button
                  key={ang.id}
                  type="button"
                  onClick={() => setAngleIdx(idx)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${idx === angleIdx ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {ang.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>);
}

export { breathBadgeClasses };
