import {get, put} from "@vercel/blob";

export function customers(env, storage = {get,put}) {
    const scope = env.VERCEL_ENV === "production" ? "production" : "sandbox";
    const file = key => scope + "/billing/" + Buffer.from(key).toString("base64url") + ".json";
    return {
        async find(key) {
            const result = await storage.get(file(key), {access:"private", useCache:false});
            if (!result) return null;
            const {id} = await new Response(result.stream).json();
            if (!/^cus_[a-zA-Z0-9]+$/.test(id)) throw new Error("Invalid billing record.");
            return id;
        },
        async claim(key, id) {
            try {
                await storage.put(file(key), JSON.stringify({id}), {
                    access:"private", addRandomSuffix:false, allowOverwrite:false, contentType:"application/json"
                });
            } catch (error) {
                // A concurrent checkout may already have saved the customer.
                if (!await this.find(key)) throw error;
            }
        }
    };
}
