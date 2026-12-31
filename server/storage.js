import {request, requireValue} from "./core.js";

export function store(env) {
    const url = env.UPSTASH_REDIS_REST_URL;
    const token = env.UPSTASH_REDIS_REST_TOKEN;
    requireValue(url?.startsWith("https://") && token, 503, "Cloud storage is unavailable.");
    return async (...args) => {
        const {result, error} = await request(url, {
            method:"POST", headers:{Authorization:"Bearer " + token, "Content-Type":"application/json"},
            body:JSON.stringify(args)
        });
        if (error) throw new Error("Storage unavailable");
        return result;
    };
}

// Compare and update atomically. Keep a revision even after deletion to reject stale uploads.
const save = `
local rev = tonumber(redis.call("HGET",KEYS[1],"rev") or "0")
if rev ~= tonumber(ARGV[1]) then return -1 end
redis.call("HSET",KEYS[1],"rev",rev+1,"record",ARGV[2])
return rev+1`;

export async function sync(redis, uid, data) {
    const key = "studio:cloud:" + uid;
    if (data.action === "pull") {
        const [revision, value] = await redis("HMGET", key, "rev", "record");
        return { revision: Number(revision || 0), record: value && JSON.parse(value) };
    }
    requireValue(Number.isSafeInteger(data.revision) && data.revision >= 0);
    const record = data.action === "erase" ? null : data.record;
    if (data.action !== "erase") {
        requireValue(Array.isArray(record?.draft) && Array.isArray(record.schedule));
        requireValue(record.draft.every(d => typeof d?.content === "string" &&
            (d.draftId === undefined || typeof d.draftId === "string")));
        const ids = new Set();
        for (const p of record.schedule) {
            requireValue(typeof p?.id === "string" && p.id && !ids.has(p.id) &&
                typeof p.content === "string" && typeof p.scheduledAt === "string" && Number.isFinite(Date.parse(p.scheduledAt)) &&
                ["Facebook","LinkedIn","Instagram","Threads","X"].includes(p.platform));
            ids.add(p.id);
        }
    }
    const payload = JSON.stringify(record);
    requireValue(Buffer.byteLength(payload) <= 750000, 413, "Cloud copy exceeds 750 KB.");
    const revision = await redis("EVAL", save, 1, key, data.revision, payload);
    requireValue(revision !== -1, 409, "The cloud copy changed. Refresh it before continuing.");
    return {revision};
}
