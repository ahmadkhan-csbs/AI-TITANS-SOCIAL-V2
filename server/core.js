export function requireValue(value, code = 400, message = "Check your request.") {
    if (!value) throw Object.assign(new Error(message), {code});
}

export async function request(url, options) {
    const result = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(12000) });
    if (!result.ok) throw new Error("Provider error");
    return result.json();
}

export function origin(env) {
    const url = new URL(env.STUDIO_ORIGIN);
    requireValue(url.protocol === "https:" && url.origin === env.STUDIO_ORIGIN, 503, "Invalid service configuration.");
    return url.origin;
}

export function redirect(url) {
    requireValue(typeof url === "string" && new URL(url).protocol === "https:", 502, "Invalid redirect.");
    return {url};
}
