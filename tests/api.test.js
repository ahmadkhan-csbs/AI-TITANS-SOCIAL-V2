import test from "node:test";
import assert from "node:assert/strict";
import generate from "../api/generate.js";

for (const [description, method, body, authorization, expected] of [
    ["GET requests", "GET", null, "", 405],
    ["missing body", "POST", undefined, "", 400],
    ["blank prompts", "POST", {prompt: "  "}, "", 400],
    ["oversized prompts", "POST", {prompt: "a".repeat(4001)}, "", 400],
    ["signed-out callers", "POST", {prompt: "Hello"}, "", 401],
    ["invalid bearer token", "POST", {prompt: "Hello"}, "Bearer invalid", 401]
]) {
    test("reject " + description + " before provider access", async t => {
        const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("offline"); });
        const res = {
            headers: {},
            setHeader(name,value) { this.headers[name] = value; },
            status(code) { this.code = code; return this; },
            json(value) { this.body = value; }
        };
        await generate({ method, body, headers: {authorization} }, res);
        assert.equal(res.code, expected);
        assert.equal(res.headers["Cache-Control"], "no-store");
        assert.equal(typeof res.body.error, "string");
        assert.equal(fetch.mock.callCount(), 0);
    });
}
