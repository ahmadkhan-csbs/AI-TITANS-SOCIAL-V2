import {identity} from "../server/identity.js";
import {cloud} from "../server/cloud.js";

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({error:"POST required."});
    }
    const uid = await identity(req.headers.authorization).catch(() => null);
    if (!uid) return res.status(401).json({error:"Sign in with a verified account."});
    try {
        return res.status(200).json(await cloud(uid, req.body));
    } catch (error) {
        if ([400,409,413].includes(error.status) && error.constructor === Error) {
            return res.status(error.status).json({error:error.message});
        }
        return res.status(503).json({error:"Cloud storage is unavailable. Check the cloud copy before retrying."});
    }
}
