import test from "node:test";
import assert from "node:assert/strict";
import {BlobPreconditionFailedError} from "@vercel/blob";
import handler from "../api/cloud.js";
import {cloud} from "../server/cloud.js";

function memory() {
    const files = new Map();
    return {
        async get(path,options) {
            assert.deepEqual(options,{access:"private",useCache:false});
            const entry = files.get(path);
            return entry ? {stream:entry.body, blob:{etag:entry.etag}} : null;
        },
        async put(path,body,options) {
            assert.equal(options.access,"private");
            assert.equal(options.addRandomSuffix,false);
            if (files.has(path)) {
                if (!options.allowOverwrite || options.ifMatch !== files.get(path).etag) throw new BlobPreconditionFailedError();
            } else assert.equal(options.allowOverwrite,false);
            files.set(path,{body,etag:crypto.randomUUID()});
        }
    };
}
const record = {draft:[{content:"Text"}],schedule:[]};
test("private cloud is partitioned by verified user and preserves deletion markers", async () => {
    const store = memory();
    const a = data => cloud("A",data,store);
    const saved = await a({action:"push", revision:null,record});
    assert.deepEqual((await a({action:"pull"})).record,record);
    assert.equal((await cloud("B",{action:"pull",uid:"A"},store)).record,null);
    await a({action:"erase",revision:saved.revision});
    assert.equal((await a({action:"pull"})).record,null);
    await assert.rejects(a({action:"push",revision:saved.revision,record}),{status:409});
});
test("concurrent saves on one revision allow one winner",async () => {
    const store = memory();
    const write = revision => cloud("A",{action:"push",revision,record},store);
    for (const revision of [null,"existing"]) {
        const version = revision ? (await cloud("A",{action:"pull"},store)).revision : null;
        const results = await Promise.allSettled([write(version),write(version)]);
        assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
        assert.equal(results.find(r=>r.status==="rejected").reason.status,409);
    }
});
test("invalid copies and unverified requests are rejected before touching storage",async () => {
    const push = record => cloud("A",{action:"push",revision:null,record},{});
    await assert.rejects(push({draft:[null],schedule:[]}),{status:400});
    await assert.rejects(push({draft:[],schedule:[{id:"a"}]}),{status:400});
    await assert.rejects(push({draft:[{content:"x".repeat(750001)}],schedule:[]}),{status:413});
    const res = {setHeader(){},status(n){this.code=n;return this;},json(){}};
    await handler({method:"POST",headers:{},body:{action:"pull",uid:"A"}},res);
    assert.equal(res.code,401);
});
