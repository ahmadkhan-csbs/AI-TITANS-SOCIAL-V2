import { read, key } from "./session.js";

export const platforms = ["LinkedIn", "Instagram", "Facebook", "X", "Threads"];

export function schedule() {
    const posts = read("schedule", []);
    const ids = new Set();
    if (!Array.isArray(posts)) throw new Error("Invalid schedule");
    for (const item of posts) {
        if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id) ||
            !platforms.includes(item.platform) || typeof item.content !== "string" ||
            typeof item.scheduledAt !== "string" || !Number.isFinite(Date.parse(item.scheduledAt))) {
            throw new Error("Invalid post");
        }
        ids.add(item.id);
    }
    return posts.sort((a,b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
}

export function watchSchedule(render) {
    let timer;
    function refresh() {
        clearTimeout(timer);
        let posts;
        try {
            posts = schedule();
        } catch {
            render(null);
            return;
        }
        const now = new Date();
        const midnight = new Date(now);
        midnight.setHours(24, 0, 0, 0);
        const next = posts.find(p => Date.parse(p.scheduledAt) > now.getTime());
        const until = next ? Math.min(midnight.getTime(), Date.parse(next.scheduledAt)) : midnight.getTime();
        timer = setTimeout(refresh, Math.max(1, until - now.getTime()));
        render(posts, now);
    }
    addEventListener("storage", e => {
        if (!e.key || e.key === key("schedule") || e.key === key("draft")) refresh();
    });
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) refresh();
    });
    refresh();
    return refresh;
}

export function element(tag, text, cls) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    return node;
}

export function postCard(post) {
    const card = element("article", "", "post");
    const meta = element("div", "", "line");
    const stamp = element("time", new Date(post.scheduledAt).toLocaleString(undefined, {
        dateStyle: "medium", timeStyle: "short"
    }));
    stamp.dateTime = post.scheduledAt;
    meta.append(element("strong", post.platform, "tag"), stamp);
    card.append(meta, element("p", post.content));
    return card;
}
