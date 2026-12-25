import { Capacitor } from "@capacitor/core";
import { CapgoLLM } from "@capgo/capacitor-llm";
import { getFoodsForDiet } from "@/lib/foodDatabase";
import { exerciseDatabase } from "@/lib/exerciseDatabase";
import { mealTemplates, workoutTemplates } from "@/lib/growthTemplates";
import { prepareWebQwen, replyWithWebQwen } from "@/lib/webQwenCoach";
import { replyWithLocalPythonCore, replyWithPythonCore } from "@/lib/pythonCoachProvider";
import { runPythonCore } from "@/lib/pythonRuntime";
const MODEL_PATH_KEY = "on_device_model_path_v1";
const COACH_RUNTIME_STATUS_KEY = "coach_runtime_status_v1";
const WEB_MODEL_PATH = "web:onnx-community/Qwen3-0.6B-ONNX:q4f16";
export const ANDROID_BUNDLED_MODEL_PATH = "/android_asset/models/qwen3_0.6b_nothink_q4_block32_ekv1280.litertlm";
export const MODEL_URL = "https://huggingface.co/litert-community/Qwen3-0.6B-int4/resolve/main/qwen3-0.6b_nothink_q4_block32_ekv1280.litertlm";
export const MODEL_SIZE_MB = 347;
const MAX_OUTPUT_TOKENS = 192;
const COACH_TEMPERATURE = 0.25;
const INFERENCE_TIMEOUT_MS = 60000;
/** Describes the last provider that actually answered, rather than the saved preference. */
export const getCoachRuntimeStatus = () => {
    try {
        const status = localStorage.getItem(COACH_RUNTIME_STATUS_KEY);
        return status ? JSON.parse(status) : { provider: "offline" };
    }
    catch {
        return { provider: "offline" };
    }
};
const saveCoachRuntimeStatus = status => {
    try {
        localStorage.setItem(COACH_RUNTIME_STATUS_KEY, JSON.stringify(status));
    }
    catch { /* Coach replies still work if storage is full. */ }
};
const explainModelFailure = error => {
    const detail = error instanceof Error ? error.message : "";
    if (/secure|https|localhost/i.test(detail))
        return "Browser GymTrainerAi needs HTTPS (or localhost) and WebGPU. This LAN preview uses HTTP; the built-in offline coach answered instead.";
    if (/webgpu|adapter/i.test(detail))
        return "GymTrainerAi needs a supported WebGPU browser on this device.";
    if (/memory|alloc|out of/i.test(detail))
        return "This device could not allocate enough memory for GymTrainerAi.";
    if (/network|fetch|download|offline/i.test(detail))
        return "GymTrainerAi could not load its model files. Check the connection, then retry in Settings.";
    return "GymTrainerAi could not start on this device. The built-in offline coach answered instead.";
};
export const isOnDeviceCoachEnabled = () => (Capacitor.isNativePlatform() || Capacitor.getPlatform() === "web") &&
    localStorage.getItem("on_device_coach_enabled") === "true" &&
    !!localStorage.getItem(MODEL_PATH_KEY);
