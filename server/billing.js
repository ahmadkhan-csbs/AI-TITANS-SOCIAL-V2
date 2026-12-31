import { request, redirect, origin, requireValue } from "./core.js";

// Stripe is the source of truth. Never grant access from the Checkout redirect.
export async function billing(env, records, uid, action) {
    const token = env.STUDIO_STRIPE_KEY;
    const price = env.STUDIO_STRIPE_PRICE;
    const live = token?.startsWith("sk_live_");
    requireValue((token?.startsWith("sk_test_") || (live && env.VERCEL_ENV === "production" && env.STUDIO_LIVE_BILLING === "enabled")) &&
        /^price_[a-zA-Z0-9]+$/.test(price), 503, "Billing is unavailable.");
    const back = origin(env) + "/services.html";
    const key = "studio:customer:" + (live ? "live:" : "test:") + uid;
    const stripe = (path, params, id) => {
        const headers = {Authorization:"Bearer " + token};
        if (id) headers["Idempotency-Key"] = id;
        return request("https://api.stripe.com/v1/" + path, {
            headers, method:params ? "POST" : "GET",
            body:params ? new URLSearchParams(params) : undefined
        });
    };
    let customer = await records.find(key);
    if (!customer && action === "checkout") {
        const created = await stripe("customers", {"metadata[firebase_uid]":uid}, "customer-" + encodeURIComponent(uid));
        requireValue(/^cus_[a-zA-Z0-9]+$/.test(created.id), 502);
        await records.claim(key, created.id);
        customer = await records.find(key);
    }
    if (!customer) {
        requireValue(action === "membership", 409, "Start checkout first.");
        return { active:false, portal:false, live };
    }
    requireValue(/^cus_[a-zA-Z0-9]+$/.test(customer), 502);
    if (action === "portal") {
        return redirect((await stripe("billing_portal/sessions", {customer, return_url:back})).url);
    }
    const {data} = await stripe("subscriptions?customer=" + customer + "&limit=100");
    const active = data.some(s => s.customer === customer && ["active","trialing"].includes(s.status) &&
        s.items.data.some(i => i.price.id === price));
    const existing = data.some(s => !["canceled","incomplete_expired"].includes(s.status));
    if (action === "membership") return {active, portal:true, existing, live};
    requireValue(!existing, 409, "Manage the existing subscription in the billing portal.");
    const sessions = await stripe("checkout/sessions?customer=" + customer + "&status=open&limit=1");
    if (sessions.data.length) {
        const session = sessions.data[0];
        requireValue(session.mode === "subscription" && session.metadata?.price === price, 409, "An earlier checkout is still open.");
        return redirect(session.url);
    }
    const checkout = await stripe("checkout/sessions", {
        mode:"subscription", customer, "line_items[0][price]":price, "line_items[0][quantity]":"1",
        "metadata[price]":price, success_url:back, cancel_url:back
    }, "checkout-" + customer + "-" + Math.floor(Date.now()/300000));
    return redirect(checkout.url);
}
