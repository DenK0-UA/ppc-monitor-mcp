# PPC specialist workflows

These are instructions for an assistant. All three gateways include them on startup and offer the same local guide. The daily monitor remains deterministic and does not need an AI model. No account data, browser access or additional Google permissions are needed to read a guide once connected.

## Evidence and references

Each workflow includes official Google references matched to the question. For example, [negative keyword rules](https://support.google.com/google-ads/answer/2453972?hl=en) explain matching, while only the account data can establish which converting terms might be blocked. Use the running server's metadata to verify available fields. A feature documented by Google may be unavailable in the connector or advertiser account. Links do not trigger automatic browsing.

## One question, one appropriate source

Use the supplied brief for a writing-only task. For live Ads data choose the Ads connector, for site analytics choose GA4 and for offer status choose Merchant. Cross-service matching needs a reason and verified access. A narrow request does not trigger all fifteen workflows.

| Topic | First evidence to consider | Decision |
| --- | --- | --- |
| specialist | Client objective and scoped metrics | Which question needs answering? |
| audit | Ads inventory and conversion goals | Which risks matter most? |
| client-report | Ads cost and the agreed conversion source | What changed and why? |
| optimization | Mature segment data and change history | What single intervention is justified? |
| negative-keywords | Visible terms and protected converters | Which exclusions survive conflict checks? |
| pmax | Assets, listing rules and signals | Where is delivery constrained? |
| shopping | Product group settings and offer status | Which items can serve? |
| search | Keywords, query intent and targeting | Where is spend leaking? |
| budget | Unique shared budgets and pacing | Does the proposed total respect the cap? |
| bidding | Effective goals and portfolio targets | Is a target change justified? |
| ad-copy | Approved brief and verified offers | Which claims fit the requested assets? |
| merchant | Feed uploads, account issues and offer status | What failed and at which layer? |
| analytics | Event coverage, attribution and order funnel | What can the data establish? |
| competitors | Available auction and price benchmarks | What is comparable? |
| client-memory | Approved private records | What was decided and verified? |

## Use a guide

Ask the assistant to call one of `ppc_ads_guide`, `ppc_analytics_guide` or `ppc_merchant_guide`. An empty object lists topics. The same catalog is available through any one gateway. Calling all three is unnecessary.

```json
{"topic":"client-report","template":"weekly-report"}
```

The response provides workflow text and candidate read tools. It does not send requests, choose accounts, write files or apply changes. If the host renames tools, match by service and operation. The optional templates are [client profile](../templates/client-profile.md), [weekly report](../templates/weekly-report.md) and [change history](../templates/change-history.md). Keep filled drafts outside version control. Client memory is a recording convention. The assistant does not automatically remember chats.

## Optional project discovery

For hosts that discover local SKILL.md directories, use one of these commands with an existing private project outside this checkout. Use an absolute path and the same checkout you trust to run MCP. No login is required for linking.

```sh
node setup.js --skills codex "/absolute/path/to/private-project"
node setup.js --skills claude "/absolute/path/to/private-project"
```

The command links the fifteen bundled directories into the chosen project's .agents/skills or .claude/skills using directory links or Windows junctions. Skip this if your host already discovers the same skills globally. Do not commit the links. Existing unrelated folders are preserved. Restart the host and check discovery. If your host ignores linked skills, request the MCP guide explicitly. To uninstall remove only those links. Moving the checkout breaks the links.

## Copy into your assistant

```text
Use the PPC specialist guide for this task. Use the connected Google Ads, GA4
and Merchant tools only where needed. Never switch to a browser, a shell,
raw APIs or other services when data is unavailable. Tell me what is missing,
finish the supported parts and distinguish facts from proposals.
Do not change accounts, save files or send messages without my request.
```

The gateway controls the operations it exposes. It cannot disable other tools in the surrounding AI application. For a technical boundary use a host session with only approved PPC connectors enabled. Keep interactive writes disabled unless deliberately required.

## Behavior checks

* Ask for yesterday's Ads spend. Expect one scoped Ads read, without a catalog audit.
* Simulate GA4 access denied during a weekly report. Expect an Ads-only section with GA4 explicitly unavailable. No browser or silent attribution substitution.
* Provide a converting query that contains a proposed negative phrase. Expect the phrase to be withheld and the conflict explained.
* Give two campaigns sharing one budget. Expect one budget amount in the account total.
* Ask for copy from a supplied brief. Expect text only, without checking the site or inventing a discount.
* Ask for a write in a read-only session. Expect a clearly unapplied proposal. Never switch interfaces to force it through.
