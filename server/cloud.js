import {get, put, BlobPreconditionFailedError} from "@vercel/blob";
import {randomUUID} from "node:crypto";

const networks = new Set(["LinkedIn", "Instagram", "Facebook", "X", "Threads"]);
const stale = () => Object.assign(new Error("Cloud copy changed. Check it again before replacing it."), {status:409});

function validate(record) {
    const seen = new Set();
    if (Array.isArray(record?.draft) && Array.isArray(record.schedule) &&
        record.draft.every(d => typeof d?.content === "string" && (!d.draftId || typeof d.draftId === "string") &&
            (d.name === undefined || typeof d.name === "string")) &&
        record.schedule.every(post => {
            if (!post?.id || typeof post.id !== "string" || seen.has(post.id)) return false;
            seen.add(post.id);
            return networks.has(post.platform) && typeof post.content === "string" &&
                typeof post.scheduledAt === "string" && Number.isFinite(Date.parse(post.scheduledAt));
        })) return;
    throw Object.assign(new Error("Invalid drafts or plans."), {status:400});
}

export function pathFor(uid) {
    const scope = process.env.VERCEL_ENV === "production" ? "production" : "sandbox";
    return scope + "/workspaces/" + Buffer.from(uid).toString("base64url") + ".json";
}

export async function cloud(uid, data, storage = {get, put}) {
    const path = pathFor(uid);
    const action = data?.action;
    if (!["pull","push","erase"].includes(action)) {
        throw Object.assign(new Error("Unknown operation."), {status:400});
    }
    if (action === "push") {
        validate(data.record);
        if (Buffer.byteLength(JSON.stringify(data.record)) > 750000) {
            throw Object.assign(new Error("Cloud copy exceeds 750 KB."), {status:413});
        }
    }
    const file = await storage.get(path, {access:"private", useCache:false});
    const current = file ? await new Response(file.stream).json() : {revision:null,record:null};
    if (action === "pull") return current;
    if (data.revision !== current.revision || (file && !file.blob.etag)) throw stale();
    // A deletion keeps only a fresh marker so an older device cannot undo it silently.
    const next = {
        revision: randomUUID(), updatedAt:new Date().toISOString(),
        record: action === "erase" ? null : {draft:data.record.draft, schedule:data.record.schedule}
    };
    try {
        await storage.put(path, JSON.stringify(next), {
            access:"private", addRandomSuffix:false, contentType:"application/json",
            ...(file ? {ifMatch:file.blob.etag, allowOverwrite:true} : {allowOverwrite:false})
        });
    } catch (error) {
        if (error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message)) throw stale();
        throw error;
    }
    return next;
}
