import test from "node:test";
import assert from "node:assert/strict";
import handler, {run} from "../api/studio.js";
import {billing} from "../server/billing.js";
import {sync} from "../server/storage.js";

const member = {profileId:"one", socialKey:"mock-only"};
const env = {
    STUDIO_ORIGIN:"https://example.com", STUDIO_MEMBERS:JSON.stringify({alice:member}),
    STUDIO_STRIPE_KEY:"sk_test_mock", STUDIO_STRIPE_PRICE:"price_123",
    UPSTASH_REDIS_REST_URL:"https://redis.example.com", UPSTASH_REDIS_REST_TOKEN:"mock"
};
const account = {profileId:"one",id:"ig1",platform:"instagram",isActive:true,username:"Studio"};
const plan = {action:"schedule", accountId:"ig1", content:"Post", scheduledFor:"2099-01-01T10:30:00Z", requestId:"123"};
function mock(t, callback) {
    return t.mock.method(globalThis,"fetch",async (address,options) => {
        const url = new URL(address);
        const value = callback(url,options);
        return Response.json(value);
    });
}

test("service requests require identity and an unambiguous server mapping", async t => {
    const transport = mock(t, () => assert.fail("unexpected network access"));
    const res = {setHeader(){}, status(n){this.code=n;return this;}, json(){}};
    await handler({headers:{},body:{action:"features"},method:"POST"},res);
    assert.equal(res.code,401);
    await assert.rejects(run(env,"bob",{action:"accounts", uid:"alice"}),{code:403});
    const shared = {...env,STUDIO_MEMBERS:JSON.stringify({alice:member,bob:member})};
    await assert.rejects(run(shared,"alice",plan),{code:503});
    assert.equal(transport.mock.callCount(),0);
});

test("hosted connection uses the member profile and a fixed return URL", async t => {
    mock(t,(url,options) => {
        assert.equal(url.href,"https://api.zernio.com/v2/connections");
        const data = JSON.parse(options.body);
        assert.equal(data.profileId,"one");
        assert.equal(data.redirectUrl,"https://example.com/services.html");
        assert.deepEqual(data.scopes,["posting","analytics"]);
        return {profileId:"one",authUrl:"https://example.org/authorize"};
    });
    const result = await run(env,"alice",{action:"connect",platform:"linkedin",profileId:"other"});
    assert.equal(result.url,"https://example.org/authorize");
});

test("scheduled posts require owned accounts, a future time and Instagram media", async t => {
    const transport = mock(t,(url,options) => {
        if (url.pathname === "/v2/accounts") return {data:[account,{...account,id:"other",profileId:"two"}]};
        assert.equal(url.pathname,"/v2/posts");
        assert.equal(options.headers["Idempotency-Key"],"123");
        const data = JSON.parse(options.body);
        assert.equal(data.publishNow,false);
        assert.equal(data.scheduledFor,"2099-01-01T10:30:00.000Z");
        assert.deepEqual(data.platforms,[{accountId:"ig1",platform:"instagram"}]);
        return {id:"p",status:"scheduled"};
    });
    await assert.rejects(run(env,"alice",{...plan,accountId:"other"}),{code:403});
    await assert.rejects(run(env,"alice",plan),{code:400});
    await assert.rejects(run(env,"alice",{...plan,scheduledFor:"2020-01-01"}),{code:400});
    assert.equal(transport.mock.callCount(),3);
    assert.equal((await run(env,"alice",{...plan,image:"https://example.org/img.jpg"})).status,"scheduled");
});

test("metrics and replies stay with the selected profile and thread", async t => {
    mock(t,(url,options) => {
        if (url.pathname === "/v2/accounts") return {data:[account]};
        if (url.pathname === "/v2/metrics/posts") return {data:[
            {profileId:"one",accountId:"ig1",metrics:{likes:2}},
            {profileId:"two",accountId:"ig1",metrics:{likes:8}}
        ]};
        if (url.pathname === "/v2/conversations") return {data:[
            {id:"c",accountId:"ig1"},{id:"x",accountId:"other"}
        ]};
        assert.equal(url.pathname,"/v2/messages");
        assert.equal(JSON.parse(options.body).conversationId,"c");
        return {conversationId:"c"};
    });
    const reply = {action:"reply",accountId:"ig1",text:"Hello",requestId:"r"};
    const {rows} = await run(env,"alice",{action:"metrics",accountId:"ig1"});
    assert.deepEqual(rows.map(r=>r.likes),[2]);
    await assert.rejects(run(env,"alice",{...reply,conversationId:"x"}),{code:403});
    assert.equal((await run(env,"alice",{...reply,conversationId:"c"})).accepted,true);
});

test("cloud records use a per-user revision and reject invalid records and stale writes", async () => {
    const records = new Map();
    const redis = async (command,...args) => {
        if (command === "HMGET") return records.get(args[0]) || [null,null];
        const [, ,key,expected,value] = args;
        if ((records.get(key)?.[0] ?? 0) !== expected) return -1;
        records.set(key,[expected+1,value]);
        return expected+1;
    };
    const copy = {action:"push",revision:0,record:{draft:[{content:"hello"}],schedule:[]}};
    await sync(redis,"a",copy);
    await assert.rejects(sync(redis,"a",copy),{code:409});
    await assert.rejects(sync(redis,"b",{...copy,record:{draft:[null],schedule:[]}}),{code:400});
    assert.deepEqual((await sync(redis,"a",{action:"pull"})).record,copy.record);
    assert.equal((await sync(redis,"b",{action:"pull"})).record,null);
    await sync(redis,"a",{action:"erase",revision:1});
    assert.deepEqual(await sync(redis,"a",{action:"pull"}),{revision:2,record:null});
});

test("subscription gates cannot be bypassed using a browser-supplied payment state", async t => {
    mock(t,url=>{
        assert.equal(url.host,"redis.example.com");
        return {result:null};
    });
    const paid = {...env,STUDIO_MEMBERS:JSON.stringify({alice:{...member,billing:true}})};
    await assert.rejects(run(paid,"alice",{...plan,active:true}),{code:403});
    await assert.rejects(billing({...env,STUDIO_STRIPE_KEY:"sk_live_mock"},null,"alice","checkout"),{code:503});
});

test("Stripe checkout, entitlement and portal use server choices", async t => {
    let customer, active = false;
    const redis = async (cmd,key,value) => {
        assert.equal(key,"studio:customer:test:alice");
        if (cmd === "SET") customer=value;
        return customer;
    };
    mock(t,(url,options)=>{
        const params = options.body;
        if (url.pathname === "/v1/customers") return {id:"cus_123"};
        if (url.pathname === "/v1/subscriptions") return {data:active ? [
            {status:"active",customer,items:{data:[{price:{id:"price_123"}}]}}
        ]:[]};
        if (options.method === "GET") return {data:[]};
        assert.equal(params.get("customer"),"cus_123");
        if (url.pathname === "/v1/checkout/sessions") {
            assert.equal(params.get("line_items[0][price]"),"price_123");
            assert.equal(params.get("mode"),"subscription");
        }
        return {url:"https://example.org" + url.pathname};
    });
    assert.equal((await billing(env,redis,"alice","checkout")).url,"https://example.org/v1/checkout/sessions");
    active=true;
    assert.equal((await billing(env,redis,"alice","membership")).active,true);
    await assert.rejects(billing(env,redis,"alice","checkout"),{code:409});
    assert.equal((await billing(env,redis,"alice","portal")).url,"https://example.org/v1/billing_portal/sessions");
});
