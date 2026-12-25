# Decision Inbox: FleetHUD

Open decisions for the maintainer. Steps and drafts are in [`docs/LAUNCH_PACK.md`](docs/LAUNCH_PACK.md). Nothing is posted, submitted or released without a yes here.

## Open
- [ ] **Open the Pro sale?** The site shows Free and Pro with prices, and says Pro is not on sale. Before opening: build what the Pro rows promise, publish signed builds, confirm the VAT treatment and that `support@iglustar.io` receives mail. Then create an Ed25519 key pair and set `STRIPE_SECRET_KEY`, `PRO_SIGNING_KEY` (private key, PKCS#8, base64) and `PRO_SALES=open` on the Worker (`web`). `PRO_SALES=test` with a Stripe test key tries it without real money. On the day it opens, send the one email we promised to the addresses in table `pro_waitlist` of the D1 database `fleethud-db`, then delete them.
- [ ] **Sell Pro in the app too?** The app shows nothing about Pro until this is done. On iPhone and iPad: create the non-consumable `com.fleethud.app.pro` in App Store Connect. On the Mac: put the public half of the signing key in `SuitePro.publicKey` (`apple/FleetHUDKit/Sources/FleetHUDKit/Store/SuitePro.swift`). App Store rules do not let a key bought on the website unlock the iPhone app, so buyers of the All-Access pass need an answer: a second purchase, or an account they sign in to.
- [ ] **Release a signed and notarized Mac app?** Today it has to be built in Xcode. This blocks Product Hunt, r/macapps and MacUpdate.
- [ ] **Keep the name?** An unrelated npm package called `fleethud` serves the same audience. Recommended: keep it, always write "FleetHUD for Mac and iPhone", and publish nothing on npm under a similar name.
- [ ] **Open a public TestFlight link** for the iPhone app?
- [ ] **Tag `v0.3.0`** and publish the first GitHub release? No tags exist.
- [ ] **Change the GitHub description?** It says "service dashboard" and leaves out iPhone, quotas and agents. A proposal is in `docs/DIRECTORIES_AND_BACKLINKS.md`.

## Done
- [x] The site lives at `https://fleethud.iglustar.io`.
- [x] The Homebrew formula, the Nix flake and the SSH installer are tested in CI.
