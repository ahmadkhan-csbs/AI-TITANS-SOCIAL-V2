import {user, write, key} from "./session.js";
import {drafts, schedule, element} from "./planner.js";

const $ = id => document.getElementById(id);
const account = $("account");
const recipient = $("recipient");
const notice = $("servicesResult");
const dateLabel = date => date ? new Date(date).toLocaleString() : "—";
let busy = false;
let cloud;
let plans = [];
let mayPublish = false;

async function call(action, params = {}) {
    const response = await fetch("/api/studio", {
        method: "POST", headers: {Authorization: "Bearer " + await user.getIdToken(), "Content-Type":"application/json"},
        body: JSON.stringify({action, ...params})
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Request failed.");
    return result;
}

async function run(task) {
    if (busy) return;
    busy = true;
    const controls = Array.from(document.querySelectorAll("main :is(select,input,textarea,button):enabled"));
    controls.forEach(el => el.disabled = true);
    notice.textContent = "Working…";
    try {
        const message = await task();
        notice.textContent = message || "";
        notice.classList.remove("error");
    } catch (error) {
        notice.textContent = error.message;
        notice.classList.add("error");
    } finally {
        controls.forEach(el => el.disabled = false);
        $("push").disabled = !cloud;
        $("erase").disabled = $("restore").disabled = !cloud?.record;
        $("schedule").disabled = !mayPublish || !plans.length;
        $("reply").disabled = $("text").disabled = !recipient.value || recipient.dataset.ready !== recipient.value;
        busy = false;
    }
}

function describe(copy) {
    return copy.draft.length + " saved versions and " + copy.schedule.length + " plans";
}

async function checkCloud() {
    cloud = undefined;
    $("revision").textContent = "";
    cloud = await call("pull");
    $("revision").textContent = cloud.record ? "Revision " + cloud.revision + " · " + describe(cloud.record) : "No cloud copy.";
}

$("pull").onclick = () => run(checkCloud);
$("push").onclick = () => run(async () => {
    const record = {draft:drafts(), schedule:schedule()};
    if (!confirm("Replace the cloud copy with " + describe(record) + " from this device?")) return;
    await call("push", {revision:cloud.revision, record});
    await checkCloud();
    return "Saved in the cloud.";
});
$("erase").onclick = () => run(async () => {
    if (!confirm("Delete the cloud copy? This cannot be undone.")) return;
    await call("erase", {revision:cloud.revision});
    await checkCloud();
    return "Cloud copy removed.";
});
$("restore").onclick = () => run(async () => {
    const expected = cloud.revision;
    await checkCloud();
    if (cloud.revision !== expected || !cloud.record) return "Cloud copy changed. Review it first.";
    if (!confirm("Replace all saved drafts and plans on this device with " + describe(cloud.record) + "?")) return;
    const previous = localStorage.getItem(key("draft"));
    write("draft", cloud.record.draft);
    try {
        write("schedule", cloud.record.schedule);
    } catch (error) {
        if (previous === null) localStorage.removeItem(key("draft"));
        else localStorage.setItem(key("draft"), previous);
        throw error;
    }
    fillPlans();
    return "Restored the cloud copy on this device.";
});

for (const action of ["checkout","portal"]) {
    $(action).onclick = () => run(async () => location.assign((await call(action)).url));
}
for (const button of document.querySelectorAll("[data-network]")) {
    button.onclick = () => run(async () => {
        const {url} = await call("connect", {platform:button.dataset.network});
        location.assign(url);
    });
}

function fillPlans() {
    const platform = account.selectedOptions[0]?.dataset.platform;
    plans = schedule().filter(p => p.platform.toLowerCase() === platform && Date.parse(p.scheduledAt) > Date.now());
    $("planChoice").replaceChildren(...plans.map(p => new Option(dateLabel(p.scheduledAt) + " · " + p.content.slice(0,48), p.id)));
    $("planChoice").onchange();
    $("schedule").disabled = !mayPublish || !plans.length;
}
const selected = () => plans.find(p => p.id === $("planChoice").value);
$("planChoice").onchange = () => {
    $("caption").textContent = selected()?.content || "Add a future plan for this network in Scheduler.";
    $("image").value = "";
};

function resetReply() {
    recipient.dataset.ready = "";
    $("remoteMessages").replaceChildren();
    $("text").value = "";
    $("text").disabled = $("reply").disabled = true;
}

let currentAccount = "";
account.onchange = () => {
    if ($("text").value && !confirm("Discard this unsent reply and change accounts?")) {
        account.value = currentAccount;
        return;
    }
    currentAccount = account.value;
    $("networkTools").hidden = !account.value;
    $("inbox").hidden = account.selectedOptions[0]?.dataset.platform === "linkedin";
    $("watch").checked = false;
    $("remoteMetrics").replaceChildren();
    $("remoteQueue").replaceChildren();
    recipient.replaceChildren();
    resetReply();
    fillPlans();
};
const remote = (action, body) => call(action, {accountId:account.value,...body});
const accountLabel = () => account.selectedOptions[0].text;
const requests = new Map();
function requestId(payload) {
    const id = JSON.stringify([account.value,payload]);
    if (!requests.has(id)) requests.set(id, crypto.randomUUID());
    return requests.get(id);
}

$("schedule").onclick = () => run(async () => {
    const post = selected();
    if (!post || !schedule().some(p => JSON.stringify(p) === JSON.stringify(post))) {
        fillPlans();
        return "Local plan changed. Review the updated list.";
    }
    const body = {content:post.content, scheduledFor:post.scheduledAt, image:$("image").value.trim()};
    if (!confirm("Queue a real post on " + accountLabel() + " at " + dateLabel(post.scheduledAt) +
        "? Local changes will not cancel it.\n\n" + post.content + "\n" + body.image)) return;
    const result = await remote("schedule", {...body, requestId:account.value + "_" + post.id});
    return "Provider status · " + result.status + " · " + result.id;
});
$("queue").onclick = () => run(async () => {
    const {posts} = await remote("queue");
    $("remoteQueue").replaceChildren(...posts.map(p => element("p", dateLabel(p.scheduledFor) + " · " + p.status + " · " + (p.content || ""))));
    return posts.length + " recent posts.";
});
async function metrics() {
    const current = account.value;
    const {rows} = await remote("metrics");
    if (current !== account.value) return;
    $("remoteMetrics").replaceChildren();
    for (const row of rows) {
        const tr = element("tr","");
        for (const cell of [dateLabel(row.date),row.views,row.likes,row.comments,row.shares,dateLabel(row.updated)]) {
            tr.append(element("td",cell ?? "—"));
        }
        $("remoteMetrics").append(tr);
    }
    return rows.length + " performance records.";
}
$("metrics").onclick = () => run(metrics);
$("watch").onchange = () => { if ($("watch").checked) run(metrics); };
setInterval(() => {
    if (!document.hidden && $("watch").checked && !busy) {
        metrics().catch(() => {
            notice.textContent = "Metrics could not be updated. Check the last sync time.";
        });
    }
}, 60000);

$("threads").onclick = () => run(async () => {
    if ($("text").value && !confirm("Discard this reply and refresh?")) return;
    resetReply();
    recipient.replaceChildren();
    const {threads} = await remote("threads");
    recipient.add(new Option("Choose a conversation", ""));
    for (const thread of threads) recipient.add(new Option(thread.name + " · " + thread.id.slice(-6), thread.id));
    return threads.length + " conversations.";
});
async function messages() {
    resetReply();
    if (!recipient.value) return;
    const result = await remote("messages", {conversationId:recipient.value});
    for (const m of result.messages) {
        $("remoteMessages").append(element("p",dateLabel(m.time) + " · " + m.name + "\n" + (m.text || "[Media]")));
    }
    recipient.dataset.ready = recipient.value;
}
recipient.onchange = () => {
    if ($("text").value && !confirm("Discard this unsent reply and change conversations?")) {
        recipient.value = recipient.dataset.ready;
        return;
    }
    run(messages);
};
$("reply").onclick = () => run(async () => {
    const text = $("text").value.trim();
    if (!recipient.value || recipient.value !== recipient.dataset.ready || !text) return "Select a conversation and write a reply.";
    if (!confirm("Send from " + accountLabel() + " to " + recipient.selectedOptions[0].text + "?\n\n" + text)) return;
    const body = {text, conversationId:recipient.value};
    await remote("reply", {...body, requestId:requestId(body)});
    requests.delete(JSON.stringify([account.value,body]));
    $("text").value = "";
    $("remoteMessages").append(element("p","Accepted by provider · " + text));
    return "Reply accepted. Refresh to check delivery.";
});

run(async () => {
    const features = await call("features");
    $("cloud").hidden = !features.cloud;
    if (!features.social) return features.cloud ? "Cloud sync available." : "Services are not enabled for this account.";
    $("social").hidden = false;
    mayPublish = !features.paid;
    let canSubscribe = false;
    if (features.paid) {
        $("billing").hidden = false;
        const state = await call("membership");
        mayPublish = state.active;
        $("membership").textContent = (state.live ? "" : "Test mode · ") +
            (state.active ? "Subscription active" : "No active publishing subscription");
        canSubscribe = !state.existing;
        $("portal").hidden = !state.portal;
    }
    $("checkout").hidden = true;
    const {accounts} = await call("accounts");
    account.add(new Option("Choose an account", ""));
    for (const item of accounts) {
        const option = new Option(item.platform + " · " + item.name + " · " + item.id.slice(-6), item.id);
        option.dataset.platform = item.platform;
        account.add(option);
    }
    $("checkout").hidden = !canSubscribe || !accounts.length;
    return accounts.length ? "Select a destination to continue." : "Connect a social account to get started.";
});
