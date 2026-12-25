# FleetHUD launch pack

Everything here is a draft. Nothing in this file has been posted, submitted, bought or registered. Last checked: 24 December 2026.

- Site: https://fleethud.iglustar.io
- Playground: https://fleethud.iglustar.io/#playground
- Source, MIT: https://github.com/eeschimosu/fleethud
- 30-day calendar and video scripts: [`SOCIAL_30D.json`](SOCIAL_30D.json)
- Directories and awesome lists: [`DIRECTORIES_AND_BACKLINKS.md`](DIRECTORIES_AND_BACKLINKS.md)
- App Store texts: [`APP_STORE_LAUNCH_PACK.md`](APP_STORE_LAUNCH_PACK.md)

## 1. What we say

**One line.** Every machine, quota reset and agent lane, live in your Mac menu bar and on your iPhone.

**Who it is for.** People who run coding agents on more than one machine: a laptop, a Linux box, perhaps a GPU server. They find out too late that a machine ran out of memory, or that one Claude account is empty while another sits idle.

**Why it is different**

| Claim | Proof anyone can check |
|---|---|
| It is a native Mac and iPhone app, not a browser tab | [`apple/`](../apple): one Swift 6 package for menu bar, iPhone, widgets and Live Activity |
| The collector can look but not touch | It answers four `GET` paths and returns 405 to every other method: [`collector.go`](../agent/internal/collector/collector.go) |
| It does not pretend | A machine that stops answering has its readings cleared and its units marked unverified |
| Quota numbers are real, with no login | Claude's come from the JSON Claude Code gives its status line, Codex's from its session files |
| You can try it without an account | The playground runs in the browser and writes your setup commands |

**What we do not claim**

- No user numbers, testimonials or performance figures. We have none that are measured.
- No automatic Gemini quota. Google publishes no local figure, so it needs a small JSON file.
- The playground is a simulation, and the page says so.
- The iPhone app is in TestFlight, but the public link is not open. Say that until it changes.

## 2. Open source and Pro

| | Free | FleetHUD Pro |
|---|---|---|
| Price | €0, MIT | €29 once, or €49 a year for Pro in all seven Iglustar tools |
| For | Anyone who builds from source or self-hosts | People who want finished apps |
| Includes | All source code, the collector for any number of machines, the web console | Signed Mac and iPhone apps that update themselves, alerts on the phone, 90 days of history, help by email |
| Status | Available now | Not on sale. No payment is taken anywhere yet |

Say plainly that the source stays MIT, and that nothing that is free today moves behind Pro. Alerts on the phone and 90 days of history still have to be built. Self-hosters notice when this is vague.

## 3. Before anyone launches

Order matters: the first three items decide whether a launch is worth doing.

| | Item | State on 24 December 2026 | Who |
|---|---|---|---|
| 1 | **A Mac app people can download.** Signed and notarized, on GitHub Releases or TestFlight | Missing. Today the Mac app must be built in Xcode. This blocks Product Hunt, r/macapps and MacUpdate | the maintainer's go, needs the Apple developer account |
| 2 | **Name check.** See section 4 | An unrelated npm package has the same name in the same field | The maintainer decides |
| 3 | **Public TestFlight link** for the iPhone app | Not open | the maintainer's go |
| 4 | First GitHub release, tag `v0.3.0` | No tags or releases exist | the maintainer's go |
| 5 | Homebrew formula for the collector | In this repository, installed by CI on Linux and macOS. It is not in homebrew-core and has not been submitted | Done |
| 6 | Nix flake with NixOS and nix-darwin modules | Built by CI | Done |
| 7 | SSH installer | CI installs it on a clean machine and reads it through a tunnel | Done |
| 8 | GitHub description | It says "service dashboard" and leaves out iPhone, quotas and agents. Proposal in the directories file | the maintainer's go |
| 9 | Use it for a week on real machines and write down what broke | Open. This is also the best source of honest answers in the threads | The maintainer |

### Release steps, once approved

```bash
git tag -s v0.3.0 -m "FleetHUD 0.3.0" && git push origin v0.3.0
gh release create v0.3.0 --draft --title "FleetHUD 0.3.0" --notes-file notes.md
# Attach the notarized app, look at the draft on GitHub, then publish it there.
# Move the formula from `revision:` to the tag: url "...", tag: "v0.3.0", revision: "<sha>"
```

A cask for the Mac app is only possible after item 1. The homebrew-core and homebrew-cask repositories judge how well known a project is, so our own tap comes first.

## 4. Name, domains and handles

Looked up through public registries on 24 December 2026. "Free" means no record was found. Check again on the day.

| Where | State |
|---|---|
| npm `fleethud` | **Taken** by an unrelated project that describes itself as a flight recorder and real-time HUD for AI coding agents. Same name, same audience |
| `fleethud.com` | **Taken** since 11 April 2026, parked |
| `fleethud.app`, `.dev`, `.io`, `.sh` | No registration found |
| GitHub user or organisation `fleethud` | Free |
| Docker Hub `fleethud` | Free |
| Homebrew formula and cask names | Free |
| X, YouTube, LinkedIn, Product Hunt | Not checked. They need a signed-in browser |

