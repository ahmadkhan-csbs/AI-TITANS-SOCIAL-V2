try {
    const root = document.documentElement;
    if (localStorage.getItem("titans:theme") === "light") root.dataset.theme = "light";
    if (localStorage.getItem("titans:language") === "hi" && !location.pathname.endsWith("workspace-guide.html")) {
        root.lang = "hi";
    }
} catch { /* Keep defaults when preferences cannot be stored. */ }
