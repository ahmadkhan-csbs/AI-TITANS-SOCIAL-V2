// Preview-only smoke test. Never use real addresses or workspace data.
import {randomUUID} from "node:crypto";
import {review} from "../server/reviews.js";

if (process.env.VERCEL_ENV !== "preview") throw Error("Run in a Vercel preview only.");
const actor = name => ({uid:randomUUID(), email:name+"@example.invalid"});
const owner = actor("owner"), guest = actor("guest");
let code, step = "create";
try {
    ({code} = await review(owner,{action:"create",invites:[guest.email],caption:"Check"}));
    step = "permissions";
    const read = {action:"read",code};
    const denied = await review(actor("outside"),read).then(()=>200,err=>err.reviewStatus);
    const snapshot = await review(guest,read);
    if (denied !== 404 || snapshot.invites || snapshot.caption !== "Check") throw Error();
    step = "feedback";
    await review(guest,{action:"comment",decision:"approve",note:"OK",code});
    if ((await review(owner,read)).comments[0]?.decision !== "approve") throw Error();
} catch (err) {
    throw Error("Review check failed during " + step + " (" + err.constructor.name + ")");
} finally {
    if (code) await review(owner,{action:"close",code}).catch(()=>{throw Error("Review cleanup failed");});
}
const status = await review(owner,{action:"read",code}).then(()=>200,err=>err.reviewStatus);
if (status!==404) throw Error("Review still accessible");
console.log("Private review round trip passed");
