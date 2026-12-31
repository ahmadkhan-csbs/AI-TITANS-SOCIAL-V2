import { request, redirect, origin, requireValue } from "./core.js";

const networks = ["instagram", "facebook", "linkedin"];
const validId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,180}$/.test(value);
const allowedAccount = a => a.isActive && !a.needsReconnection && a.isEnabled !== false;

// Use a separate single-profile key for every studio member, never a shared workspace key.
export async function social(env, member, data) {
    const { profileId, socialKey } = member;
    requireValue(validId(profileId) && socialKey, 403, "Social connections are unavailable.");
    const api = async (path, body, id) => {
        const headers = { Authorization: "Bearer " + socialKey, "Content-Type": "application/json" };
        if (id) headers["Idempotency-Key"] = id;
        return request("https://api.zernio.com/v2" + path, {
            method: body ? "POST" : "GET", headers, body: JSON.stringify(body)
        });
    };
    const { action, platform, accountId, conversationId, requestId } = data;
    if (action === "connect") {
        requireValue(networks.includes(platform));
        const scopes = ["posting", "analytics"];
        if (platform !== "linkedin") scopes.push("messaging");
        const connection = await api("/connections", {
            platform, profileId, scopes, hostedSelection: true,
            redirectUrl: origin(env) + "/services.html"
        });
        requireValue(connection.profileId === profileId, 502);
        return redirect(connection.authUrl);
    }
    const query = "?profileId=" + encodeURIComponent(profileId);
    const accounts = (await api("/accounts" + query)).data
        .filter(a => a.profileId === profileId && networks.includes(a.platform) && allowedAccount(a))
        .map(a => ({ id: a.id, platform: a.platform, name: a.displayName || a.username || a.id }));
    if (action === "accounts") return { accounts };
    const account = accounts.find(a => a.id === accountId);
    requireValue(account && validId(accountId), 403, "Reconnect this account first.");
    const scoped = query + "&accountId=" + encodeURIComponent(accountId);
    if (action === "metrics") {
        const {data: rows, meta} = await api("/metrics/posts" + scoped + "&limit=20&metrics=views,likes,comments,shares");
        requireValue(!meta?.analyticsOff?.length, 503, "Live metrics are unavailable.");
        return {rows: rows.filter(r => r.accountId === accountId && r.profileId === profileId).map(r => ({
            date: r.publishedAt, updated: r.lastSyncedAt, views: r.metrics.views, likes: r.metrics.likes,
            comments: r.metrics.comments, shares: r.metrics.shares
        }))};
    }
    if (action === "queue") {
        const rows = (await api("/posts" + scoped + "&limit=25")).data;
        return {posts: rows.filter(p => p.profileId === profileId).map(p => ({
            status: p.status, content: p.content, scheduledFor: p.scheduledFor
        }))};
    }
    if (action === "schedule") {
        const { scheduledFor, content, image } = data;
        requireValue(validId(requestId) && typeof content === "string" && content.trim() && content.length <= 3000);
        requireValue(typeof scheduledFor === "string" && Date.parse(scheduledFor) > Date.now() + 60000,
            400, "Pick a time more than one minute in the future.");
        const body = {
            content, profileId, platforms: [{accountId, platform: account.platform}],
            scheduledFor: new Date(scheduledFor).toISOString(), timezone: "UTC", publishNow: false, isDraft: false
        };
        if (image || account.platform === "instagram") {
            requireValue(typeof image === "string" && /^https:\/\//i.test(image) && image.length < 2048,
                400, "Provide a public HTTPS image for this post.");
            body.mediaItems = [{type:"image", url:image}];
        }
        const post = await api("/posts", body, requestId);
        return { id: post.id, status: post.status };
    }
    requireValue(["threads","messages","reply"].includes(action) && account.platform !== "linkedin");
    const threads = (await api("/conversations" + scoped)).data.filter(t => validId(t.id) && t.accountId === accountId && !t.contactBlocked);
    if (action === "threads") {
        return {threads: threads.map(t => ({id:t.id, name:t.participantName || t.participantUsername || t.id}))};
    }
    requireValue(validId(conversationId) && threads.some(t => t.id === conversationId), 403, "Select a current conversation.");
    if (action === "messages") {
        const rows = (await api("/conversations/" + conversationId + "/messages?sort=sent-desc&accountId=" + accountId)).data;
        return {messages: rows.reverse().filter(m => m.accountId === accountId && m.conversationId === conversationId)
            .map(m => ({name:m.senderName || m.direction, text:m.message, time:m.createdAt}))};
    }
    requireValue(validId(requestId) && typeof data.text === "string" && data.text.trim() && data.text.length <= 1000);
    const sent = await api("/messages", {conversationId, message:data.text}, requestId);
    requireValue(sent.conversationId === conversationId && !sent.partialFailure, 502, "Check the conversation before retrying.");
    return {accepted:true};
}
