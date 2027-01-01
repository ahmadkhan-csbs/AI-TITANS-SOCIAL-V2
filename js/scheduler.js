import {tr,t} from "./locale.js";
import { download, write, read, status, key } from "./session.js";
import { schedule, watchSchedule, platforms, drafts, captionHint, element, postCard } from "./planner.js";
import { calendar } from "./calendar.js";

const $ = id => document.getElementById(id);
const form = $("scheduleForm");
const platform = $("schedulePlatform");
const content = $("postContent");
const date = $("scheduleDate");
const time = $("scheduleTime");
const list = $("scheduledList");
const period = $("period");
const query = new URLSearchParams(location.search);
let editing = null;
const day = query.get("day");
if (day && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))) {
    period.add(new Option(day, "day"));
    period.value = "day";
} else if (["past", "today"].includes(query.get("view"))) period.value = query.get("view");

const recoveryKey = key("plannerForm");
let recoveryFailed = false;

function updateHint() {
    captionHint(platform.value, content.value, $("planCount"));
}

function remember() {
    updateHint();
    const hasWork = !!editing || !!content.value;
    $("cancel").hidden = !hasWork;
    $("cancel").textContent = tr(editing ? "Cancel edit" : "Discard draft");
    try {
        if (hasWork) {
            sessionStorage.setItem(recoveryKey, JSON.stringify({
                editing, content: content.value, platform: platform.value, date: date.value, time: time.value
            }));
        } else sessionStorage.removeItem(recoveryKey);
        recoveryFailed = false;
        $("recovery").textContent = hasWork ? tr("Unsaved plan kept in this tab.") : "";
    } catch {
        recoveryFailed = hasWork;
        $("recovery").textContent = "Tab storage unavailable. Copy your text before leaving.";
    }
}

function restoreForm() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(recoveryKey));
        if (!saved) return;
        if (!platforms.includes(saved.platform) || typeof saved.content !== "string") throw new Error();
        if (saved.editing) edit(saved.editing, false);
        content.value = saved.content;
        platform.value = saved.platform;
        date.value = saved.date;
        time.value = saved.time;
        remember();
        $("recovery").textContent = "Restored your unfinished plan from this tab.";
    } catch {
        $("recovery").textContent = "Could not restore this tab’s unfinished plan.";
    }
}

form.oninput = () => {
    status("");
    remember();
};
window.addEventListener("beforeunload", event => {
    if (recoveryFailed) {
        event.preventDefault();
        event.returnValue = true;
    }
});

