import { profile, read } from "./session.js";
import { watchSchedule, element, postCard } from "./planner.js";

const $ = id => document.getElementById(id);
$("greet").textContent = "Welcome, " + profile().name;
watchSchedule((posts, now) => {
    $("next").replaceChildren();
    $("week").replaceChildren();
    let draft;
    try {
        draft = read("draft", null);
        $("draft").textContent = draft?.content || "Start a new caption or write one from scratch.";
        $("editDraft").textContent = draft ? "Continue editing →" : "Open editor →";
    } catch {
        $("draft").textContent = "This browser could not open the saved draft.";
    }
    if (!posts) {
        $("next").textContent = "Schedule unavailable. Check this browser’s storage.";
        for (const id of ["today", "total", "past"]) $(id).textContent = "—";
        return;
    }
    const upcoming = posts.filter(p => Date.parse(p.scheduledAt) > now.getTime());
    const days = Array.from({length: 7}, (_,i) => {
        const day = new Date(now);
        day.setDate(now.getDate() + i);
        const count = upcoming.filter(p => new Date(p.scheduledAt).toDateString() === day.toDateString()).length;
        const item = element("div", "", "day");
        item.append(element("span", day.toLocaleDateString(undefined, {weekday:"short"})),
            element("strong", day.getDate()), element("small", count ? String(count) : "–"));
        item.title = count + " upcoming";
        $("week").append(item);
        return count;
    });
    $("today").textContent = days[0];
    try { $("today").parentElement.classList.toggle("highlight", days[0] > 0 && read("remind", true)); } catch { /* Optional highlight. */ }
    $("total").textContent = upcoming.length;
    $("past").textContent = posts.length - upcoming.length;
    $("calendarDate").textContent = now.toLocaleDateString(undefined, {dateStyle:"long"});
    if (!upcoming.length) $("next").textContent = "No upcoming posts. Plan a time for your first caption.";
    for (const post of upcoming.slice(0,3)) $("next").append(postCard(post));
});
