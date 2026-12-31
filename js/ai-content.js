import { user, demo, read, write, route, download, status } from "./session.js";
import { platforms, drafts, captionHint } from "./planner.js";

const $ = id => document.getElementById(id);
const output = $("output");
const generate = $("generateBtn");
const controls = ["platform", "tone", "length", "topic", "emoji", "hashtags"];
let pending;
let versions = [];
let dirty = false;

function snapshot() {
    const draft = {content: output.value};
    for (const id of controls) {
        const control = $(id);
        draft[id] = control.type === "checkbox" ? control.checked : control.value;
    }
    return draft;
}

function count() {
    captionHint($("platform").value, output.value, $("counter"));
    $("previewPlatform").textContent = $("platform").value;
    $("previewText").textContent = output.value || "Your caption will appear here.";
}

function listVersions() {
    const picker = $("versions");
    picker.replaceChildren();
    versions.forEach((item, i) => {
        const label = (i === 0 ? "Latest" : "Version " + (versions.length - i)) +
            " · " + (item.platform || "Draft") + " · " + item.content.slice(0, 55);
        picker.add(new Option(label, String(i)));
    });
    $("history").hidden = !versions.length;
}

function load(draft) {
    stop();
    output.value = draft.content;
    for (const id of controls) {
        const control = $(id);
        const value = draft[id];
        if (control.type === "checkbox") control.checked = value === true;
        else if (typeof value === "string" && (!control.options ||
            Array.from(control.options).some(o => o.value === value))) control.value = value;
    }
    dirty = false;
    $("editState").textContent = "";
    count();
}

$("loadVersion").onclick = () => {
    if (dirty && !confirm("Discard unsaved changes and open this version?")) return;
    load(versions[$("versions").value]);
    status("Version opened. Saving will keep your previous versions.");
};

function restore() {
    try {
        const preferred = read("platform", "LinkedIn");
        if (platforms.includes(preferred)) $("platform").value = preferred;
        versions = drafts();
        listVersions();
        if (!versions.length) return;
        load(versions[0]);
        status("Restored your saved draft.");
    } catch {
        status("Could not open the draft. Download your work before leaving.", true);
    }
}

function save() {
    const draft = snapshot();
    if (!draft.content.trim()) {
        status("Write a caption before saving.", true);
        return false;
    }
    try {
        const stored = drafts();
        // Read again so a save in another tab is retained, too.
        if (JSON.stringify(stored[0]) !== JSON.stringify(draft)) {
            stored.unshift(draft);
            write("draft", stored);
        }
        versions = stored;
        listVersions();
        dirty = false;
        $("editState").textContent = "";
        status("Draft saved in this browser.");
        return true;
    } catch {
        status("Could not save. Check browser storage or download a copy.", true);
        return false;
    }
}

function template(draft) {
    const topic = draft.topic.trim();
    const intro = {
        Friendly: "Let’s talk about " + topic + ".",
        Professional: "A quick update on " + topic + ".",
        Motivational: "One small step today can change how we approach " + topic + ".",
        Educational: "A quick guide to " + topic + ".",
        Funny: "My to-do list called. Apparently it’s time for " + topic + "."
    };
    const closing = {
        LinkedIn: "What has worked for your team?",
        Instagram: "Save this for later and share your take below.",
        Facebook: "What would you add to the list?",
        X: "What’s your take?",
        Threads: "I’d love to hear your side of the story."
    };
    const parts = [intro[draft.tone] + (draft.emoji ? " ✨" : "")];
    if (draft.length !== "Short") parts.push("The best place to start is with one small experiment. Pick a goal and note what changes.");
    if (draft.length === "Long") parts.push("Try it for a week. Compare the result with your starting point, then share one thing you would do differently.");
    parts.push(closing[draft.platform]);
    if (draft.hashtags) parts.push("#" + (topic.replace(/[^\p{Letter}\p{Number}]/gu,"").slice(0,35) || "Ideas"));
    return parts.join("\n\n");
}

const label = demo ? "Create sample caption" : "Generate content";
generate.textContent = label;
if (demo) $("generationNote").textContent = "Guest mode uses a local template. Sign in for AI generation.";
function stop() {
    pending?.abort();
    pending = null;
    generate.disabled = false;
    generate.textContent = label;
}

for (const id of [...controls, "output"]) {
    $(id).oninput = () => {
        stop();
        dirty = true;
        count();
        $("editState").textContent = "Unsaved changes";
        status("");
    };
}

$("create").onsubmit = async e => {
    e.preventDefault();
    const draft = snapshot();
    if (!draft.topic.trim()) return status("Enter a topic.", true);
    if (pending || (output.value.trim() && !confirm("Replace the text in the editor?"))) return;
    const controller = new AbortController();
    pending = controller;
    generate.disabled = true;
    generate.textContent = "Generating…";
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
        if (!demo) {
            const token = await user.getIdToken();
            const prompt = `Write a ${draft.length}, ${draft.tone} ${draft.platform} post about ${draft.topic}.
Use emoji: ${draft.emoji}. Include hashtags: ${draft.hashtags}. Return only the post.`;
            const response = await fetch("/api/generate", {
                method: "POST", signal: controller.signal,
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
                body: JSON.stringify({prompt})
            });
            if (!response.ok) throw new Error();
            const {result} = await response.json();
            if (typeof result !== "string" || !result.trim()) throw new Error();
            if (pending !== controller) return;
            output.value = result.trim();
            status("Generated with AI. Edit and save your draft.");
        } else {
            output.value = template(draft);
            status("Created with a local template.");
        }
    } catch {
        if (pending !== controller) return;
        if (draft.content.trim()) {
            status("AI unavailable. Kept your original text.", true);
            return;
        }
        output.value = template(draft);
        status("AI unavailable. This is a local template.", true);
    } finally {
        clearTimeout(timer);
        if (pending === controller) stop();
    }
    dirty = true;
    count();
};

$("saveBtn").onclick = save;
$("plan").onclick = () => {
    if (output.value.length > 3000) return status("Shorten your post to 3,000 characters before scheduling.", true);
    if (save()) location.assign(route("scheduler.html?draft=1"));
};
$("copyBtn").onclick = async () => {
    if (!output.value.trim()) return status("Enter text first.", true);
    try {
        await navigator.clipboard.writeText(output.value);
        status("Caption copied.");
    } catch {
        output.select();
        status("Clipboard unavailable. Copy the selected text manually.", true);
    }
};
$("downloadBtn").onclick = () => {
    if (!output.value.trim()) return status("Enter text first.", true);
    download("caption.txt", output.value, "text/plain;charset=utf-8");
};
if (demo) addEventListener("guest-cleared", () => { dirty = false; });
window.addEventListener("beforeunload", e => {
    if (dirty && output.value.trim()) {
        e.preventDefault();
        e.returnValue = true;
    }
});
restore();
count();
