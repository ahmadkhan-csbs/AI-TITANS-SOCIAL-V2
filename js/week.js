import {read,write,demo} from "./session.js";
import {element,schedule,captionHint} from "./planner.js";
import {ideas} from "./ideas.js";
import {dayKey,localSlot,bestHour} from "./insights.js";
import {locale,t} from "./locale.js";

const $ = id => document.getElementById(id);
function offset(day,n) {
    const value = new Date(day+"T12:00");
    value.setDate(value.getDate()+n);
    return dayKey(value);
}
const dateLabel = date => date.toLocaleDateString(locale,{day:"numeric", month:"short"});
const clock = date => date.toTimeString().slice(0,5);
const same = (a,b) => a.content === b.content && a.scheduledAt === b.scheduledAt && a.platform === b.platform;

export function mountWeek(refresh,editing) {
    let start = dayKey(new Date());
    let selected, dragging;
    const note = text => $("boardStatus").textContent = text;
    const cards = new Map();
    function closeMove(id) {
        selected = null;
        $("moveForm").hidden = true;
        (cards.get(id) || $("currentWeek")).focus();
    }
    function move(post,day,time) {
        // An unchanged wall time can be the second occurrence of a repeated hour.
        const original = new Date(post.scheduledAt);
        const unchanged = day === dayKey(original) && time === clock(original);
        const value = unchanged ? original : localSlot(day,time);
        if (!value || value <= new Date()) return note(t("Choose a valid future time.","आने वाले समय को चुनें।"));
        if (editing() === post.id) return note(t("Finish editing this post first.","पहले इस पोस्ट का संपादन पूरा करें।"));
        try {
            const posts = schedule();
            const current = posts.find(p=>p.id === post.id);
            if (!current || !same(current,post)) return note(t("Post changed. Select it again.","पोस्ट बदल गई है। इसे फिर से चुनें।"));
            if (unchanged) {
                closeMove(post.id);
                return note(t("Schedule unchanged.","समय नहीं बदला।"));
            }
            const updated = {...current,scheduledAt:value.toISOString()};
            if (posts.some(p=>p.id !== post.id && same(p,updated))) return note(t("Already planned at that time.","यह पोस्ट उस समय के लिए पहले से तय है।"));
            write("schedule",posts.map(p=>p.id===post.id ? updated : p));
            if (day < start || day > offset(start,6)) start = day;
            refresh();
            closeMove(post.id);
            note(t("Moved to ","नया समय ") + value.toLocaleString(locale));
        } catch { note(t("Unable to move the post.","पोस्ट नहीं बदल सकी।")); }
    }

    function render(posts,now) {
        const board = $("board");
        cards.clear();
        board.replaceChildren();
        if (!posts) return;
        $("range").textContent = dateLabel(new Date(start+"T12:00")) + " – " + dateLabel(new Date(offset(start,6)+"T12:00"));
        for (let i=0; i<7; i++) {
            const day = offset(start,i);
            const date = new Date(day+"T12:00");
            const slot = element("section","","slot");
            slot.dataset.day = day;
            if (day === dayKey(now)) slot.classList.add("today");
            slot.append(element("small",date.toLocaleDateString(locale,{weekday:"short"})),element("strong",date.getDate()));
            for (const post of posts) {
                const when = new Date(post.scheduledAt);
                if (when <= now || dayKey(when) !== day) continue;
                const card = element("button","","movable");
                card.draggable = true;
                card.title = post.content;
                card.append(element("small",post.platform),element("b",clock(when)),element("span",post.content));
                card.ondragstart = e => {
                    dragging = post;
                    e.dataTransfer.setData("text/plain",post.id);
                    e.dataTransfer.effectAllowed = "move";
                };
                card.ondragend = () => { dragging = null; };
                card.onclick = () => {
                    selected = post;
                    $("moveDay").value = day;
                    $("moveTime").value = clock(when);
                    $("moveForm").hidden = false;
                    note(post.platform + " · " + post.content.slice(0,85));
                    $("moveDay").focus();
                };
                cards.set(post.id,card);
                slot.append(card);
            }
            slot.ondragover = e => {
                if (!dragging) return;
                e.preventDefault();
                slot.classList.add("over");
            };
            slot.ondragleave = () => slot.classList.remove("over");
            slot.ondrop = e => {
                e.preventDefault();
                slot.classList.remove("over");
                if (dragging && day !== dayKey(new Date(dragging.scheduledAt))) move(dragging,day,clock(new Date(dragging.scheduledAt)));
                dragging = null;
            };
            board.append(slot);
        }
    }
    window.addEventListener("calendar-refresh",e => render(e.detail.posts,e.detail.now));
    refresh();
    $("moveForm").onsubmit = e => {
        e.preventDefault();
        if (selected) move(selected,$("moveDay").value,$("moveTime").value);
    };
    $("cancelMove").onclick = () => { closeMove(selected?.id); note(""); };
    for (const [id,n] of [["prevWeek",-7],["nextWeek",7],["currentWeek",0]]) {
        $(id).onclick = () => { start = n ? offset(start,n) : dayKey(new Date()); refresh(); };
    }
    const form = $("ideaForm");
    const network = $("weekNetwork");
    $("openIdeas").onclick = () => {
        form.hidden = !form.hidden;
        $("openIdeas").setAttribute("aria-expanded",String(!form.hidden));
        if (!form.hidden) $("themeTopic").focus();
    };
    $("weekStart").value = offset(start,1);
    $("weekStart").min = start;
    $("weekNote").textContent = demo ? t("Guest mode uses local prompts.","डेमो में स्थानीय टेम्पलेट इस्तेमाल होते हैं।") :
        t("Your theme and platform go to Groq. Review before adding.","विषय और प्लेटफ़ॉर्म Groq को भेजे जाएंगे। जोड़ने से पहले जाँचें।");
    function recommend() {
        let best;
        try { best = bestHour(read("results",[]),network.value); } catch { /* optional data */ }
        $("suggestion").textContent = best ? t("Best recorded hour · ","दर्ज नतीजों के अनुसार समय · ") + best.name + ":00 · " + best.rate.toFixed(1) + "%" :
            t("Log two posts each at two different hours in Analytics to compare times.","समय की तुलना के लिए एनालिटिक्स में दो अलग घंटों की दो-दो पोस्ट दर्ज करें।");
        if (best) $("weekTime").value = best.name + ":00";
    }
    network.onchange = recommend;
    recommend();
    let batch;
    const report = text => { $("ideasStatus").textContent = text; $("ideasStatus").scrollIntoView({block:"nearest"}); };
    form.onsubmit = async e => {
        e.preventDefault();
        const topic = $("themeTopic").value.trim();
        if (!topic || (batch && !confirm(t("Replace the proposed captions?","सुझाए गए कैप्शन बदलें?")))) return;
        const platform = network.value;
        const day = $("weekStart").value;
        const time = $("weekTime").value;
        const controls = [...form.querySelectorAll("input,select,button,textarea")];
        controls.forEach(c => c.disabled = true);
        report(t("Planning…","योजना बन रही है…"));
        const result = await ideas(topic,platform);
        controls.forEach(c=>c.disabled = false);
        batch = {day, time, platform, topic};
        $("proposals").replaceChildren();
        result.rows.forEach((caption,i) => {
            const label = element("label","");
            const include = document.createElement("input");
            include.type = "checkbox";
            include.checked = true;
            const field = document.createElement("textarea");
            field.rows = 2;
            field.maxLength = 3000;
            field.value = caption;
            const line = dateLabel(new Date(offset(day,i)+"T12:00")) + " · " + time + " · " + platform;
            label.append(include," " + line);
            field.setAttribute("aria-label",line);
            const item = element("div","");
            const hint = element("small","");
            field.oninput = () => captionHint(platform,field.value,hint);
            field.oninput();
            item.append(label,field,hint);
            $("proposals").append(item);
        });
        $("addIdeas").hidden = false;
        report(result.ai ? t("AI captions · Edit or uncheck any day.","AI कैप्शन · बदलाव करें या दिन हटाएँ।") :
            t("Local templates · Edit before adding.","स्थानीय टेम्पलेट · जोड़ने से पहले संपादित करें।"));
    };
    $("addIdeas").onclick = () => {
        if (!batch || batch.topic !== $("themeTopic").value.trim() || batch.platform !== network.value ||
            batch.day !== $("weekStart").value || batch.time !== $("weekTime").value) {
            return report(t("Settings changed. Restore them or generate a new week.","सेटिंग बदल गई है। पहले वाली सेटिंग चुनें या नए कैप्शन बनाएँ।"));
        }
        try {
            const posts = schedule();
            const proposed = [...$("proposals").children].flatMap((row,i) => {
                if (!row.querySelector("input").checked) return [];
                const when = localSlot(offset(batch.day,i),batch.time);
                const content = row.querySelector("textarea").value.trim();
                if (!when || when <= new Date() || !content) throw new Error();
                return [{id:crypto.randomUUID(),platform:batch.platform,content,scheduledAt:when.toISOString()}];
            });
            if (!proposed.length || proposed.some(p=>posts.some(original=>same(original,p)))) {
                return report(t("Select posts and remove duplicates.","पोस्ट चुनें और दोहराव हटाएँ।"));
            }
            write("schedule",[...posts,...proposed]);
            start = batch.day;
            batch = null;
            $("proposals").replaceChildren();
            $("addIdeas").hidden = true;
            refresh();
            $("ideasStatus").textContent = "";
            $("openIdeas").click();
            note(proposed.length + t(" posts added to your schedule."," पोस्ट जोड़ी गईं।"));
            $("weekPlanner").scrollIntoView({block:"start"});
        } catch {report(t("Check captions, future times and storage. No posts added.","कैप्शन, समय और स्टोरेज जाँचें। पोस्ट नहीं जुड़ीं।"));}
    };
}
