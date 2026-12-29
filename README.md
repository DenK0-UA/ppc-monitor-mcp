# PPC Monitor MCP

An independent cross-platform toolkit for Google Ads, GA4 and Merchant Center. Run local MCP servers from a compatible desktop client or schedule a daily report on macOS, Windows, Linux or Docker. The monitor runs without an LLM. Reports and confirmation prompts are in Ukrainian.

## What it does

* Compare two periods, flag changes of at least 30%, inspect a closed purchase funnel, check missing events and possible duplicate transactions, and batch GA4 reports.
* Inspect Shopping status by country, feed processing, missing attributes, price benchmarks and items without recorded ad impressions. Compare local snapshots over time.
* Match Shopping spend to Merchant offers and GA4 item revenue by exact ID. Language variants share spend. Session item revenue and attributed GA4 revenue use different scopes. Review unmatched IDs and reporting delays before acting.
* Export tables as CSV, request fresh data, or inspect cache statistics. Reports default to seven complete days in Kyiv and Shopping in Ukraine.
* The automated monitor only reads Google data. Interactive changes require an explicit local opt-in and a separate human confirmation for each plan. Writes are never automatically retried.

## Setup

Use Node.js 22.14+ and Python 3.11+ with uv, or skip to Docker. The native entry point uses Node directly. The older zsh wrappers remain available on macOS.

Run offline tests from the repository root with `node --test "tests/*.test.js"`. The connectors use two external Python programs. Install them in separate environments:

```sh
uv tool install analytics-mcp==0.7.0
uv tool install git+https://github.com/googleads/google-ads-mcp.git@ebca788d2bd842b4958570b9b95ff665cd10006a
```

Supply your own Google Cloud project with the relevant APIs enabled, Google Ads developer token and authorized-user Application Default Credentials. The connector expects Desktop OAuth ADC at ~/.config/gcloud/application_default_credentials.json on macOS/Linux, %APPDATA%/gcloud/application_default_credentials.json on Windows, or GOOGLE_APPLICATION_CREDENTIALS. For reporting use an identity with read-only account roles and the necessary adwords, analytics.readonly and content scopes. A default Cloud login alone may lack these scopes. Merchant API access and product benchmarks depend on your account permissions.

Keep credentials and client data outside this checkout. On a new installation:

```sh
mkdir -p -m 700 ~/.config/ppc-monitor-mcp
cp -n clients.example.json ~/.config/ppc-monitor-mcp/clients.json
cp -n settings.example.json ~/.config/ppc-monitor-mcp/settings.json
chmod 600 ~/.config/ppc-monitor-mcp/*.json
```

On Windows use PowerShell:

```powershell
$cfg = Join-Path $HOME ".config/ppc-monitor-mcp"
New-Item -ItemType Directory -Force -Path $cfg | Out-Null
foreach ($file in "settings","clients") {
  $target = Join-Path $cfg "$file.json"
  if (!(Test-Path $target)) { Copy-Item "$file.example.json" $target }
}
```

Edit the private copy. Replace placeholders with numeric strings without hyphens. Use a separate lowercase slug per client. Status **active** allows daily and manual runs, **one-time** allows manual runs only, and **archived** disables collection.

Set GOOGLE_PROJECT_ID in settings.json. For a manager, replace direct mode with mcc and set GOOGLE_ADS_LOGIN_CUSTOMER_ID to a ten-digit string. Supply the Ads developer token using GOOGLE_ADS_DEVELOPER_TOKEN or a single-line file named ads-token in the private config directory. Restrict read access to your account. The macOS launcher also checks Keychain service codex.google-ads.developer-token. Only legacy shell launchers source env.zsh.

Optional settings.json keys are PPC_REPORTS_DIR, PPC_DATA_DIR, GOOGLE_APPLICATION_CREDENTIALS, PPC_ADS_BIN and PPC_ANALYTICS_BIN. Use absolute paths, with forward slashes or escaped backslashes on Windows. Environment variables take precedence. The scheduler needs persistent settings, since a terminal session's variables may be absent. Use the default config location on Windows or set PPC_CONFIG_DIR as a persistent user variable.

## Daily monitoring

```sh
node plugin/server/monitor.js demo
# After setting the client status to active
node schedule.js demo --preview
node schedule.js demo --schedule-only
```

Without --schedule-only the task also starts immediately. All schedulers target 13:00 local time. Use a single scheduler per client. Set status to archived to stop collection. Re-register after moving the checkout or Node executable.

| Platform | Scheduler | Check |
| --- | --- | --- |
| macOS | launchd user agent | `launchctl print gui/$(id -u)/local.ppc-monitor.demo` |
| Windows | Task Scheduler, signed-in user | `Get-ScheduledTask -TaskName local.ppc-monitor.demo` |
| Linux | systemd user timer | `systemctl --user status local.ppc-monitor.demo.timer` |
| Docker | long-running Node process | `docker compose logs monitor` |

The monitor writes Markdown to ~/PPC-Reports/<slug>/monitoring/ as latest.md and YYYY-MM-DD.md. Raw JSON, CSV and snapshots use PPC_DATA_DIR or the user data folder (Library/Application Support/PPCMonitorMCP on macOS, LOCALAPPDATA/PPCMonitorMCP on Windows, XDG_DATA_HOME/ppc-monitor-mcp or ~/.local/share/ppc-monitor-mcp on Linux). A shared output folder inherits its sharing permissions. Check errors in latest.json. First runs establish a baseline. No automatic notifications or cleanup.

## Docker

Use Docker Compose with Linux containers. Set PPC_CONFIG_DIR to the absolute path of a private directory outside the checkout containing clients.json, settings.json, ads-token and an authorized-user ADC copy named adc.json. The container runs as UID 1000 and needs read access. Avoid mounting a whole home directory. Omit host-only paths from settings.json. Set PPC_CLIENT to the client slug (default demo) and TZ to a timezone (default Europe/Kyiv).

```sh
docker compose build
docker compose run --rm monitor --test "tests/*.test.js"
docker compose run --rm monitor plugin/server/monitor.js demo
# For an active client, schedule the next 13:00
docker compose up -d
docker compose cp monitor:/data/reports ./reports
docker compose down
```

The named volume retains /data/state and /data/reports. While stopped the container misses scheduled runs. For interactive stdio use `docker compose run --rm -T monitor plugin/server/platform.js merchant` from this checkout. Replace merchant with analytics or ads as needed. Keep the default read-only mode in unattended containers.

## Interactive MCP

Copy the entries in mcp.example.json into your host's settings and replace the absolute paths. Ensure Node is on the host PATH. Try ga4_compare_periods with property_id or gmc_health_check with account_id. For ga4_ads_reconciliation supply all three IDs. Check truncated and previewLimited before interpreting totals.

The gateway uses Google Discovery for generic API calls. To allow interactive writes, explicitly export PPC_ALLOW_WRITES=1 in your trusted launcher environment. Review the exact account, operation and payload before approving. Windows, Linux and Docker require an MCP host with form elicitation. Without it approval fails closed. macOS also supports a native dialog. A failed batch can partially commit. Read back affected resources before trying again.

This community project is unaffiliated with Google. No Google account or credentials are bundled.
