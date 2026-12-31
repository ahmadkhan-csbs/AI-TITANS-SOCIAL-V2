import {identity} from "../server/identity.js";
import {requireValue} from "../server/core.js";
import {customers} from "../server/customers.js";
import {billing} from "../server/billing.js";
import {social} from "../server/social.js";

export async function run(env, uid, data, records = customers(env)) {
    const members = JSON.parse(env.STUDIO_MEMBERS || "{}");
    const member = Object.hasOwn(members, uid) && members[uid];
    requireValue(member, 403, "Connected services are unavailable for this account.");
    const connected = Boolean(member.socialKey && member.profileId && env.STUDIO_ORIGIN);
    const paid = member.billing === true;
    const {action} = data;
    requireValue(connected, 403, "Social connections are unavailable.");
    requireValue(!Object.entries(members).some(([id, other]) => id !== uid &&
        (other.profileId === member.profileId || other.socialKey === member.socialKey)), 503, "Check account configuration.");
    if (action === "features") return {social:true, paid};
    if (["membership","checkout","portal"].includes(action)) {
        requireValue(paid, 403);
        return billing(env, records, uid, action);
    }
    if (paid && action === "schedule") {
        const membership = await billing(env, records, uid, "membership");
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