export const getOnDeviceModelPath = () => localStorage.getItem(MODEL_PATH_KEY);
let modelInitPromise = null;
export const downloadOnDeviceModel = async (onProgress) => {
    if (Capacitor.getPlatform() === "web") {
        localStorage.setItem(MODEL_PATH_KEY, WEB_MODEL_PATH);
        onProgress(0);
        try {
            await prepareWebQwen(onProgress);
            modelInitPromise = Promise.resolve(WEB_MODEL_PATH);
            localStorage.setItem("on_device_coach_enabled", "true");
            onProgress(100);
            return WEB_MODEL_PATH;
        }
        catch (error) {
            localStorage.removeItem(MODEL_PATH_KEY);
            localStorage.setItem("on_device_coach_enabled", "false");
            modelInitPromise = null;
            throw error;
        }
    }
    if (!Capacitor.isNativePlatform())
        throw new Error("On-device GymTrainerAi is unavailable on this platform.");
    onProgress(0);
    const listener = await CapgoLLM.addListener("downloadProgress", event => onProgress(Math.max(0, Math.min(100, event.progress))));
    try {
        const result = await CapgoLLM.downloadModel({ url: MODEL_URL, filename: "gymtrainer-ai-0.6b-nothink.litertlm" });
        localStorage.setItem(MODEL_PATH_KEY, result.path);
        await CapgoLLM.setModel({ path: result.path, modelType: "litertlm", maxTokens: MAX_OUTPUT_TOKENS, temperature: COACH_TEMPERATURE, topk: 30, backend: "cpu" });
        modelInitPromise = Promise.resolve(result.path);
        localStorage.setItem("on_device_coach_enabled", "true");
        onProgress(100);
        return result.path;
    }
    catch (error) {
        localStorage.removeItem(MODEL_PATH_KEY);
        modelInitPromise = null;
        throw error;
    }
    finally {
        await listener.remove();
    }
};
export const initOnDeviceModel = async () => {
    const path = getOnDeviceModelPath();
    if (!path)
        throw new Error("No local model is installed. Prepare or download the model in Settings first.");
    if (Capacitor.getPlatform() === "web") {
        if (path !== WEB_MODEL_PATH)
            throw new Error("Prepare GymTrainerAi for this browser in Settings first.");
        await prepareWebQwen();
        localStorage.setItem("on_device_backend", "webgpu");
        return path;
    }
    if (!Capacitor.isNativePlatform())
        throw new Error("On-device models are unavailable on this platform.");
    await CapgoLLM.setModel({ path, modelType: "litertlm", maxTokens: MAX_OUTPUT_TOKENS, temperature: COACH_TEMPERATURE, topk: 30, backend: "cpu" });
    localStorage.setItem("on_device_quant", "int4");
    localStorage.setItem("on_device_maxTokens", String(MAX_OUTPUT_TOKENS));
    localStorage.setItem("on_device_backend", "cpu");
    return path;
};
export const getInitializedModelPath = async () => {
    if (!modelInitPromise) {
        modelInitPromise = initOnDeviceModel().catch(error => {
            modelInitPromise = null;
            throw error;
        });
    }
    return modelInitPromise;
};
export const inferCoachTopic = request => runPythonCore("coachTopic", request);
/** Retrieve exercise instructions by relevance instead of giving Qwen the same first few catalog entries. */
export const getRelevantExerciseGuidance = (request, mode = request.workoutMode || "gym") => {
    return runPythonCore("relevantExerciseGuidance", { ...request, workoutMode: mode, exercises: exerciseDatabase });
};
/** Python owns coach policy and prompt assembly; JS supplies app-owned catalog records. */
export const buildOnDevicePrompt = request => {
    const topic = inferCoachTopic(request);
    const profile = request.profileContext || {};
    const resources = runPythonCore("coachResources", {
        ...request,
        topic,
        foodEntries: getFoodsForDiet(profile.dietType || "nonveg"),
        mealTemplates,
        workoutTemplates,
        exercises: exerciseDatabase,
    });
    return runPythonCore("coachPrompt", { ...request, topic, coachResources: resources });
};
/** Native plugin events are incremental chunks; some platform APIs may emit full snapshots. */
export const mergeModelText = (current, incoming, isChunk = true) => isChunk ? current + incoming : incoming;
export const validateOnDeviceReply = (raw, request = {}) => runPythonCore("validateGeneratedCoachReply", {
    raw,
    message: request.message,
    dietType: request.profileContext?.dietType,
});
/** Detect clearly corrupted historic model replies without hiding normal short/offline messages. */
export const isMalformedOnDeviceReply = raw => runPythonCore("isMalformedCoachReply", { raw });
let inferenceQueue = Promise.resolve();
const generateReply = async (request) => {
    const prompt = buildOnDevicePrompt(request);
    if (Capacitor.getPlatform() === "web") {
        await getInitializedModelPath();
        return replyWithWebQwen(prompt);
    }
    await getInitializedModelPath();
    const { id: chatId } = await CapgoLLM.createChat();
    let text = "";
    let timeout;
    let resolveResult;
    let rejectResult;
    const result = new Promise((resolve, reject) => {
        resolveResult = resolve;
        rejectResult = reject;
    });
    const handles = [];
    try {
        // Install every listener before sendMessage; otherwise a fast model can finish before we hear it.
        handles.push(await CapgoLLM.addListener("textFromAi", event => {
            if (event.chatId === chatId)
                text = mergeModelText(text, event.text, event.isChunk !== false);
        }));
        handles.push(await CapgoLLM.addListener("aiFinished", event => {
            if (event.chatId === chatId)
                resolveResult(text.trim());
        }));
        handles.push(await CapgoLLM.addListener("generationError", event => {
            if (!event.chatId || event.chatId === chatId)
                rejectResult(new Error(event.error || "Local model generation failed."));
        }));
        timeout = setTimeout(() => rejectResult(new Error("The on-device coach took too long to respond.")), INFERENCE_TIMEOUT_MS);
        await CapgoLLM.sendMessage({ chatId, message: prompt });
        const answer = await result;
        if (!answer)
            throw new Error("The on-device coach returned an empty response.");
        return answer;
    }
    finally {
        if (timeout)
            clearTimeout(timeout);
        await Promise.allSettled(handles.map(handle => handle.remove()));
    }
};
export const onDeviceCoachProvider = {
    id: "on-device",
    reply: async (request) => {
        if (!Capacitor.isNativePlatform() && Capacitor.getPlatform() !== "web")
            throw new Error("On-device GymTrainerAi is unavailable on this platform.");
        // The native plugin has a shared model/event bus; serialize prompts across coach rooms.
        const run = inferenceQueue.then(() => generateReply(request));
        inferenceQueue = run.then(() => undefined, () => undefined);
        return run;
    },
};
export const offlineCoachProvider = {
    id: "offline",
    reply: async (request) => {
        const response = replyWithLocalPythonCore(request);
        saveCoachRuntimeStatus({ provider: "offline-python" });
        return response;
    },
};
/** Use the app's calculation/rule engine for questions whose answer is an exact saved fact. */
export const shouldUseSavedDataCoach = request => runPythonCore("shouldUseSavedDataCoach", request);
export const resetOnDeviceModel = async () => {
    localStorage.removeItem("on_device_quant");
    localStorage.removeItem("on_device_maxTokens");
    localStorage.removeItem("on_device_backend");
    modelInitPromise = null;
};
export const setOnDeviceCoachEnabled = enabled => localStorage.setItem("on_device_coach_enabled", String(enabled));
export const removeOnDeviceModel = () => {
    localStorage.removeItem(MODEL_PATH_KEY);
    setOnDeviceCoachEnabled(false);
    if (Capacitor.getPlatform() === "web")
        localStorage.removeItem("gymtrainer_ai_model_ready_v1");
    modelInitPromise = null;
};
export const replyWithSelectedCoach = async (request) => {
    // During local development prefer the Python core when its loopback API is
    // running. It can use app context without waiting for browser Qwen/WebGPU
    // initialization. If unavailable, retain the existing Qwen/offline flow.
    if (import.meta.env.DEV) {
        try {
            const response = await replyWithPythonCore(request);
            saveCoachRuntimeStatus({ provider: "python-core" });
            return response;
        }
        catch { /* Python is optional; continue with the configured local model. */ }
    }
    const route = runPythonCore("coachRoutingDecision", { ...request, modelEnabled: isOnDeviceCoachEnabled() });
    if (route.modelCanAnswer) {
        try {
            const rawAnswer = await onDeviceCoachProvider.reply(request);
            const checked = validateOnDeviceReply(rawAnswer, request);
            if (checked.valid === false)
                throw new Error(`GymTrainerAi returned ${checked.reason}.`);
            const answer = checked.text;
            const previousAssistantReply = [...request.conversation].reverse().find(turn => turn.role === "assistant")?.content;
            if (previousAssistantReply && runPythonCore("repeatedCoachReply", { previous: previousAssistantReply, answer, message: request.message })) {
                throw new Error("GymTrainerAi repeated its previous answer.");
            }
            if (checked.reason === "diet preference mismatch") throw new Error("The generated reply did not match the saved diet preference.");
            if (checked.reason === "supplement dosing") throw new Error("The generated reply included supplement dosing advice.");
            saveCoachRuntimeStatus({ provider: "on-device" });
            return answer;
        }
        catch (error) {
            // Preserve coaching availability and make the fallback visible to the user.
            const message = error instanceof Error && error.message.includes("did not match the saved diet")
                ? "GymTrainerAi's reply did not match the saved diet preference; the built-in coach answered instead."
                : error instanceof Error && error.message.includes("supplement dosing")
                    ? "GymTrainerAi suggested a supplement dose; the built-in coach answered instead."
                    : error instanceof Error && /GymTrainerAi (?:returned|repeated)/.test(error.message)
                        ? "GymTrainerAi returned repetitive or malformed text; the built-in coach answered instead."
                        : explainModelFailure(error);
            const response = await offlineCoachProvider.reply(request);
            saveCoachRuntimeStatus({ provider: "offline", message });
            return response;
        }
    }
    if (route.sensitive) {
        const response = await offlineCoachProvider.reply(request);
        saveCoachRuntimeStatus({ provider: "offline", message: "The built-in coach handles sensitive health and safety questions." });
        return response;
    }
    else
        saveCoachRuntimeStatus({ provider: "offline" });
    return offlineCoachProvider.reply(request);
};
/** Remote mode intentionally remains unimplemented; all current coach inference is local. */
export const coachProviders = { offline: offlineCoachProvider, onDevice: onDeviceCoachProvider, reply: replyWithSelectedCoach };
