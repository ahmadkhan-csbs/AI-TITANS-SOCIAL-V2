# Connected services pilot

The existing guest demo and local planner remain independent. A verified Firebase account can open **Services**. Access is opt-in by UID on the server. Running a static server alone only supports the original local tools.

## Server configuration

Use untracked local environment variables for development and project-specific encrypted environment variables for deployment. Keep all provider keys off the client. Use separate test and production resources. Never put credentials into the repository, issue tracker or chat.

| Server variable | Purpose |
| --- | --- |
| `STUDIO_ORIGIN` | Exact HTTPS app origin with no trailing slash. Register its `/services.html` return URL with the connection provider. |
| `STUDIO_MEMBERS` | JSON object keyed by the verified user's Firebase UID. An empty object denies every request. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Dedicated Upstash Redis REST database with read, write and EVAL. Required for cloud sync and Stripe customer references. |
| `STUDIO_STRIPE_KEY`, `STUDIO_STRIPE_PRICE` | Stripe test secret and an active recurring Price ID in the same account. Configure the customer portal for cancellation and payment method updates. |
| `STUDIO_LIVE_BILLING` | Leave unset for testing. A live key is rejected unless this value is explicitly set to `enabled`. |

Example member map with placeholders

```json
{
  "cloud-only-uid": {},
  "pilot-uid": {
    "profileId": "single-profile-id",
    "socialKey": "replace-with-single-profile-key",
    "billing": false
  }
}
```

Assign one dedicated [Zernio profile](https://docs.zernio.com/) and one restricted API key per social member. Never assign a workspace-wide key or reuse a profile. This pilot uses manual provisioning. Remove a member to deny new requests and revoke their provider access separately. Deal with pending posts and subscriptions before removing a member.

## Verification before enabling real use

1. In an isolated preview use a test Firebase account and a dedicated Redis database. On device A choose **Check cloud copy** then **Upload this device**. On device B check the revision and restore. A stale upload must fail after the other device uploads. Test deletion. Only saved versions and local plans sync. Preferences, unfinished forms and chat history are excluded. Each copy is limited to 750 KB. Cloud replacement is explicit and does not merge records.
2. Use test destinations on Zernio with the posting, analytics and applicable messaging permissions approved. Check hosted account selection, reconnect, expiry and revocation. Verify provider and network eligibility, costs and regional restrictions. The server calls [Zernio API v2](https://zernio.com/openapi-v2.json).
3. With permission to publish to the test destination, select a future local plan at least a minute away. Instagram requires a publicly accessible image. Confirm the separate queue operation. Verify final status and cancellation in Zernio. Local edits and deletion do not affect provider jobs. Check the provider queue before retrying an ambiguous error. Automatic delivery depends on the provider.
4. Check performance using a known post. Optional polling runs every minute while the page is visible. Networks may update later. The page shows the first 20 metric rows and 25 recent posts. The inbox covers the first page of supported Facebook and Instagram conversations and the latest page of messages. Verify with a consented test recipient. Replies can accept message requests. LinkedIn messaging is excluded.
5. To test subscriptions set `billing` to true on a social member. Connect an eligible account first. Use Stripe test mode for successful, declined, duplicate and canceled subscriptions. Automatic publishing checks Stripe for an active or trialing subscription to the configured price on each queue request. There is no webhook cache. The portal handles cancellation. Canceling does not retract jobs already sent. Review pricing, refund terms, tax, support and provider data policies before a commercial launch.

Run `npm test` and `CHROMIUM_PATH=/usr/bin/chromium python tests/test_workspace.py` for offline checks. Tests simulate external calls. They cannot establish account permissions, network delivery or successful settlement.
