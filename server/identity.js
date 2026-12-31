import { createRemoteJWKSet, jwtVerify } from "jose";

const project = "ai-titans-social";
const keys = createRemoteJWKSet(new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
));

export async function identity(header) {
    const token = /^Bearer ([^\s]+)$/i.exec(header || "")?.[1];
    if (!token) return null;
    const {payload} = await jwtVerify(token, keys, {
        issuer: "https://securetoken.google.com/" + project,
        audience: project,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "iat", "exp", "auth_time"]
    });
    if (payload.email_verified !== true || typeof payload.sub !== "string" ||
        !payload.sub || payload.sub.length > 128 || payload.iat > Date.now()/1000 ||
        payload.auth_time > Date.now()/1000) return null;
    return payload.sub;
}