The collision matters more than the domain. Someone who types `npx fleethud` gets the other project. Two ways forward:

1. **Keep the name** (recommended while there are few users to confuse). Always write "FleetHUD for Mac and iPhone", never publish to npm under a similar name, and answer the question openly when it comes up.
2. **Rename before the launch.** Cheap today, expensive after Show HN. It touches the bundle ids, the domain and the formula.

This is not legal advice, and no trademark search was done.

## 5. Launch order

Do not launch everywhere on one day. Each step should fix what the previous one found.

1. **Quiet week.** Release, TestFlight link, and five people who run several machines. Fix what they trip over.
2. **r/homelab, then r/selfhosted.** The collector and hub are the interesting part there. No Mac app needed.
3. **Show HN.** A Tuesday to Thursday when the maintainer is free for the whole day.
4. **r/macapps** once the signed app exists.
5. **Product Hunt** last, with the video from the calendar.

## 6. Show HN

Two rules shape this section:

- [Show HN](https://news.ycombinator.com/showhn.html) wants something people can run, without sign-up. It rejects landing pages and quickly generated one-offs, and asks you not to get friends to upvote or comment.
- The [guidelines](https://news.ycombinator.com/newsguidelines.html) say not to post generated or AI-edited text. **So there is no comment to paste here.** These are facts for the maintainer to use in their own words.

**Link:** the GitHub repository, not the site.

**Facts for the title:** it must start with "Show HN:" and fit in 80 characters. Name the thing and what it does: a Mac menu bar monitor for several machines and AI quotas, with a read-only Go collector.

**Questions the first comment should answer**

1. What happened that made you build it? One real night, with the real machine.
2. What do you run it on today?
3. How does it work, in three sentences? Collector on each machine, one hub, native apps.
4. What was hard or surprising? Candidates from the code:
   - Quotas need no API: Claude Code passes its limits to the status line command, and Codex writes them to its session files.
   - A local HTTP server without a token can be read by any web page through DNS rebinding, so the collector checks the `Host` header.
   - A quota reading has to vanish once its window resets. Otherwise yesterday's 95% looks like today's.
5. What is missing? The signed app, Gemini, Windows.
6. How much of it was written with AI agents? Say it first. It will be asked.

**Questions to expect**

| Question | Facts |
|---|---|
| Why not Grafana, Netdata or Glances? | They are better for history, many metrics and teams. This shows a handful of numbers without opening anything, plus quotas and lanes, which they do not know about |
| Is it safe to run? | GET only, loopback by default, no root, standard library only. A non-loopback address needs a token unless you override it |
| Does it send data home? | No. Push to a console is off by default, and the console can be self-hosted |
| Does it read my prompts? | No. The Codex reader opens session files and keeps only the limit entries. The Claude part keeps percentages and reset times, and for each session its name, model, repository, branch and pull request number |
| Why $29 if it is MIT? | See section 2 |
| Linux desktop? Windows? | The collector runs on Linux. There is no desktop app outside Apple platforms, and nothing for Windows |

## 7. Reddit

Read the sidebar on the day, because rules change. AI help is disclosed in every post. The maintainer posts from their own account and stays for the replies.

### r/homelab

The moderators recently announced rules for software posts, seen in a [mirror](https://r.datuan.dev/r/homelab/hot) and not on Reddit itself: use the "Project: Software" flair, disclose AI use in the flair and the text, answer the prompt that comes with the flair, and meet a minimum karma.

> **Title:** A read-only collector that lets one machine watch the others, with GPU load and AI quotas
>
> I run coding agents on a few machines and kept finding out late that one had run out of memory. I wanted something smaller than Grafana, so this is one Go binary with no dependencies. It answers four GET paths and refuses everything else.
>
> Put it on each machine. Give one of them a small JSON file with the addresses of the others and it merges them: CPU, RAM, swap, disk, NVIDIA, AMD or Apple GPU, failed systemd units, and how old the last backup is. If a machine stops answering, its numbers are cleared instead of left on screen.
>
> It installs through Homebrew, a Nix flake or a script that copies it over SSH. There is a native Mac and iPhone app on top, but `curl` works just as well.
>
> There is a playground that simulates a fleet in the browser and writes the setup commands: https://fleethud.iglustar.io/#playground
>
> Source, MIT: https://github.com/eeschimosu/fleethud
>
> AI disclosure: much of the code was written with coding agents and reviewed by me. There are tests, and CI runs each install method on a clean machine.
>
> What would you want on a screen this small?

### r/selfhosted

Secondary sources describe a [Friday-only rule for AI-assisted projects](https://selfh.st/weekly/2026-07-10/). It was not confirmed on Reddit. Plan for a Friday and check.

> **Title:** FleetHUD: self-hosted, read-only monitoring for a few machines, with a native Mac and iPhone app
>
> This is for people with three machines, not three hundred. Each one runs a small Go collector bound to loopback. One acts as hub and reads the others over an SSH tunnel or Tailscale. Nothing leaves your network, and there is no account.
>
> If you want it away from home, there is an optional console that you deploy to your own Cloudflare account. That part does depend on Cloudflare Workers and D1, so skip it if that rules it out for you.
>
> It does not store history or send alerts to other services. If you need those, Netdata or Uptime Kuma is the better choice.
>
> Try it without installing: https://fleethud.iglustar.io/#playground
> Source, MIT: https://github.com/eeschimosu/fleethud
>
> AI disclosure: written with coding agents, reviewed and run by me.

### r/macapps

Hold until there is a signed app to download. Current rules were not found, so ask the moderators if the sidebar is unclear.

> **Title:** FleetHUD: open-source menu bar app that watches your other machines and your Claude and Codex limits
>
> I made this, it is free and MIT. The menu bar shows how many of your machines are online. Click it for CPU, RAM, disk and GPU per machine, how much is left of each AI quota and when it resets, and which agent is working on which pull request.
>
> It is SwiftUI with `MenuBarExtra`, no Electron. It opens in light mode, with dark and automatic in settings. For this Mac it reads the system directly and installs nothing. For other machines it needs a small collector on each.
>
> Needs macOS 15. Download: [link to the release]. Source: https://github.com/eeschimosu/fleethud
>
> A paid App Store edition may come later. What is in the repository stays MIT.
>
> AI disclosure: written with coding agents, reviewed by me.

## 8. Product Hunt

- **Name:** FleetHUD
- **Tagline** (55 of 60 characters): Watch your machines and AI quotas from the Mac menu bar
- **Topics:** Mac, Developer Tools, Open Source
- **Link:** https://fleethud.iglustar.io
- **Pricing:** Free

**Description**

> FleetHUD shows every machine you run agents on in one place: CPU, memory, GPU, failed services, backup age, and how much of each Claude and Codex quota is left. Native on Mac and iPhone, open source, and read-only by design.

**First comment**

> I run coding agents on several machines. The expensive failures were quiet ones: a machine out of memory at two in the morning, or an account at its limit while another was full.
>
> FleetHUD puts that in the menu bar. A small collector runs on each machine and can only be read. One machine gathers the rest, and the Mac and iPhone apps show it.
>
> You can build a pretend fleet on the site, break it, and copy the setup for your real one. No account needed.
>
> It is MIT. I would like to know which number you would want to see first.

**Gallery, in order**

Five slides, 1270x760 WebP, in [`launch-gallery/`](launch-gallery). Show HN has no gallery, so there they are only for the README or a reply that asks for a picture.

| | Slide | File |
|---|---|---|
| 1 | Know before your agents stall | [`01-know-before-your-agents-stall.webp`](launch-gallery/01-know-before-your-agents-stall.webp) |
| 2 | A machine goes quiet. You see it | [`02-a-machine-goes-quiet.webp`](launch-gallery/02-a-machine-goes-quiet.webp) |
| 3 | One account is nearly empty. Another is not (dark mode) | [`03-see-the-reset-coming.webp`](launch-gallery/03-see-the-reset-coming.webp) |
| 4 | It can look, never touch | [`04-it-can-look-never-touch.webp`](launch-gallery/04-it-can-look-never-touch.webp) |
| 5 | Break a pretend fleet first | [`05-break-a-pretend-fleet.webp`](launch-gallery/05-break-a-pretend-fleet.webp) |

**Video:** [`demo.mp4`](../web/public/samples/demo.mp4), 15 seconds, 1920x1080, H.264 with AAC sound, under 5 MB. Its poster is [`demo.webp`](../web/public/samples/demo.webp). It works muted, because every point is also on screen. It is on the site at `/#demo`.

`web/scripts/render-launch-media.mjs` rebuilds all of it from the running site. Pictures of the demo fleet need the word "demo" or "simulation" in the picture or its caption. The interface in the slides and the video is a capture of the demo on the site. The laptop in slide 1 and the video, and the shelf in slide 4, are generated images. Say so if asked, and never call them photographs of the Mac app. The link preview is [`og-image.webp`](../assets/brand/og-image.webp), 1200x630, with a PNG copy.

## 9. Launch day

- [ ] The site, `/install.sh` and the repository load in a private window
- [ ] `brew install`, `nix run` and the SSH installer pass in the latest "Install paths" run
- [ ] A fresh machine goes from nothing to a reading in the app, timed, by someone who has not done it before
- [ ] Issues are on, and private vulnerability reporting works
- [ ] The maintainer is free for six hours. Nobody was asked to upvote
- [ ] Every number in the post can be shown on request

**Afterwards,** write down for each channel: visits, clones, issues opened, and what people misunderstood. Stars are the least useful of these.

## 10. Needs the maintainer's go

Publishing a release, opening TestFlight, any post or submission, any domain or handle, any change to the GitHub description, any listing in Homebrew's own repositories, and anything that costs money.
