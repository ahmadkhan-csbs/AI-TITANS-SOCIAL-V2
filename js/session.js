import {tr} from "./locale.js";
// Demo pages never load a Firebase session or request paid generation.
export const demo = new URLSearchParams(location.search).get("demo") === "1";
export function route(page) {
    const url = new URL(page, location.href);
    if (demo) url.searchParams.set("demo", "1");
    return url.href;
}

async function connect() {
    if (demo) return { user: { displayName: "Guest" } };
    const { auth, sdk } = await import("../firebase/firebase.js");
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user?.emailVerified) {
        location.replace(user ? "login.html?verify=1" : "login.html");
        throw new Error("Sign in with a verified account.");
    }
    const check = current => {
        if (!current?.emailVerified || current.uid !== user.uid) {
            document.body.hidden = true;
            location.replace("login.html");
        }
    };
    sdk.onAuthStateChanged(auth, check);
    window.addEventListener("pageshow", event => {
        if (event.persisted) location.reload();
    });
    window.addEventListener("pagehide", () => { document.body.hidden = true; });
    return { auth, sdk, user };
}

export const { auth, sdk, user } = await connect();
const prefix = demo ? "titans:guest:" : "titans:user:" + encodeURIComponent(user.uid) + ":";
export const key = name => prefix + name;

export function read(name, fallback) {
    const value = localStorage.getItem(key(name));
    return value === null ? fallback : JSON.parse(value);
}

export function write(name, value) {
    localStorage.setItem(key(name), JSON.stringify(value));
}

export function profile() {
    try {
        const saved = read("profile", {});
        return {
            name: user.displayName || user.email || "Member",
            ...saved,
            email: user.email || ""
        };
    } catch {
        return {name: user.displayName || "Member", email: user.email || ""};
    }
}

export function status(text, error = false) {
    const notice = document.getElementById("status");
    notice.textContent = tr(text);
    notice.classList.toggle("error", error);
    if (text && notice.closest(".stack")) notice.scrollIntoView({block: "nearest"});
}

export function download(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], {type}));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
