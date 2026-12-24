# Directories and backlinks

Drafts and facts only. Nothing here has been submitted. Launch posts for Hacker News, Product Hunt and Reddit are in [`LAUNCH_PACK.md`](LAUNCH_PACK.md). Last checked: 24 December 2026.

## Order and status

| Where | Can we submit now? | What is missing |
|---|---|---|
| [GitHub topics](#github-topics) | Yes, with the maintainer's go | Nothing |
| [AlternativeTo](#alternativeto) | Yes | Its rules were not checked |
| [awesome-mac](#awesome-mac) | Better after the release | An app people can download |
| [open-source-mac-os-apps](#open-source-mac-os-apps) | Better after the release | Same |
| [DevHunt](#devhunt) | After the release | Its rules page and current queue |
| [SaaSHub](#saashub) | Yes | Its rules were not checked |
| [MacUpdate](#macupdate) | No | A signed Mac app |
| [awesome-selfhosted](#awesome-selfhosted) | No, from about 22 April 2027 | Four months since the first release, and the maintainer has to write it |

## Shared facts

| Field | Value |
|---|---|
| Name | FleetHUD |
| Site | https://fleethud.iglustar.io |
| Source | https://github.com/eeschimosu/fleethud |
| Licence | MIT |
| Price | Free |
| Platforms | macOS 15 and iOS 18 for the apps, macOS and Linux for the collector |
| Built with | Swift 6 and SwiftUI, Go without dependencies, Astro and React on Cloudflare Workers |
| Privacy | https://fleethud.iglustar.io/privacy |
| Pictures | [`hero-light.webp`](../web/public/studio/hero-light.webp), [`hero-dark.webp`](../web/public/studio/hero-dark.webp), [`og-image.webp`](../assets/brand/og-image.webp). Generated desk, real interface, demo data |
| Under 80 characters | Mac menu bar monitor for your machines and AI coding quotas |
| Under 160 characters | See CPU, memory, GPU, failed services and AI quotas for all your machines in the Mac menu bar and on iPhone. Open source, with a read-only collector. |

## GitHub topics

Current: `cloudflare-workers`, `fleet-management`, `homelab`, `macos`, `monitoring`, `self-hosted`, `swiftui`.

Add: `menubar-app`, `ios`, `widgetkit`, `golang`, `claude-code`, `codex`, `gpu-monitoring`, `tailscale`, `mcp-server`.

The current description talks about a "service dashboard" and leaves out what is new. Proposal:

> Your machines, AI quotas and agent lanes in the Mac menu bar and on iPhone. Native Swift apps with a read-only Go collector.

```bash
# Not run. Changes the public page of the repository.
gh repo edit eeschimosu/fleethud \
  --description "Your machines, AI quotas and agent lanes in the Mac menu bar and on iPhone. Native Swift apps with a read-only Go collector." \
  --add-topic menubar-app,ios,widgetkit,golang,claude-code,codex,gpu-monitoring,tailscale,mcp-server
```

## awesome-mac

Repository: [`jaywcjlove/awesome-mac`](https://github.com/jaywcjlove/awesome-mac). An earlier version of this file called it `awesome-macos`, which was wrong, and used badge names that the list does not have.

Section: **Menu Bar Tools**, in alphabetical order. The list already has close neighbours such as Agent Monitor and Tokenfield, so the entry says what they do not do: several machines.

```markdown
* [FleetHUD](https://fleethud.iglustar.io) - Menu bar and iPhone monitor for several Macs and Linux machines, with CPU, memory, GPU, failed services, and Claude Code and Codex limits. [![][OSS]](https://github.com/eeschimosu/fleethud) ![][FREE] ![][NAT]
```

**Pull request title:** Add FleetHUD to Menu Bar Tools

**Pull request text:**

> FleetHUD is an MIT-licensed SwiftUI menu bar app that shows several machines at once, with a small read-only collector for the remote ones. I am the author.

## open-source-mac-os-apps

Repository: [`serhii-londar/open-source-mac-os-apps`](https://github.com/serhii-londar/open-source-mac-os-apps). The README is generated from a JSON file, so read its contributing guide first and change the JSON, not the README. Fits under **Menubar** or **System**. Use the facts above and one light-mode screenshot.

## awesome-selfhosted

**Do not prepare this one with an AI agent.** The project's contributing guide and pull request template do not accept entries, pull request texts or issues written by AI, and ask the submitter to confirm that a person did the work. The earlier version of this file contained a drafted entry and pull request text. Both were removed.

What the maintainer needs in order to write it:

- Entries go to [`awesome-selfhosted-data`](https://github.com/awesome-selfhosted/awesome-selfhosted-data), one YAML file per project. The main list is generated from it.
- The software must have been released for the first time more than four months ago. The repository became public on 22 December 2026, so the earliest date is about 22 April 2027.
- Facts to check on the day: licence MIT, collector in Go, site and source links from the table above, and a demo at `/#playground` that needs no login.
- A likely objection: the hosted console needs Cloudflare. The collector, hub and apps do not. Be ready to say so.

## MacUpdate

Not possible yet, because a listing needs an app to download. MacUpdate's listing guidelines said the listed version must match the version inside the app. That page returned 404 on 24 December 2026, so read the current rules on the [submission page](https://www.macupdate.com/help/submit-app) first.

- **Category:** Developer Tools, or System Utilities
- **Requires:** macOS 15
- **Short text:** Mac menu bar monitor for your machines and AI coding quotas

> FleetHUD shows the machines you work on in the menu bar: how many are online, how busy they are, and whether a service or backup has failed. It also shows how much of each Claude and Codex quota is left and when it resets.
>
> It reads this Mac directly. For other Macs and Linux machines it uses a small open-source collector that can only be read, never controlled. It opens in light mode, with dark and automatic in the settings.

## AlternativeTo

- **Alternative to:** iStat Menus, Stats, Glances, Netdata
- **Not listed as an alternative to** Grafana or Uptime Kuma. They keep history and send alerts, and people who need that would be disappointed.
- **Tags:** menu-bar, system-monitor, server-monitoring, self-hosted, ai-coding

> FleetHUD is an open-source monitor for people who work on several machines. The Mac menu bar and iPhone show CPU, memory, disk, GPU, failed services and backup age for each one, together with Claude and Codex quotas and running coding agents. Remote machines run a small collector that only answers read requests. It keeps no long-term history.

## DevHunt

[devhunt.org](https://devhunt.org) is for developer tools. Third-party reviews disagree about cost and waiting time: [one](https://saascity.io/directories/devhunt) reports a long queue for free launches and a paid way around it, [another](https://www.gappsy.com/directories/devhunt/) says free with sign-in by GitHub, Google or email. Read the rules page on the site first. No paid slot without the maintainer's go.

- **Name:** FleetHUD
- **One line:** Mac menu bar monitor for your machines and AI coding quotas
- **Tags:** monitoring, macOS, open source, AI
- **Link:** https://fleethud.iglustar.io

> Build a pretend fleet on the site, break it, then copy the Homebrew, Nix or SSH setup for your real machines. The collector is a single Go binary that answers four GET paths. The Mac and iPhone apps are native Swift.

## SaaSHub

- **Categories:** Monitoring Tools, Developer Tools, Open Source
- **Alternatives:** Glances, Netdata, iStat Menus
- **One line:** Mac menu bar monitor for your machines and AI coding quotas

## Backlinks we already control

| From | To |
|---|---|
| GitHub repository homepage field | https://fleethud.iglustar.io |
| README | Site and playground |
| Homebrew formula and Nix package `homepage` | Site |
| `llms.txt`, OpenAPI and MCP manifest on the site | Repository, docs and tools |

No paid links, link exchanges or automated submissions. One listing per directory, from one account.
