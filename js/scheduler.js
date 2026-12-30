import { auth } from "../firebase/firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";

const storageKey = "aiTitansSocialScheduledPosts";
const form = document.getElementById("scheduleForm");
const platform = document.getElementById("schedulePlatform");
const content = document.getElementById("postContent");
const dateInput = document.getElementById("scheduleDate");
const timeInput = document.getElementById("scheduleTime");
const scheduledList = document.getElementById("scheduledList");
const emptyState = document.getElementById("emptyState");
const postCount = document.getElementById("postCount");
const logoutBtn = document.getElementById("logoutBtn");

function getPosts() {
    try {
        const posts = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        return Array.isArray(posts) && posts.every(post =>
            post && typeof post.id === "string" && typeof post.scheduledAt === "string"
        ) ? posts : null;
    } catch {
        return null;
    }
}

function savePosts(posts) {
    try {
        localStorage.setItem(storageKey, JSON.stringify(posts));
        return true;
    } catch {
        alert("Schedule not saved. Check browser storage and retry.");
        return false;
    }
}

function formatDate(dateTime) {
    return new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(new Date(dateTime));
}

let refreshTimer;

function renderPosts() {
    clearTimeout(refreshTimer);
    scheduledList.replaceChildren();
    const saved = getPosts();
    if (!saved) {
        postCount.textContent = "Cannot read this browser’s schedule. Check storage and reload.";
        emptyState.classList.add("hidden");
        return;
    }
    const posts = saved
        .filter((post) => new Date(post.scheduledAt).getTime() > Date.now())
        .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    if (posts.length) {
        // Long deadlines exceed the signed 32-bit timeout limit.
        const delay = new Date(posts[0].scheduledAt).getTime() - Date.now();
        refreshTimer = setTimeout(renderPosts, Math.min(delay, 2147483647));
    }
    postCount.textContent = `${posts.length} post${posts.length === 1 ? "" : "s"} scheduled`;
    emptyState.classList.toggle("hidden", posts.length > 0);

    posts.forEach((post) => {
        const card = document.createElement("article");
        card.className = "scheduled-card";

        const meta = document.createElement("div");
        meta.className = "post-meta";
        const badge = document.createElement("span");
        badge.className = "platform-badge";
        badge.textContent = post.platform;
        const date = document.createElement("span");
        date.className = "post-date";
        date.textContent = formatDate(post.scheduledAt);
        meta.append(badge, date);

        const postText = document.createElement("p");
        postText.className = "post-content";
        postText.textContent = post.content;

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-btn";
        deleteButton.type = "button";
        deleteButton.innerHTML = '<i class="fa-regular fa-trash-can"></i> Remove';
        deleteButton.addEventListener("click", () => {
            const saved = getPosts();
            if (!saved) return alert("Could not read the schedule. No posts were removed.");
            if (!savePosts(saved.filter((item) => item.id !== post.id))) return;
            renderPosts();
        });

        card.append(meta, postText, deleteButton);
        scheduledList.appendChild(card);
    });
}

form.addEventListener("submit", (event) => {
    event.preventDefault();
    const scheduledAt = new Date(`${dateInput.value}T${timeInput.value}`);
    const postText = content.value.trim();

    if (!postText) {
        alert("Please write post content before scheduling.");
        content.focus();
        return;
    }

    if (Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
        alert("Please choose a future date and time.");
        return;
    }

    // Date normalizes a nonexistent wall time during a spring-forward gap.
    const [year, month, day] = dateInput.value.split("-").map(Number);
    const [hour, minute] = timeInput.value.split(":").map(Number);
    if (scheduledAt.getFullYear() !== year || scheduledAt.getMonth() + 1 !== month ||
        scheduledAt.getDate() !== day || scheduledAt.getHours() !== hour ||
        scheduledAt.getMinutes() !== minute) {
        alert("This local time does not exist in your time zone. Choose another time.");
        timeInput.focus();
        return;
    }

    const posts = getPosts();
    if (!posts) return alert("Cannot read the current schedule. Your changes were not saved.");
    posts.push({
        id: crypto.randomUUID(),
        platform: platform.value,
        content: postText,
        scheduledAt: scheduledAt.toISOString()
    });

    if (!savePosts(posts)) return;
    form.reset();
    setDefaultDateTime();
    renderPosts();
});

function setDefaultDateTime() {
    const nextHour = new Date();
    nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
    const toLocalDate = (date) => {
        const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
        return offsetDate.toISOString().split("T")[0];
    };
    dateInput.min = toLocalDate(new Date());
    dateInput.value = toLocalDate(nextHour);
    timeInput.value = nextHour.toTimeString().slice(0, 5);
}

onAuthStateChanged(auth, (user) => {
    if (!user) window.location.href = "login.html";
});

logoutBtn.addEventListener("click", async () => {
    if (!window.confirm("Do you want to log out?")) return;
    await signOut(auth);
    window.location.href = "login.html";
});

window.addEventListener("storage", event => {
    if (event.key === storageKey || event.key === null) renderPosts();
});
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderPosts();
});

setDefaultDateTime();
renderPosts();
