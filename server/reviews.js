import {get,put,del,BlobPreconditionFailedError} from "@vercel/blob";
import {randomUUID} from "node:crypto";

const day = 86400000;
function check(ok,status=400) {
    if (!ok) throw Object.assign(new Error("Review unavailable"), {reviewStatus:status});
}

export async function review(account, data, storage = {get,put,del}) {
    const {uid,email} = account;
    check(uid && typeof email === "string" && email.trim(),403);
    const author = email.toLowerCase().trim();
    const creating = data.action === "create";
    const code = creating ? randomUUID() : data.code;
    check(typeof code === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(code));
    const path = (process.env.VERCEL_ENV === "production" ? "production" : "sandbox") + "/reviews/"+code+".json";
    let room, etag;
    if (creating) {
        check(typeof data.caption === "string" && data.caption.trim() && data.caption.length <= 3000);
        check(Array.isArray(data.invites) && data.invites.length > 0 && data.invites.length <= 5);
        check(data.invites.every(s=>typeof s==="string" && s.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)));
        const invites = [...new Set(data.invites.map(s=>s.toLowerCase()))];
        check(!invites.includes(author));
        room = {owner:uid, invites, caption:data.caption, comments:[], expires:Date.now()+7*day};
    } else {
        const file = await storage.get(path,{access:"private", useCache:false});
        check(file?.blob?.etag,404);
        etag = file.blob.etag;
        room = await new Response(file.stream).json();
        check(room.expires > Date.now(),404);
    }
    const owner = room.owner === uid;
    const number = room.invites.indexOf(author)+1;
    check(owner || number,404);
    try {
        if (data.action === "close") {
            check(owner,403);
            await storage.del(path,{ifMatch:etag});
            return {closed:true};
        }
        if (data.action === "comment") {
            check(typeof data.note === "string" && data.note.trim() && data.note.length <= 800 && room.comments.length < 100);
            check(["comment","approve","changes"].includes(data.decision));
            check(!owner || data.decision === "comment",403);
            room.comments.push({by:owner ? 0 : number, text:data.note.trim(), decision:data.decision, at:Date.now()});
        }
        if (creating || data.action === "comment") {
            await storage.put(path,JSON.stringify(room),{
                access:"private",addRandomSuffix:false,contentType:"application/json",
                ttlDays:Math.max(1,Math.ceil((room.expires-Date.now())/day)),
                ...(etag ? {allowOverwrite:true,ifMatch:etag} : {allowOverwrite:false})
            });
        } else check(data.action === "read");
    } catch(error) {
        if (error instanceof BlobPreconditionFailedError) check(false,409);
        throw error;
    }
    return {code,owner,caption:room.caption,comments:room.comments,expires:room.expires,
        ...(owner ? {invites:room.invites} : {reviewer:number})};
}
