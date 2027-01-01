import "./media.js";
import {hashtags} from "./ideas.js";
import {t,hi,tr} from "./locale.js";
import { profile, user, demo, read, write, route, download, status } from "./session.js";
import { platforms, drafts, captionHint } from "./planner.js";

const $ = id => document.getElementById(id);
const output = $("output");
const generate = $("generateBtn");
const controls = ["platform", "tone", "length", "topic", "emoji", "hashtags"];
let pending;
let versions = [];
let draftId = "original";
const group = item => item.draftId || "original";
const formats = {
    Instagram: ["◎", "Like   ·   Comment   ·   Share   ·   Save", 125],
    LinkedIn: ["in", "Like   ·   Comment   ·   Repost   ·   Send", 210],
    Facebook: ["f", "Like   ·   Comment   ·   Share", 280],
    X: ["𝕏", "Reply   ·   Repost   ·   Like   ·   Bookmark", 280],
    Threads: ["@", "Like   ·   Reply   ·   Repost   ·   Share", 500]
};
$("author").textContent = profile().name;
function preview(expanded = false) {
    const platform = $("platform").value;
    const [mark, actions, cutoff] = formats[platform];
    $("postPreview").dataset.platform = platform;
    $("previewPlatform").textContent = platform;
    $("previewMark").textContent = mark;
    $("networkActions").textContent = actions;
    $("mediaSlot").hidden = platform !== "Instagram";
    const chars = Array.from(output.value);
    $("previewText").textContent = !expanded && chars.length > cutoff ?
        chars.slice(0, cutoff).join("") + "…" : output.value || "Your caption will appear here.";
    $("expandText").hidden = chars.length <= cutoff;
    $("expandText").textContent = tr(expanded ? "Show less" : "Show more");
    $("expandText").onclick = () => preview(!expanded);
}
let dirty = false;

function snapshot() {
    const draft = {draftId, name: $("draftName").value.trim(), content: output.value};
    for (const id of controls) {
        const control = $(id);
        draft[id] = control.type === "checkbox" ? control.checked : control.value;
    }
    return draft;
}

function count() {
    captionHint($("platform").value, output.value, $("counter"));
    preview();
}

function listVersions() {
    const latest = new Map();
    for (const item of versions) {
        if (!latest.has(group(item))) latest.set(group(item), item);
    }
    $("library").replaceChildren();
    for (const [id, item] of latest) {
        $("library").add(new Option(item.name || item.content.slice(0, 48), id));
    }
    $("library").value = latest.has(draftId) ? draftId : group(versions[0] || {});
    $("history").hidden = !versions.length;
    listHistory();
}

function listHistory() {
    const picker = $("versions");
    picker.replaceChildren();
    const selected = versions.filter(item => group(item) === $("library").value);
    versions.forEach((item, i) => {
        if (group(item) !== $("library").value) return;
        const label = (picker.length === 0 ? "Latest" : "Version " + (selected.length - picker.length)) +
            " · " + (item.platform || "Draft") + " · " + item.content.slice(0, 55);
        picker.add(new Option(label, String(i)));
    });
}

$("library").onchange = listHistory;
$("newDraft").onclick = () => {
    if (dirty && !confirm("Discard unsaved changes to start a new draft?")) return;
    stop();
    draftId = crypto.randomUUID();
    output.value = $("topic").value = $("draftName").value = "";
    dirty = false;
    $("editState").textContent = "";
    count();
    status("");
    $("draftName").focus();
};
$("duplicate").onclick = () => {
    const previous = draftId;
    const name = $("draftName").value;
    draftId = crypto.randomUUID();
    $("draftName").value = (name || output.value.slice(0, 32)).slice(0, 73) + " (copy)";
    if (!save()) {
        draftId = previous;
        $("draftName").value = name;
    }
};

function load(draft) {
    stop();
    draftId = group(draft);
    $("draftName").value = draft.name || "";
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
    if (hi) return "आज बात करते हैं " + topic + " की।" + (draft.emoji ? " ✨" : "") +
        (draft.length === "Short" ? "" : "\n\nएक छोटा प्रयोग करें और देखें कि क्या बदलता है।") +
        "\n\nआपका अनुभव कैसा रहा?" + (draft.hashtags ? " #" + topic.replace(/[^\p{L}\p{M}\p{N}]/gu,"") : "");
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

const label = tr(demo ? "Create sample caption" : "Generate content");
generate.textContent = label;
if (demo) $("generationNote").textContent = tr("Guest mode uses a local template. Sign in for AI generation.");
function stop() {
    pending?.abort();
    pending = null;
    generate.disabled = false;
    generate.textContent = label;
}

for (const id of [...controls, "output", "draftName"]) {
    $(id).oninput = () => {
        stop();
        dirty = true;
        count();
        $("editState").textContent = tr("Unsaved changes");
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
    generate.textContent = tr("Generating…");
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
        if (!demo) {
            const token = await user.getIdToken();
            const prompt = `Write a ${draft.length}, ${draft.tone} ${draft.platform} post about ${draft.topic}.
Use emoji: ${draft.emoji}. Include hashtags: ${draft.hashtags}. Write in ${hi ? "Hindi" : "English"}. Return only the post.`;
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

$("tagIdeas").onclick = async () => {
    const topic = $("topic").value.trim();
    if (!topic) return $("topic").reportValidity();
    const platform = $("platform").value;
    $("tagIdeas").disabled = true;
    $("tagList").replaceChildren();
    $("tagSource").textContent = t("Finding tags…","हैशटैग खोज रहे हैं…");
    const {ai,tags} = await hashtags(topic,platform);
    $("tagIdeas").disabled = false;
    if (topic !== $("topic").value.trim() || platform !== $("platform").value) {
        $("tagSource").textContent = "";
        return;
    }
    $("tagSource").textContent = (ai ? "AI" : t("Local suggestions","स्थानीय सुझाव")) + t(" · Tap to add"," · जोड़ने के लिए चुनें");
    for (const tag of tags) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = tag;
        chip.onclick = () => {
            if (!output.value.toLowerCase().split(/\s+/).includes(tag.toLowerCase())) {
                output.value = (output.value.trimEnd()+" "+tag).trimStart();
                output.dispatchEvent(new Event("input"));
            }
            chip.disabled = true;
        };
        $("tagList").append(chip);
    }
};
if (!demo) await import("./reviews.js");
