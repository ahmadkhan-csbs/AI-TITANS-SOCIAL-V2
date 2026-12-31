import { identity } from "../server/identity.js";

const requests = new Map();
const minute = 60000;

function limited(uid) {
    const now = Date.now();
    for (const [id, entry] of requests) {
        if (entry.until <= now) requests.delete(id);
    }
    const entry = requests.get(uid) || { count: 0, until: now + minute };
    requests.set(uid, entry);
    return ++entry.count > 10;
}

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({error: "POST required"});
    }
    const prompt = req.body?.prompt;
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
        return res.status(400).json({error: "Enter a prompt of up to 4,000 characters."});
    }
    const uid = await identity(req.headers.authorization).catch(() => null);
    if (!uid) return res.status(401).json({error: "Sign in with a verified email."});
    if (limited(uid)) {
        res.setHeader("Retry-After", "60");
        return res.status(429).json({error: "Try again in one minute."});
    }
    if (!process.env.GROQ_API_KEY) return res.status(503).json({error: "Generation unavailable."});
    try {
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            signal: AbortSignal.timeout(18000),
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer " + process.env.GROQ_API_KEY
            },
            body: JSON.stringify({
                model: "llama-3.3-70b-versatile",
                messages: [
                    {role: "system", content: "Write a social post in the requested platform, tone and length."},
                    {role: "user", content: prompt}
                ],
                max_tokens: 500, temperature: 0.8
            })
        });
        if (!response.ok) throw new Error();
        const result = (await response.json()).choices?.[0]?.message?.content;
        if (typeof result !== "string" || !result.trim()) throw new Error();
        return res.status(200).json({result});
    } catch {
        return res.status(502).json({error: "Generation unavailable. Try again later."});
    }
}
