# PPC Monitor MCP

An independent macOS toolkit for Google Ads, GA4 and Merchant Center. Run local MCP servers from a compatible desktop client or schedule a daily report with launchd. The monitor runs without an LLM. Reports and confirmation prompts are in Ukrainian.

## What it does

* Compare two periods, flag changes of at least 30%, inspect a closed purchase funnel, check missing events and possible duplicate transactions, and batch GA4 reports.
* Inspect Shopping status by country, feed processing, missing attributes, price benchmarks and items without recorded ad impressions. Compare local snapshots over time.
* Match Shopping spend to Merchant offers and GA4 item revenue by exact ID. Language variants share spend. Session item revenue and attributed GA4 revenue use different scopes. Review unmatched IDs and reporting delays before acting.
* Export tables as CSV, request fresh data, or inspect cache statistics. Reports default to seven complete days in Kyiv and Shopping in Ukraine.
* The automated monitor only reads Google data. Interactive changes require an explicit local opt-in and a separate human confirmation for each plan. Writes are never automatically retried.

## Setup

Use macOS, Node.js 20+ and zsh. Run the offline tests first. No npm packages are needed.

```sh
node --test tests/*.test.js
```

Install the external Google MCP tools separately and make sure their executables are on PATH or in ~/.local/bin.

```sh
uv tool install analytics-mcp
uv tool install git+https://github.com/googleads/google-ads-mcp.git
```

Supply your own Google Cloud project with the relevant APIs enabled, Google Ads developer token and authorized-user Application Default Credentials. The connector expects Desktop OAuth ADC at ~/.config/gcloud/application_default_credentials.json or GOOGLE_APPLICATION_CREDENTIALS. For reporting use an identity with read-only account roles and the necessary adwords, analytics.readonly and content scopes. A default Cloud login alone may lack these scopes. Merchant API access and product benchmarks depend on your account permissions.

Keep credentials and client data outside this checkout. On a new installation:

```sh
mkdir -p -m 700 ~/.config/ppc-monitor-mcp
cp -n clients.example.json ~/.config/ppc-monitor-mcp/clients.json
chmod 600 ~/.config/ppc-monitor-mcp/clients.json
```

Edit the private copy. Replace placeholders with numeric strings without hyphens. Use a separate lowercase slug per client. Status **active** allows daily and manual runs, **one-time** allows manual runs only, and **archived** disables collection.

The launchers source ~/.config/ppc-monitor-mcp/env.zsh if present. Only use a trusted file you own with mode 600. Export GOOGLE_PROJECT_ID and GOOGLE_ADS_LOGIN_CUSTOMER_ID (manager ID), or set GOOGLE_ADS_ACCESS_MODE=direct instead of a manager ID. Provide GOOGLE_ADS_DEVELOPER_TOKEN via the environment or a macOS Keychain generic password for your username and service codex.google-ads.developer-token. Keep secrets out of the MCP configuration.

## Run

```sh
node plugin/server/monitor.js demo
# After changing demo to active, register a daily 13:00 local run
node schedule.js demo --schedule-only
launchctl print "gui/$(id -u)/local.ppc-monitor.demo"
```

Omitting --schedule-only also starts a run immediately. Change the status to archived to skip future collection. Re-register after moving this directory or changing Node installations.

Markdown reports are written to ~/PPC-Reports/<slug>/monitoring/ as latest.md and YYYY-MM-DD.md. Set PPC_REPORTS_DIR to an absolute path before running or registering to change the root. A synced folder shares reports according to that folder's permissions. Raw JSON, CSV and snapshots stay in ~/Library/Application Support/PPCMonitorMCP. No automatic deletion or external notifications. First runs establish a baseline. Check the errors array for partial failures.

## Interactive MCP

Copy the entries in mcp.example.json into your host's settings and replace the absolute paths. Ensure Node is on the host PATH. Try ga4_compare_periods with property_id or gmc_health_check with account_id. For ga4_ads_reconciliation supply all three IDs. Check truncated and previewLimited before interpreting totals.

The gateway uses Google Discovery for generic API calls. To allow interactive writes, explicitly export PPC_ALLOW_WRITES=1 in your trusted launcher environment. Review the exact account, operation and payload before approving. A failed batch can partially commit. Read back affected resources before trying again.

This community project is unaffiliated with Google. No Google account or credentials are bundled.
