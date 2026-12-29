# PPC Monitor command reference

Run terminal commands from the checkout. Replace demo with your private client slug. Never put tokens in a command or chat. For the first installation follow [Google access](google.md) and [host setup](hosts.md).

## Terminal

| Command | Result |
| --- | --- |
| `node setup.js --help` | Show this reference offline without changing settings |
| `node --test "tests/*.test.js"` | Run offline tests |
| `node setup.js` | Start the interactive setup wizard |
| `node setup.js --install` | Install the pinned tools in a private directory using uv |
| `node setup.js --login` | Start Google consent using your Desktop OAuth client |
| `node setup.js --discover` | Choose a GA4 property, linked advertiser and Merchant store. Save only after confirmation |
| `node setup.js --hosts` | Regenerate local JSON and TOML snippets. Merge them into your host settings |
| `node setup.js --skills codex "/absolute/project"` | Link 15 skills into an existing Codex project |
| `node setup.js --skills claude "/absolute/project"` | Link 15 skills into an existing Claude Code project |
| `node doctor.js` | Check local setup and folder permissions |
| `node doctor.js --live demo` | Verify Google read access for a client |
| `node plugin/server/monitor.js demo` | Collect data once and save reports and today's snapshot |
| `node schedule.js demo --preview` | Preview an active client's task without installing it |
| `node schedule.js demo --schedule-only` | Register daily collection at 13:00 local time |
| `node schedule.js demo` | Register the task and run it now |

For Windows use an absolute project path such as `"C:/Work/Shop"`. Skip link installation if the same skills are already available. Setting a client's status to archived stops future collection while leaving the scheduled job registered.

## Docker Compose

Set PPC_CONFIG_DIR, PPC_CLIENT and TZ as described in [Docker setup](../README.md#docker). Use one scheduler per client.

| Command | Result |
| --- | --- |
| `docker compose build` | Build the image |
| `docker compose run --rm monitor plugin/server/monitor.js demo` | Run one report |
| `docker compose up -d` | Start the daily monitor for the configured active client |
| `docker compose logs monitor` | Check scheduling and collection locally. Logs may contain client data |
| `docker compose down` | Stop the container and retain the named data volume |

## Ask your assistant

These are chat requests, not terminal commands. Select the client before querying live data.

| Request | Relevant skill |
| --- | --- |
| Why did ROAS fall? Check measurement first and rank the evidence. | ppc-specialist |
| Audit campaigns and identify the three highest risks. | ppc-audit |
| Compare the last two complete weeks. Separate paid and all-channel revenue. | ppc-client-report |
| Draft a plan with one measurable test per bottleneck. | ppc-optimization |
| Find negative keywords and flag conflicts with converting queries. | ppc-negative-keywords |
| Review PMax listing groups, assets and search themes. | ppc-pmax |
| Identify eligible products with no recorded ad impressions. | ppc-shopping |
| Check query intent and keyword coverage in Search. | ppc-search |
| Propose a budget shift without increasing the total. Count shared budgets once. | ppc-budget |
| Compare effective bid targets with mature outcomes. | ppc-bidding |
| Draft five headlines from this brief only. Show character counts. | ppc-ad-copy |
| Group current disapprovals by issue and affected offers. | ppc-merchant |
| Compare GA4 purchase tracking and Ads conversion goals. | ppc-analytics |
| Compare available product price benchmarks and label missing coverage. | ppc-competitors |
| Draft a private change log from these verified changes. | ppc-client-memory |

## MCP tool names

Ask the host to call one available guide with `{}` for the index. Choose `ppc_ads_guide`, `ppc_analytics_guide` or `ppc_merchant_guide`. All three expose the same library. A guide only returns instructions and optional blank text. It does not run account queries.

Example arguments for a reporting workflow:

```json
{"topic":"client-report","template":"weekly-report"}
```

See [all topics and templates](skills.md). For a simple metric, use the matching connector directly. On denied access, report the gap without switching to a browser or another service.
