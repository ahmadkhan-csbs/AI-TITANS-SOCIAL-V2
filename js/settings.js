import {tr} from "./locale.js";
import { demo, user, auth, sdk, read, write, profile, status } from "./session.js";
import { platforms } from "./planner.js";

const $ = id => document.getElementById(id);
const saved = profile();
$("setName").value = saved.name;
$("setEmail").value = saved.email;
$("setBio").value = saved.bio || "";
$("photo").value = saved.photoURL || "";

$("profile").onsubmit = async event => {
    event.preventDefault();
    const name = $("setName").value.trim();
    const photoURL = $("photo").value.trim();
    if (!name) return status("Enter a display name.", true);
    if (photoURL && new URL(photoURL).protocol !== "https:") return status("Use an HTTPS image URL.", true);
    const bio = $("setBio").value.trim();
    $("saveProfile").disabled = true;
    try {
        if (!demo && name !== user.displayName) await sdk.updateProfile(user, { displayName: name });
        try {
            write("profile", { name, bio, photoURL });
            dispatchEvent(new Event("profilechange"));
            status("Profile saved.");
        } catch {
            status("Browser storage unavailable. Local profile changes were not saved.", true);
        }
    } catch {
        status("Could not update your account. Try signing in again.", true);
    } finally {
        $("saveProfile").disabled = false;
    }
};

const reset = $("reset");
if (demo || !user.providerData.some(provider => provider.providerId === "password")) {
    reset.hidden = true;
    $("securityText").textContent = demo ? tr("This guest workspace has no password.") : "Manage sign-in through your account provider.";
}
reset.onclick = async () => {
    reset.disabled = true;
    try {
        await sdk.sendPasswordResetEmail(auth, user.email);
        status("Check your inbox for the reset link.");
    } catch {
        status("Could not send the link. Try again later.", true);
    } finally {
        reset.disabled = false;
    }
};

function preference(id, key, field, fallback) {
    const input = $(id);
    let previous = fallback;
    try {
        const value = read(key, fallback);
        if (key === "platform" ? platforms.includes(value) : typeof value === "boolean") previous = value;
    } catch { status("Could not load your preferences.", true); }
    input[field] = previous;
    input.onchange = () => {
        try {
            write(key, input[field]);
            previous = input[field];
            status("Preference saved.");
        } catch {
            input[field] = previous;
            status("Could not save this preference.", true);
        }
    };
}
preference("defaultPlatform", "platform", "value", "LinkedIn");
preference("remind", "remind", "checked", true);

if (!demo) await import("./cloud.js");
