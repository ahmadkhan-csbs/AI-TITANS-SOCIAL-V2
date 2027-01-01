import {review} from "../server/reviews.js";
import {verifiedAccount} from "../server/identity.js";

export default async function handler(req,res) {
    res.setHeader("Cache-Control","private, no-store");
    if (req.method !== "POST") return res.status(405).json({error:"POST required."});
    const actor = await verifiedAccount(req.headers.authorization).catch(()=>null);
    if (!actor) return res.status(401).json({error:"Sign in with a verified email."});
    try {
        return res.status(200).json(await review(actor, req.body || {}));
    } catch (error) {
        const messages = {400:"Check caption, reviewer addresses or comment limits.",403:"Action unavailable.",
            404:"Review unavailable for this account or expired.",409:"Another reviewer made a change. Refresh first."};
        const status = error.reviewStatus || 503;
        return res.status(status).json({error:messages[status] || "Review storage unavailable."});
    }
}
