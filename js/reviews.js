import {user,read,write} from "./session.js";
import {element} from "./planner.js";
import {t,locale} from "./locale.js";

const $ = id=>document.getElementById(id);
const code = $("reviewCode");
const feedback = $("feedback");
const tools = $("reviewTools");
const message = text => $("teamMessage").textContent = text;
$("teamSignIn").hidden = true;
tools.hidden = false;
try {code.value = read("recentReview","");} catch { /* manual entry still works */ }

function display(room) {
    code.value = room.code;
    $("thread").hidden = false;
    $("endReview").hidden = !room.owner;
    $("snapshot").textContent = room.caption;
    $("decision").value = "comment";
    for (const opt of $("decision").options) opt.hidden = room.owner && opt.value !== "comment";
    $("expiry").textContent = t("Expires ","समाप्ति ") + new Date(room.expires).toLocaleString(locale) +
        (room.owner ? " · "+room.invites.join(", ") : t(" · Reviewer "," · समीक्षक ")+room.reviewer);
    $("notes").replaceChildren();
    for (const item of room.comments) {
        const line = element("article","","post");
        const author = item.by === 0 ? t("Owner","लेखक") : t("Reviewer ","समीक्षक ")+item.by;
        const decision = {approve:t("Approved","स्वीकृत"),changes:t("Changes requested","बदलाव चाहिए"),comment:t("Comment","टिप्पणी")};
        line.append(element("strong",author+" · "+decision[item.decision]),
            element("p",item.text),element("small",new Date(item.at).toLocaleString(locale)));
        $("notes").append(line);
    }
}
async function run(action,data={}) {
    tools.querySelectorAll("input,textarea,select,button").forEach(b=>b.disabled = true);
    message(t("Working…","कृपया रुकें…"));
    try {
        const response = await fetch("/api/reviews",{
            method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await user.getIdToken()},
            body:JSON.stringify({code:code.value.trim(),action,...data})
        });
        const room = await response.json();
        if (!response.ok) {
            if (response.status === 404) $("thread").hidden = true;
            throw new Error(room.error);
        }
        if (room.closed) {
            $("thread").hidden = true;
            code.value = "";
            message(t("Review deleted.","समीक्षा हट गई।"));
        } else {
            display(room);
            message(action === "create" ? t("Share this code with your reviewers.","समीक्षकों को कोड भेजें।") : t("Up to date.","अपडेट हो गया।"));
        }
        if (action !== "read") feedback.value = "";
        try {write("recentReview",code.value);} catch { /* optional */ }
    } catch (error) {message(error.message);}
    finally {tools.querySelectorAll("input,textarea,select,button").forEach(b=>b.disabled = false);}
}
code.oninput = () => { $("thread").hidden = true; feedback.value = ""; };
$("openReview").onclick = () => run("read");
$("shareCaption").onclick = () => {
    const caption = $("output").value.trim();
    const invites = $("invitees").value.split(",").map(v=>v.trim()).filter(Boolean);
    if (!caption || !invites.length || !$("invitees").reportValidity()) return message(t("Enter a caption and email.","कैप्शन और ईमेल दर्ज करें।"));
    if (confirm(t("Share this caption with ","यह कैप्शन साझा करें · ")+invites.join(", ")+"?")) run("create",{invites,caption});
};
$("copyReview").onclick = async () => {
    if (!code.value) return;
    try {await navigator.clipboard.writeText(code.value); message(t("Code copied.","कोड कॉपी हुआ।"));}
    catch {code.select();message(t("Copy the selected code.","चुना हुआ कोड कॉपी करें।"));}
};
$("comment").onclick = () => run("comment",{decision:$("decision").value,note:feedback.value});
$("endReview").onclick = () => {
    if (confirm(t("Delete this review and its comments for everyone?","सभी के लिए समीक्षा और टिप्पणियाँ हटाएँ?"))) run("close");
};
