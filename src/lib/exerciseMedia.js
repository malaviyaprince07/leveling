/**
 * Media & tutorial lookup for all 129 exercises (Yoga, Indian Traditional, and Western).
 * Prioritizes real bundled studio imagery first and provides clean YouTube tutorial
 * and real-photo search links for every single movement.
 */

export function getRealExerciseImage(exercise) {
    const name = String(exercise?.name || "").toLowerCase();
    if (/pushup|push-up/.test(name)) {
        return {
            src: "/images/guides/pushup_progression.jpg",
            alt: "4-step real studio pushup progression showing the same person on the same mat",
            caption: "Real 4-step studio sequence · Same person, mat & camera angle",
        };
    }
    return null;
}

export function getYouTubeTutorialUrl(exercise) {
    const name = String(exercise?.name || "").trim();
    const category = String(exercise?.category || "").toLowerCase();
    const lower = name.toLowerCase();
    let suffix = "proper form tutorial";
    if (category === "yoga" || /surya|pranayama|asana|yoga/.test(lower)) {
        suffix = "yoga step by step tutorial breathing";
    }
    else if (/dand|baithak|sapate|hanuman/.test(lower)) {
        suffix = "indian vyayam proper form tutorial";
    }
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} ${suffix}`)}`;
}

export function getRealPhotoSearchUrl(exercise) {
    const name = String(exercise?.name || "").trim();
    const category = String(exercise?.category || "").toLowerCase();
    const suffix = category === "yoga" ? "yoga pose step by step" : "exercise step by step form";
    return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${name} ${suffix}`)}`;
}
