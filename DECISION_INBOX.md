# Decision Inbox: FleetHUD

Open decisions for the maintainer. Steps and drafts are in [`docs/LAUNCH_PACK.md`](docs/LAUNCH_PACK.md). Nothing is posted, submitted or released without a yes here.

## Open
- [ ] **Release a signed and notarized Mac app?** Today it has to be built in Xcode. This blocks Product Hunt, r/macapps and MacUpdate.
- [ ] **Keep the name?** An unrelated npm package called `fleethud` serves the same audience. Recommended: keep it, always write "FleetHUD for Mac and iPhone", and publish nothing on npm under a similar name.
- [ ] **Open a public TestFlight link** for the iPhone app?
- [ ] **Tag `v0.3.0`** and publish the first GitHub release? No tags exist.
- [ ] **Change the GitHub description?** It says "service dashboard" and leaves out iPhone, quotas and agents. A proposal is in `docs/DIRECTORIES_AND_BACKLINKS.md`.

## Done
- [x] The site lives at `https://fleethud.iglustar.io`.
- [x] The Homebrew formula, the Nix flake and the SSH installer are tested in CI.
