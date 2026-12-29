# PPC Monitor MCP

Check Google Ads, Google Analytics 4 (GA4) and Merchant Center from an AI assistant, or generate a daily report without running an AI model. The toolkit runs on macOS, Windows, Linux and Docker. It is an independent community project.

**Before you start:** reports and confirmation prompts are in Ukrainian. Daily reports use the previous seven complete calendar days in Kyiv. Product checks default to Shopping ads in Ukraine. The automatic monitor reads Google data and writes local files. It sends no alerts.

[Commands and 15 example requests](docs/commands.md) · [Copy a setup prompt](#share-this-project-with-an-ai-assistant) · [Connect your assistant](docs/hosts.md)

Run `node setup.js --help` for the command reference without starting setup. This repository currently requires GitHub access. A shared URL alone does not grant access to your assistant.

## PPC specialist skills

[15 PPC workflows](docs/skills.md) cover audits, reporting, measurement, campaign optimization, bids, budgets, ads and client history. Each skill includes official Google references and instructions to distinguish documented features from verified account data. Each gateway offers the same guide. A connected assistant can request the matching workflow and a blank template without reading any accounts. Optional project installation supports local skill discovery.

**Connector-first rule.** For live account work the assistant should use only the authorized Google connectors. When access is missing, it should explain the gap and finish supported work without switching to a browser or an unrelated tool. The assistant's host controls what other tools are technically available.

## Share this project with an AI assistant

Choose a language and use the copy button on the code block. Paste the entire message into an AI assistant with access to your computer.

### Українською

```text
Встанови й налаштуй мені цей проєкт:
https://github.com/DenK0-UA/ppc-monitor-mcp

Прочитай README.md та AGENTS.md. Спілкуйся зі мною українською.
Визнач мою операційну систему, перевір наявні налаштування й запусти офлайн-тести.
Встанови потрібні залежності та проведи мене через майстер node setup.js.
Допоможи пройти авторизацію Google, вибрати акаунти й підключити конектори до мого ШІ.
Секрети я введу локально. Не проси надсилати їх у чат.
Для рекламних задач використовуй відповідний PPC-скіл і лише підключені конектори.
Не переходь у браузер чи інші інструменти, якщо бракує доступу. Скажи, чого не вдалося перевірити.
Залиш доступ до Google лише для читання. Розклад увімкни тільки на моє прохання.
Запусти node doctor.js, а після мого вибору клієнта — node doctor.js --live з його назвою профілю.
Поясни, що вдалося перевірити та що ще потребує моєї участі.
```

### English

```text
Install and configure this project for me:
https://github.com/DenK0-UA/ppc-monitor-mcp

Read README.md and AGENTS.md. Reply in my language.
Identify my OS, check existing settings and run the offline tests.
Install the required dependencies and guide me through node setup.js.
Help me authorize Google, select accounts and connect the servers to my AI assistant.
I will enter secrets locally. Never ask me to send them in chat.
For PPC work use the relevant skill and only the connected Google tools.
If blocked, state the gap without switching to a browser or an unrelated tool.
Keep Google access read-only and leave scheduling off unless I request it.
Run node doctor.js, then node doctor.js --live with the client slug I select.
Tell me what you verified and which steps still need my input.
```

[Instructions for AI assistants](AGENTS.md) · [Native setup](#setup) · [Docker](#docker) · [Connect an MCP host](#interactive-mcp)

A chat assistant that can only read links can explain the setup. Running commands requires access to your computer. For interactive queries your host must support local MCP servers over standard input and output.

## Guided setup

Use a stable checkout with Node.js 22.14+, Git and [uv](https://docs.astral.sh/uv/getting-started/installation/). The wizard can install Python 3.12 through uv and the two pinned MCP dependencies in a private directory. Google project creation, token approval and browser consent require your participation.

```sh
git clone https://github.com/DenK0-UA/ppc-monitor-mcp.git
cd ppc-monitor-mcp
node setup.js
```

1. Follow [Google access from scratch](docs/google.md) to prepare a Cloud project, OAuth client and developer token. The wizard can reuse an authorized profile. Do not enter secrets into chat.
2. Choose the client in the terminal. The wizard checks GA4 links and live Ads and Merchant access before offering to save a **one-time** client. It never registers a schedule.
3. Run `node doctor.js` for local checks. Run `node doctor.js --live shop-a` to verify access for a saved client. Replace shop-a with your slug. A nonzero exit means a check failed.
4. [Connect Codex, Claude Desktop, Claude Code or Cursor](docs/hosts.md), or run `node plugin/server/monitor.js shop-a` for a standalone report.

| Resume one step | Effect |
| --- | --- |
| `node setup.js --install` | Install isolated Ads and GA4 dependencies and remember their paths |
| `node setup.js --login` | Start an interactive Google login using a private gcloud profile |
| `node setup.js --discover` | Choose a client using Google reads and confirm before saving |
| `node setup.js --skills codex /absolute/project` | Link the bundled skills into a private project. Use claude for Claude Code |
| `node setup.js --hosts` | Generate local JSON and TOML snippets without changing the host |

The guided flow targets native combined reports. For Docker use the container instructions after preparing credentials on the host. For individual connectors and existing installations use the manual setup below.

## Choose a workflow

| Goal | What you need |
| --- | --- |
| Evaluate the code offline | Node.js and the tests. No Google account required. |
| Ask an assistant about GA4, Ads or Merchant Center | A compatible MCP host, the relevant launcher and access to that service. |
| Produce one combined report | Access to all three services and a client with status `one-time`. |
| Update reports daily | An `active` client and one scheduler per client. |

### What the daily report covers

* **Advertising** — compare Shopping spend with imported Ads cost in GA4, see attributed purchases, revenue, ROAS and matched product IDs.
* **Merchant Center** — count product statuses and compare today's catalog with the previous snapshot. The first run creates the baseline. Account issues, feed details and sampled changes are available in the JSON output.
* **Analytics** — compare sessions, users, purchases and revenue against the preceding week. Flag changes of at least 30% or new activity after zero. Check for missing ecommerce events and possible duplicate transactions.

### What you can request separately

Use interactive tools to inspect a closed purchase funnel, review referrals, run custom reports, audit feed attributes, find offers with no reported ad impressions, compare benchmark prices where available or export CSV files.

Ads and GA4 product data are matched by exact offer ID. Multiple language versions share one SKU. Session item revenue and attributed revenue use different scopes. Do not add them together. The combined report requires a direct GA4–Ads link and matching currencies. A missing match alone does not establish that a sale was lost.

## Setup

Manual alternative to the wizard. Skip steps you already completed.

Use Node.js 22.14+ for the offline tests. Native Ads and GA4 launchers also require Python 3.11+ and uv. Alternatively, skip to Docker. The native entry point uses Node directly. The older zsh wrappers remain available on macOS.

From a terminal, clone the repository once and run the offline tests. If you already have a checkout, use its root directory and skip cloning.

```sh
git clone https://github.com/DenK0-UA/ppc-monitor-mcp.git
cd ppc-monitor-mcp
node --test "tests/*.test.js"
```

The Merchant launcher uses Node directly. For GA4 install the first external tool below. For Ads install the second. Combined reports require both.

```sh
uv tool install analytics-mcp==0.7.0
uv tool install git+https://github.com/googleads/google-ads-mcp.git@ebca788d2bd842b4958570b9b95ff665cd10006a
```

Supply your own Google Cloud project with the relevant APIs enabled and authorized-user Application Default Credentials (ADC). Only workflows using Ads require an Ads developer token. The connector expects Desktop OAuth ADC at ~/.config/gcloud/application_default_credentials.json on macOS/Linux, %APPDATA%/gcloud/application_default_credentials.json on Windows, or GOOGLE_APPLICATION_CREDENTIALS. For reporting use an identity with read-only account roles and the necessary adwords, analytics.readonly and content scopes. A default Cloud login alone may lack these scopes. Merchant API access and product benchmarks depend on your account permissions.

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

For the monitor, edit the private clients.json copy. Replace the three IDs with numeric strings without hyphens. Use the advertiser account for ads_id, the GA4 property for property_id and the Merchant account for account_id. For individual MCP tools you can skip clients.json. The status only controls the monitor. Use a separate lowercase slug per client. Status **active** allows daily and manual runs, **one-time** allows manual runs only, and **archived** disables collection.

Set GOOGLE_PROJECT_ID in settings.json. For a manager, replace direct mode with mcc and set GOOGLE_ADS_LOGIN_CUSTOMER_ID to a ten-digit string. Supply the Ads developer token using GOOGLE_ADS_DEVELOPER_TOKEN or a single-line file named ads-token in the private config directory. Restrict read access to your account. The macOS launcher also checks Keychain service codex.google-ads.developer-token. Only legacy shell launchers source env.zsh.

Optional settings.json keys are PPC_REPORTS_DIR, PPC_DATA_DIR, GOOGLE_APPLICATION_CREDENTIALS, PPC_ADS_BIN and PPC_ANALYTICS_BIN. Use absolute paths, with forward slashes or escaped backslashes on Windows. Environment variables take precedence. The scheduler needs persistent settings, since a terminal session's variables may be absent. Use the default config location on Windows or set PPC_CONFIG_DIR as a persistent user variable.

## Daily monitoring

```sh
node plugin/server/monitor.js demo
# After setting the client status to active
node schedule.js demo --preview
node schedule.js demo --schedule-only
```

Without --schedule-only the task also starts immediately. All schedulers target 13:00 local time. Use a single scheduler per client. Set status to archived to skip future scheduled collection. This leaves the task registered and does not revoke access through interactive MCP tools. Re-register after moving the checkout or Node executable.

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
docker compose cp monitor:/data/reports ../ppc-reports
# To stop the scheduled container later, run docker compose down
```

The named volume retains /data/state and /data/reports. While stopped the container misses scheduled runs. For interactive stdio use `docker compose run --rm -T monitor plugin/server/platform.js merchant` from this checkout. Replace merchant with analytics or ads as needed. Keep the default read-only mode in unattended containers.

## Interactive MCP

Merge the needed entries from [mcp.example.json](mcp.example.json) into your host's settings. Replace each example path with the absolute path to plugin/server/platform.js. If Node is missing from the host PATH, set command to its full executable path. Reload the host and check tool discovery.

| Example question | Tool | Required inputs |
| --- | --- | --- |
| What changed from last week? | `ga4_compare_periods` | `property_id` |
| Where do shoppers leave checkout? | `ga4_ecommerce_funnel` | `property_id` |
| Did my feeds finish processing? | `gmc_data_sources_health` | `account_id` |
| Which offers are disapproved in my country? | `gmc_disapproved_products` | `account_id`, optional `country` |
| Which product IDs match across services? | `ga4_ads_reconciliation` | `property_id`, `ads_id`, `account_id` |

Check `truncated` for incomplete API results and `previewLimited` for shortened output. A missing event can mean low volume. Missing optional feed attributes do not imply disapproval.

### Optional interactive changes

The gateway uses Google Discovery for generic API calls. To allow interactive writes, explicitly export PPC_ALLOW_WRITES=1 in your trusted launcher environment. Review the exact account, operation and payload before approving. Windows, Linux and Docker require an MCP host with form elicitation. Without it approval fails closed. macOS also supports a native dialog. A failed batch can partially commit. Read back affected resources before trying again.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Tools are missing | Confirm the host can start Node and find the configured executable. Reload the MCP host. |
| A Google request fails | Check the selected account, API access, role and OAuth scopes locally. Keep credentials private. |
| A report exists but looks incomplete | Check the timestamp and errors in `<PPC_DATA_DIR>/<slug>/latest.json`. A partial report can exist after an error. |
| A scheduled report is absent | Check client status, the scheduler, the user session and paths available outside your terminal. Docker must stay running. |

This community project is unaffiliated with Google. No Google account or credentials are bundled.