function localDate(value) {
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function matchesInputs(value) {
    return localDate(value) === date.value && value.toTimeString().slice(0,5) === time.value;
}

function fill(value) {
    date.value = localDate(value);
    time.value = value.toTimeString().slice(0,5);
}

function reset(clear = true) {
    editing = null;
    form.reset();
    try {
        const preferred = read("platform", "LinkedIn");
        if (platforms.includes(preferred)) platform.value = preferred;
    } catch { /* Keep the default when storage is blocked. */ }
    const next = new Date();
    next.setHours(next.getHours() + 1, 0, 0, 0);
    fill(next);
    $("submit").textContent = tr("Add to schedule");
    $("formTitle").textContent = tr("Plan a post");
    $("cancel").hidden = true;
    $("useDraft").hidden = false;
    updateHint();
    if (clear) remember();
}

function canReplace() {
    return !content.value.trim() || confirm("Replace the current text in the planner?");
}

function useDraft() {
    try {
        const draft = drafts()[0];
        if (!draft?.content?.trim()) return status("Save a draft in AI Content first.", true);
        if (draft.content.length > 3000) return status("Shorten your draft to 3,000 characters in AI Content.", true);
        if (!canReplace()) return;
        if (editing) reset();
        content.value = draft.content;
        if (platforms.includes(draft.platform)) platform.value = draft.platform;
        remember();
        status("Draft loaded. Choose a time and add it to your schedule.");
    } catch {
        status("Could not read the saved draft. You can paste the caption instead.", true);
    }
}

function edit(post, interactive = true) {
    if (!canReplace()) return;
    editing = post;
    platform.value = post.platform;
    content.value = post.content;
    fill(new Date(post.scheduledAt));
    $("submit").textContent = tr("Save changes");
    $("formTitle").textContent = tr("Edit post");
    $("cancel").hidden = false;
    $("useDraft").hidden = true;
    if (interactive) {
        remember();
        content.focus();
    }
    status("");
}

function unchanged(posts, original) {
    const current = posts.find(p => p.id === original.id);
    if (JSON.stringify(current) === JSON.stringify(original)) return true;
    status("This post changed in another tab. Reopen it before saving.", true);
    return false;
}

function remove(post) {
    if (!confirm("Remove this plan from your browser?")) return;
    try {
        const posts = schedule();
        if (!unchanged(posts, post)) return;
        write("schedule", posts.filter(p => p.id !== post.id));
        if (editing?.id === post.id) reset();
        refresh();
        status("Plan removed.");
    } catch {
        status("Could not remove the plan. Check browser storage.", true);
    }
}

function render(posts, now) {
    window.dispatchEvent(new CustomEvent("calendar-refresh",{detail:{posts, now}}));
    list.replaceChildren();
    $("exportCalendar").disabled = true;
    date.min = localDate(new Date());
    if (!posts) {
        $("postCount").textContent = "Unavailable";
        list.textContent = "Could not read your schedule. Check browser storage and reload.";
        return;
    }
    const past = period.value === "past";
    const target = period.value === "today" ? localDate(now) : period.value === "day" ? day : null;
    const keyword = $("search").value.toLowerCase().trim();
    const visible = posts.filter(p => (Date.parse(p.scheduledAt) <= now.getTime()) === past &&
        (!target || localDate(new Date(p.scheduledAt)) === target) &&
        (p.platform + " " + p.content).toLowerCase().includes(keyword));
    if (past) visible.reverse();
    $("exportCalendar").disabled = !visible.length;
    $("exportCalendar").onclick = () => download("post-plan.ics", calendar(visible), "text/calendar;charset=utf-8");
    $("postCount").textContent = visible.length + t(visible.length === 1 ? " post" : " posts"," पोस्ट");
    if (!visible.length) list.textContent = keyword ? "No matching captions." : past ? "No past plans." : target ? "No upcoming posts on this day." : "No upcoming posts yet.";
    if (!visible.length) list.textContent = tr(list.textContent);
    for (const post of visible) {
        const card = postCard(post);
        const actions = element("div", "", "actions");
        const change = element("button", tr(past ? "Reschedule" : "Edit"));
        change.onclick = () => edit(post);
        const discard = element("button", tr("Remove"), "danger");
        discard.onclick = () => remove(post);
        actions.append(change, discard);
        card.append(actions);
        list.append(card);
    }
}

reset(false);
restoreForm();
$("timezone").textContent = "Time zone · " + Intl.DateTimeFormat().resolvedOptions().timeZone;
const refresh = watchSchedule(render);
const {mountWeek} = await import("./week.js");
mountWeek(refresh, () => editing?.id);
$("search").oninput = refresh;
period.onchange = () => {
    const url = new URL(location.href);
    url.searchParams.delete("day");
    url.searchParams.delete("view");
    if (period.value === "day") url.searchParams.set("day", day);
    else if (period.value !== "future") url.searchParams.set("view", period.value);
    history.replaceState(null, "", url);
    refresh();
};
$("useDraft").onclick = useDraft;
$("cancel").onclick = () => {
    if (confirm("Discard this unfinished plan? Saved posts and editor drafts will stay.")) {
        reset();
        status("");
    }
};
if (query.has("draft")) {
    const url = new URL(location.href);
    url.searchParams.delete("draft");
    history.replaceState(null, "", url);
    useDraft();
}

form.onsubmit = event => {
    event.preventDefault();
    // A fall-back hour occurs twice. Re-parsing an unchanged local time
    // would move the second occurrence to the first one.
    const original = editing && new Date(editing.scheduledAt);
    const value = original && matchesInputs(original)
        ? original
        : new Date(date.value + "T" + time.value);
    if (!content.value.trim() || content.value.length > 3000) {
        return status("Enter a caption up to 3,000 characters.", true);
    }
    if (!Number.isFinite(value.getTime()) || value.getTime() <= Date.now()) {
        time.focus();
        return status("Choose a future date and time.", true);
    }
    if (!matchesInputs(value)) {
        time.focus();
        return status("This time does not exist in your time zone. Choose another.", true);
    }
    try {
        const posts = schedule();
        if (editing && !unchanged(posts, editing)) return;
        const post = {
            id: editing?.id ?? crypto.randomUUID(),
            content: content.value.trim(),
            platform: platform.value,
            scheduledAt: value.toISOString()
        };
        if (posts.some(p => p.id !== post.id && p.scheduledAt === post.scheduledAt &&
            p.platform === post.platform && p.content === post.content)) {
            return status("This caption is already planned for that time.", true);
        }
        write("schedule", [...posts.filter(p => p.id !== post.id), post]);
        const result = editing ? "Plan updated." : "Added to your local schedule.";
        reset();
        period.value = "future";
        $("search").value = "";
        period.onchange();
        status(result);
    } catch {
        status("Could not save your plan. Check browser storage. Your text is still here.", true);
    }
};
