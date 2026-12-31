import {identity} from "../server/identity.js";
import {requireValue} from "../server/core.js";
import {sync, store} from "../server/storage.js";
import {billing} from "../server/billing.js";
import {social} from "../server/social.js";

export async function run(env, uid, data) {
    const members = JSON.parse(env.STUDIO_MEMBERS || "{}");
    const member = Object.hasOwn(members, uid) && members[uid];
    requireValue(member, 403, "Connected services are unavailable for this account.");
    const cloud = Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
    const connected = Boolean(member.socialKey && member.profileId && env.STUDIO_ORIGIN);
    const paid = member.billing === true;
    const {action} = data;
    if (action === "features") return {cloud, social:connected, paid:paid && connected && cloud};
    if (["push","pull","erase"].includes(action)) return sync(store(env), uid, data);
    requireValue(connected, 403, "Social connections are unavailable.");
    requireValue(!Object.entries(members).some(([id, other]) => id !== uid &&
        (other.profileId === member.profileId || other.socialKey === member.socialKey)), 503, "Check account configuration.");
    if (["membership","checkout","portal"].includes(action)) {
        requireValue(paid, 403);
        return billing(env, store(env), uid, action);
    }
    if (paid && action === "schedule") {
        const membership = await billing(env, store(env), uid, "membership");
        requireValue(membership.active, 403, "A subscription is required for automatic publishing.");
    }
    return social(env, member, data);
}

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        requireValue(req.method === "POST", 405, "POST required.");
        const uid = await identity(req.headers.authorization).catch(() => null);
        requireValue(uid, 401, "Sign in with a verified account.");
        requireValue(typeof req.body?.action === "string");
        const result = await run(process.env, uid, req.body);
        return res.status(200).json(result);
    } catch (error) {
        const known = Number.isInteger(error.code) && error.code >= 400 && error.code <= 599;
        return res.status(known ? error.code : 502).json({
            error: known ? error.message : "Service unavailable. Verify provider status before retrying."
        });
    }
}
