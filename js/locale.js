export const hi = document.documentElement.lang === "hi";
export const t = (en, hindi) => hi ? hindi : en;
export const locale = hi ? "hi-IN" : undefined;
import hindi from "./hi.js";
export const tr = text => hi && Object.hasOwn(hindi,text) ? hindi[text] : text;

// Translate the original interface before any personal captions, names or messages are loaded.
export function translate(root) {
    if (!hi) return;
    for (const option of root.querySelectorAll("option:not([value])")) option.value = option.textContent;
    for (const el of root.querySelectorAll("[placeholder],[aria-label]")) {
        for (const attr of ["placeholder","aria-label"]) {
            if (el.hasAttribute(attr)) el.setAttribute(attr,tr(el.getAttribute(attr)));
        }
    }
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const original = node.data.trim();
        if (original && Object.hasOwn(hindi,original)) node.data = node.data.replace(original,hindi[original]);
    }
}

translate(document.body);
document.title = tr(document.title);
const container = document.querySelector(".top, header.site, .account main");
if (container) {
    const controls = document.createElement("div");
    controls.className = "displayTools";
    const theme = document.createElement("button");
    const language = document.createElement("button");
    theme.type = language.type = "button";
    function update() {
        const light = document.documentElement.dataset.theme === "light";
        theme.textContent = light ? t("☾ Dark","☾ गहरा") : t("☀ Light","☀ हल्का");
        theme.setAttribute("aria-label",light ? t("Switch to dark mode","गहरा मोड चुनें") : t("Switch to light mode","हल्का मोड चुनें"));
    }
    theme.id = "toggleTheme";
    theme.onclick = () => {
        const root = document.documentElement;
        root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
        try { localStorage.setItem("titans:theme",root.dataset.theme); } catch { /* This page only. */ }
        update();
    };
    update();
    language.id = "toggleLanguage";
    language.textContent = hi ? "English" : "हिन्दी";
    language.lang = hi ? "en" : "hi";
    language.onclick = () => {
        try {
            localStorage.setItem("titans:language",hi ? "en" : "hi");
            location.reload();
        } catch { language.textContent = t("Allow local storage","स्टोरेज की अनुमति दें"); }
    };
    controls.append(theme);
    if (!location.pathname.endsWith("workspace-guide.html")) controls.append(language);
    if (container.matches(".account main")) container.prepend(controls);
    else container.append(controls);
}
