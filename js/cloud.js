import {key, write, user} from "./session.js";
import {drafts, schedule} from "./planner.js";

const $ = id => document.getElementById(id);
const result = $("cloudResult");
let copy;
const describe = record => record.draft.length + " draft versions · " + record.schedule.length + " plans";

async function request(action, record) {
    const response = await fetch("/api/cloud", {
        method: "POST", cache: "no-store",
        headers: {Authorization:"Bearer " + await user.getIdToken(), "Content-Type":"application/json"},
        body: JSON.stringify({action, revision:copy?.revision, record})
    });
    const next = await response.json();
    if (!response.ok) throw new Error(next.error || "Check your connection.");
    copy = next;
    $("cloudSummary").textContent = copy.record ?
        describe(copy.record) + " · Saved " + new Date(copy.updatedAt).toLocaleString() : "No cloud copy yet.";
}

function restore(record) {
    const previous = localStorage.getItem(key("draft"));
    write("draft", record.draft);
    try {
        write("schedule", record.schedule);
    } catch (error) {
        if (previous === null) localStorage.removeItem(key("draft"));
        else localStorage.setItem(key("draft"), previous);
        throw error;
    }
}

const actions = {
    async check() {
        await request("pull");
        return "Cloud copy checked.";
    },
    async upload() {
        const local = {draft:drafts(), schedule:schedule()};
        if (!local.draft.length && !local.schedule.length) return "Save a draft or plan first.";
        if (!confirm("Upload " + describe(local) + " to your account? This replaces your previous cloud copy.")) return;
        await request("push", local);
        return "Uploaded. On your other device, sign in and check the cloud copy.";
    },
    async restore() {
        const revision = copy.revision;
        await request("pull");
        if (!copy.record || copy.revision !== revision) return "Cloud copy changed. Review it before restoring.";
        if (!confirm("Replace this device’s saved drafts and plans with " + describe(copy.record) + "?")) return;
        restore(copy.record);
        return "Restored. Reload other open workspace tabs before editing.";
    },
    async erase() {
        if (!confirm("Delete the cloud copy permanently? Copies on your devices will stay.")) return;
        await request("erase");
        return "Cloud copy deleted.";
    }
};

const buttons = Array.from($("cloudPanel").querySelectorAll("button"));
for (const button of buttons) {
    button.onclick = async () => {
        buttons.forEach(b => b.disabled = true);
        result.classList.remove("error");
        result.textContent = "Working…";
        try {
            result.textContent = await actions[button.dataset.action]() || "Cancelled.";
        } catch (error) {
            copy = undefined;
            $("cloudSummary").textContent = "";
            result.textContent = error.message;
            result.classList.add("error");
        } finally {
            for (const b of buttons) {
                b.disabled = b.dataset.action === "check" ? false : b.dataset.action === "upload" ? !copy : !copy?.record;
            }
            result.scrollIntoView({block:"nearest"});
        }
    };
}
$("cloudPanel").hidden = false;
