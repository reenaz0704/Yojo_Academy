# Launch checklist for Pramod

These steps need your accounts. I have not pushed anything or touched a server.

1. **Rotate the KVM 2 DB/Redis passwords.** The old ones were shared in chat, so never reuse them. On KVM 2, copy `deploy/kvm2/.env.example` to `.env`, fill every value with a NEW random value, and run `chmod 600 .env`.
2. **GitHub.** Decide where the code lives. The current remote is `reenaz0704/Yojo_Academy`, and it has a `vercel.json` commit that this copy doesn't. Then say "OK, commit and push", and the GitHub Actions workflow builds `yojo-api`, `yojo-frontend` and `yojo-mission-api` into `ghcr.io/<owner>/...`.
3. **Registry login on both servers.** Create a GitHub token with `read:packages`, then run `docker login ghcr.io -u <github-user>` on KVM 2 and on KVM 4. Set `REGISTRY=ghcr.io/<owner>` in both `.env` files.
4. **KVM 4 first.**
   1. Fill `deploy/kvm4/.env`. `MISSION_SERVICE_SECRET` must be the same as on KVM 2.
   2. Set up the wildcard DNS challenge (`LAB_DNS_PROVIDER` plus the API token for your DNS host).
   3. Run `sh deploy/kvm4/setup-labs.sh` once to build the lab images, then run `docker compose up -d` in `deploy/kvm4`.
5. **KVM 2.** Run `docker compose up -d` in `deploy/kvm2`. Hostinger's Docker Manager can import this compose file. `migrate` runs first, then the API starts.
6. **First admin.** Run `docker compose run --rm api node dist-ops/scripts/bootstrap-admin.js you@yojosolutions.com` and open the invite link it prints.
7. **Zoho (ZeptoMail).**
   1. Add `yojoacademy.com` as a sending domain.
   2. Publish the SPF, DKIM and bounce CNAME records ZeptoMail shows, plus Zoho Mail's MX records if you want inboxes.
   3. Add a DMARC record: `_dmarc TXT "v=DMARC1; p=quarantine; rua=mailto:<you>"`.
   4. Copy the Send Mail token into `ZEPTOMAIL_TOKEN`.
   5. Test by signing up with your own email and checking that the OTP arrives.
8. **Razorpay.**
   1. Start with test keys: set `PAYMENT_PROVIDER=razorpay` and fill in the `rzp_test_` key ID and secret.
   2. Add a webhook to `https://api.yojoacademy.com/api/v1/payments/webhooks/razorpay` for the payment and order events, with its own secret in `RAZORPAY_WEBHOOK_SECRET`.
   3. Do one test purchase, then switch to `rzp_live_` keys.
9. **Smoke test.**
   - https://yojoacademy.com loads with a valid certificate.
   - www redirects to the apex.
   - Student OTP sign-in works.
   - Staff login with MFA works.
   - A lab starts and opens at `https://<lab>.labs.yojoacademy.com`.
   - `https://labs.yojoacademy.com/healthz` from your own laptop returns 403, because only KVM 2 may call it.
10. **Firewall.** On both servers, allow only 22, 80 and 443 (Hostinger firewall). Use SSH keys only.
