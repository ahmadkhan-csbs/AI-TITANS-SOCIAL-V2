import {demo,user} from "./session.js";
import {hi} from "./locale.js";

async function request(prompt) {
    const response = await fetch("/api/generate", {
        method:"POST", signal:AbortSignal.timeout(25000),
        headers:{"Content-Type":"application/json", Authorization:"Bearer " + await user.getIdToken()},
        body:JSON.stringify({prompt})
    });
    if (!response.ok) throw new Error();
    const {result} = await response.json();
    if (!result?.trim()) throw new Error();
    return result;
}

export async function ideas(topic, network) {
    if (!demo) {
        try {
            const result = await request(`Write seven distinct short ${network} captions in ${hi ? "Hindi" : "English"} about ${JSON.stringify(topic)}. One per day. Return only a JSON array of 7 strings, each at most 140 characters. No markdown.`);
            const rows = JSON.parse(result.slice(result.indexOf("["),result.lastIndexOf("]")+1));
            if (Array.isArray(rows) && rows.length === 7 && new Set(rows).size === 7 &&
                rows.every(s=>typeof s === "string" && s.trim() && s.length <= 3000)) return {rows, ai:true};
        } catch { /* The user can still plan from local prompts. */ }
    }
    const starters = hi ? [
        "आपने शुरुआत कैसे की?", "पहली कोशिश में क्या सीखा?", "आज एक छोटा प्रयोग करें।",
        "कौन सी गलती से बचना चाहिए?", "एक ऐसा सुझाव दें जो आपके काम आया।", "क्या बदलना चाहेंगे?", "इस हफ्ते की सबसे बड़ी सीख क्या थी?"
    ] : [
        "What got you started?", "What did your first attempt teach you?", "Try one small experiment today. What would you test?",
        "Which mistake would you help a beginner avoid?", "Share one tip that saved you time.", "What would you change next?",
        "Looking back at this week, what surprised you?"
    ];
    return {rows:starters.map(line => topic + " — " + line), ai:false};
}

export async function hashtags(topic, network) {
    if (!demo) {
        try {
            const result = await request(`Return five relevant ${hi ? "Hindi" : "English"} hashtags for ${network}, separated by spaces, for topic ${JSON.stringify(topic)}. Only hashtags.`);
            const tags = [...new Set(result.match(/#[\p{L}\p{M}\p{N}_]+/gu))].slice(0,8);
            if (tags.length) return {tags, ai:true};
        } catch { /* Labeled fallback below. */ }
    }
    const words = topic.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    return {tags:[...new Set([words.slice(0,3).join(""),...words])].filter(Boolean).slice(0,5).map(w=>"#"+Array.from(w).slice(0,40).join("")),ai:false};
}
