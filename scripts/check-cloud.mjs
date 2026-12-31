// Explicit integration check with a disposable sandbox record. No user data.
import {randomUUID} from "node:crypto";
import {del} from "@vercel/blob";
import {cloud, pathFor} from "../server/cloud.js";

if (process.env.VERCEL_ENV !== "preview") throw Error("Run in a Vercel preview only.");
const uid = "integration-" + randomUUID();
const record = {draft:[{content:"Storage check"}],schedule:[]};
let step = "create";
try {
    const {revision} = await cloud(uid, {action:"push",revision:null,record});
    step = "read";
    const saved = await cloud(uid, {action:"pull"});
    if (saved.revision !== revision || saved.record.draft[0].content !== "Storage check") throw Error();
    step = "conditional update";
    const changed = await cloud(uid,{action:"push",revision,record});
    step = "stale revision";
    const status = await cloud(uid,{action:"erase",revision}).then(() => 200, err => err.status);
    if (status !== 409) throw Error();
    step = "erase";
    await cloud(uid,{action:"erase",revision:changed.revision});
    if ((await cloud(uid,{action:"pull"})).record !== null) throw Error();
    console.log("Private storage round trip passed");
} catch (error) {
    throw Error("Cloud check failed during " + step + " (" + error.constructor.name + ")");
} finally {
    await del(pathFor(uid)).catch(() => {throw Error("Check cleanup failed");});
}
