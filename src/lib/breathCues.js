/**
 * Breath-cue engine for Yoga (including all 12 classic Surya Namaskar steps)
 * and strength/home exercises. Returns consistent { phase, label, note }.
 */

const SURYA_12_BREATH = [
    { phase: "exhale", label: "Exhale", note: "Palms at heart, relax shoulders" },
    { phase: "inhale", label: "Inhale", note: "Sweep arms up, gently arch back" },
    { phase: "exhale", label: "Exhale", note: "Hinge forward into standing fold" },
    { phase: "inhale", label: "Inhale", note: "Step right leg back, open chest" },
    { phase: "steady", label: "Steady breath", note: "Hold plank with core engaged" },
    { phase: "exhale", label: "Exhale", note: "Lower knees, chest, and chin" },
    { phase: "inhale", label: "Inhale", note: "Glide forward and lift into Cobra" },
    { phase: "exhale", label: "Exhale", note: "Press hips up to Downward Dog" },
    { phase: "inhale", label: "Inhale", note: "Step right foot forward, lift chest" },
    { phase: "exhale", label: "Exhale", note: "Step forward into standing fold" },
    { phase: "inhale", label: "Inhale", note: "Rise up tall, arms overhead" },
    { phase: "exhale", label: "Exhale", note: "Return palms to heart center" },
];

export function getStepBreathCue(exercise, stepText = "", stepIndex = 0, totalSteps = 1) {
    const name = String(exercise?.name || "").toLowerCase();
    const text = String(stepText || "").toLowerCase();
    const category = String(exercise?.category || "").toLowerCase();

    if (/surya namaskar|sun salutation/.test(name) && stepIndex < SURYA_12_BREATH.length) {
        return SURYA_12_BREATH[stepIndex];
    }

    if (/\binhale\b/.test(text) && /\bexhale\b/.test(text)) {
        return { phase: "steady", label: "Inhale → Exhale", note: "Match movement to each breath" };
    }
    if (/\binhale\b/.test(text)) {
        return { phase: "inhale", label: "Inhale", note: "Breathe in smoothly through nose" };
    }
    if (/\bexhale\b/.test(text)) {
        return { phase: "exhale", label: "Exhale", note: "Breathe out slowly with control" };
    }
    if (/pranayama|breathwork/.test(name)) {
        return stepIndex === 1
            ? { phase: "inhale", label: "Inhale 4s / Exhale 6s", note: "Alternate nostrils gently" }
            : stepIndex === 2
                ? { phase: "exhale", label: "Long Exhale", note: "Soft steady humming exhale" }
                : { phase: "steady", label: "Steady breath", note: "Quiet natural nasal breathing" };
    }
    if (category === "yoga") {
        if (/child|legs up|baddha|knees-to-chest|savasana/.test(text)) {
            return { phase: "steady", label: "Slow belly breath", note: "Soften tension on every exhale" };
        }
        return stepIndex % 2 === 0
            ? { phase: "inhale", label: "Inhale", note: "Lengthen spine & expand chest" }
            : { phase: "exhale", label: "Exhale", note: "Ease gently into the pose" };
    }
    if (/plank|wall sit|hold|carry|isometric/.test(name) || /\bhold\b/.test(text)) {
        return { phase: "steady", label: "Steady breath", note: "Never hold your breath" };
    }
    if (/cardio|high knees|burpee|jumping|skater|step touch/.test(name + " " + category)) {
        return { phase: "steady", label: "Rhythmic breath", note: "Keep a steady conversational pace" };
    }

    // Strength pattern: inhale on setup/lowering, exhale on pressing/lifting effort
    if (/\blower\b|\bdescend\b|\bsit\b|\bhinge\b|\bbend\b|\bstep forward\b|\bhang\b/.test(text)) {
        return { phase: "inhale", label: "Inhale", note: "Breathe in & brace on lowering" };
    }
    if (/\bpush\b|\bpress\b|\bdrive\b|\bpull\b|\blift\b|\bcurl\b|\bstand\b|\bsqueeze\b|\braise\b/.test(text)) {
        return { phase: "exhale", label: "Exhale", note: "Exhale gently through the effort" };
    }
    if (stepIndex === 0) {
        return { phase: "inhale", label: "Inhale", note: "Set up posture & brace gently" };
    }
    if (stepIndex === totalSteps - 1) {
        return { phase: "exhale", label: "Exhale", note: "Finish rep with steady control" };
    }
    return stepIndex % 2 === 1
        ? { phase: "inhale", label: "Inhale", note: "Control the lowering phase" }
        : { phase: "exhale", label: "Exhale", note: "Exhale smoothly as you drive up" };
}
