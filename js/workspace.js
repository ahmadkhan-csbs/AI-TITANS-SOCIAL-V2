const pages = {
    dashboard: ["Dashboard", "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"],
    "ai-content": ["AI Content", "M12 3l2.8 6.2L21 12l-6.2 2.8L12 21l-2.8-6.2L3 12l6.2-2.8z M19 2v4m-2-2h4"],
    scheduler: ["Scheduler", "M3 5h18v16H3z M3 10h18M8 3v4m8-4v4M7 14h3m4 0h3m-10 3h3"],
    analytics: ["Analytics", "M4 4v16h17M9 15v-4m5 4V5m5 10V8"],
    inbox: ["Inbox", "M3 4h18v13H9l-6 4z M8 9h8m-8 4h5"],
    settings: ["Settings", "M3 7h4m4 0h10M3 17h10m4 0h4 M7 4h4v6H7z M13 14h4v6h-4z"]
};

async function start() {
    const { user, demo, sdk, auth, profile, route, status } = await import("./session.js");
    const page = document.body.dataset.page;
    if (demo && page === "services") return location.replace(route("settings.html"));
    if (!demo) pages.services = ["Services", "M4 12h16M12 4v16"];
    if (!Object.hasOwn(pages, page)) throw new Error("Unknown page");
    const side = document.getElementById("sidebar");
    side.innerHTML = `
        <a href="index.html" class="brand"><img src="assets/favicon.svg" alt="">AI Titans <span>Social</span></a>
        <nav aria-label="Workspace">${Object.entries(pages).map(([id,[label,path]]) =>
            `<a href="${id}.html" ${id === page ? 'aria-current="page"' : ""}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${label}</a>`
        ).join("")}</nav>
        <div class="identity">
            <a href="settings.html" id="identity"></a>
            <button id="logoutBtn">${demo ? "Exit demo" : "Log out"}</button>
        </div>`;
    const paint = () => {
        const identity = document.getElementById("identity");
        const { name, photoURL } = profile();
        identity.textContent = name;
        if (typeof photoURL === "string" && photoURL.startsWith("https://")) {
            const avatar = new Image(32, 32);
            avatar.referrerPolicy = "no-referrer";
            avatar.alt = "";
            avatar.onerror = () => avatar.remove();
            avatar.src = photoURL;
            identity.prepend(avatar);
        }
    };
    paint();
    window.addEventListener("profilechange", paint);
    document.querySelectorAll("a[href]").forEach(link => {
        if (demo && Object.hasOwn(pages, link.getAttribute("href").split(".")[0])) {
            link.href = route(link.href);
        }
    });
    if (demo) setupDemoExit();
    document.getElementById("logoutBtn").onclick = async event => {
        if (demo) return document.getElementById("exitDemo").showModal();
        if (!confirm("Log out of your workspace?")) return;
        const button = event.currentTarget;
        button.disabled = true;
        try {
            await sdk.signOut(auth);
            location.replace("login.html");
        } catch {
            button.disabled = false;
            status("Could not sign out. Check your connection and try again.", true);
        }
    };
    document.getElementById("mode").textContent = demo ? "Guest demo · Saved in this browser" : "Personal workspace · Saved in this browser";
    if (demo) document.getElementById("signIn").hidden = false;
    await import(`./${page}.js`);
    document.getElementById("loading").remove();
    document.getElementById("workspace").hidden = false;
    window.dispatchEvent(new Event("workspace-ready"));
}

function setupDemoExit() {
    const dialog = document.createElement("dialog");
    dialog.id = "exitDemo";
    dialog.setAttribute("aria-labelledby", "exitTitle");
    dialog.innerHTML = `
        <div class="stack">
            <h2 id="exitTitle">Leave the guest demo?</h2>
            <p>Anyone using this browser profile can reopen saved guest drafts, plans and preferences.
            Clearing removes them and this tab’s unfinished plan. Close other demo tabs on shared devices.</p>
            <p role="alert" class="error" hidden>Could not clear all guest data. Check browser storage.</p>
            <div class="actions">
                <button id="keepGuest">Keep and exit</button>
                <button id="clearGuest" class="danger">Clear and exit</button>
                <button id="stayGuest" autofocus>Cancel</button>
            </div>
        </div>`;
    document.body.append(dialog);
    dialog.querySelector("#stayGuest").onclick = () => dialog.close();
    dialog.querySelector("#keepGuest").onclick = () => location.assign("index.html");
    dialog.querySelector("#clearGuest").onclick = () => {
        if (!confirm("Permanently clear guest data in this browser? This cannot be undone.")) return;
        try {
            for (const storage of [localStorage, sessionStorage]) {
                for (const name of Object.keys(storage)) {
                    if (name.startsWith("titans:guest:")) storage.removeItem(name);
                }
            }
            dispatchEvent(new Event("guest-cleared"));
            location.replace("index.html");
        } catch {
            dialog.querySelector(".error").hidden = false;
        }
    };
    // Don't show a cached copy of cleared data when navigating back.
    addEventListener("pageshow", event => {
        if (event.persisted) location.reload();
    });
}

start().catch(() => {
    document.getElementById("loading").innerHTML =
        'Workspace unavailable. Check your connection. <a href="login.html">Sign in</a> or <a href="dashboard.html?demo=1">open the guest demo</a>.';
});
