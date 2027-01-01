import test from "node:test";
import assert from "node:assert/strict";
import {review} from "../server/reviews.js";
import {groups,bestHour,csv,localSlot} from "../js/insights.js";

test("posting times need repeated observations, ignore rivals and weight impressions",()=>{
    const row = (hour,actions,views=100) => ({hour,platform:"X",actions,views,own:true});
    const rows = [row("08",50),row("08",0,900),row("14",10)];
    assert.equal(bestHour(rows,"X"),null);
    rows.push(row("14",10),{...row("08",999),own:false});
    assert.equal(bestHour(rows,"X").name,"14");
    assert.equal(bestHour(rows,"X").rate,10);
    assert.equal(groups(rows,"hour").length,2);
    assert.equal(bestHour(rows,"LinkedIn"),null);
    assert.equal(localSlot("2025-02-31","10:00"),null);
    assert.equal(csv([["=formula",'a,"b"']]),'"\'=formula","a,""b"""');
});

const owner = {uid:"a",email:"owner@example.org"};
const invited = {uid:"b",email:"guest@example.org"};
function memory(){
    const blobs = new Map();
    return {
        async get(path){const entry=blobs.get(path); return entry && {blob:{etag:entry.id},stream:entry.body};},
        async put(path,body,options){
            assert.equal(options.access,"private");
            assert.equal(options.ttlDays,7);
            if (blobs.has(path)) assert.equal(blobs.get(path).id,options.ifMatch);
            blobs.set(path,{body,id:crypto.randomUUID()});
        },
        async del(path,options){assert.equal(blobs.get(path).id,options.ifMatch);blobs.delete(path);}
    };
}
test("review invitations, approval, account isolation and revocation",async()=>{
    const storage=memory();
    const initial=await review(owner,{action:"create",caption:"A draft",invites:[invited.email.toUpperCase()]},storage);
    const {code}=initial;
    const call=(user,action,extra)=>review(user,{code,action,...extra},storage);
    await assert.rejects(call({uid:"c",email:"other@example.org"},"read"),{reviewStatus:404});
    const result=await call(invited,"comment",{decision:"approve",note:"Ready"});
    assert.equal(result.invites,undefined);
    assert.equal(result.comments[0].by,1);
    await assert.rejects(call(owner,"comment",{decision:"approve",note:"Self"}),{reviewStatus:403});
    await assert.rejects(call(invited,"close"),{reviewStatus:403});
    assert.equal((await call(owner,"read")).comments[0].decision,"approve");
    await call(owner,"close");
    await assert.rejects(call(invited,"read"),{reviewStatus:404});
});

test("review access expires even before storage cleanup",async t=>{
    const storage=memory();
    const {code,expires}=await review(owner,{action:"create",caption:"A draft",invites:[invited.email]},storage);
    t.mock.method(Date,"now",()=>expires);
    await assert.rejects(review(invited,{action:"read",code},storage),{reviewStatus:404});
});
