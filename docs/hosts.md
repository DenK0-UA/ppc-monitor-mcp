# Connect an AI assistant

Run `node setup.js --hosts` from a stable checkout after configuring your private folder. It generates two local snippets with absolute paths and read-only defaults. It overwrites only the generated snippets. It does not edit your host. Keep these files private because they contain local paths. Regenerate after moving the checkout, Node executable or profile.

## Codex

Open `~/.codex/config.toml` or the configuration file for your profile. Merge the needed sections from `codex.generated.toml`. Each server has an [mcp_servers] entry and a nested environment table. Do not duplicate an existing server name. Restart Codex and inspect the MCP list. See [Codex MCP configuration](https://developers.openai.com/codex/mcp/).

## Claude Desktop

Open Settings → Developer → Edit Config. Preserve other entries and merge the server entries from `mcp.generated.json` into the existing `mcpServers` object in `claude_desktop_config.json`. Fully quit and reopen the app. Inspect the available tools. See [local server setup](https://modelcontextprotocol.io/docs/develop/connect-local-servers).

## Claude Code

For a private project use the [Claude Code MCP guide](https://code.claude.com/docs/en/mcp) to add a local stdio server. Example for Merchant with the default profile, from the repository root:

```sh
claude mcp add --transport stdio --scope local ppc-merchant -- node "/absolute/path/ppc-monitor-mcp/plugin/server/platform.js" merchant
claude mcp list
```

For GA4 use ppc-ga4 and analytics. For Ads use ppc-ads and ads. If using a custom profile, include the PPC_CONFIG_DIR environment variable from the generated JSON. Keep PPC_ALLOW_WRITES set to 0. Do not commit machine-specific project configuration.

## Cursor

Open the [MCP settings](https://cursor.com/docs/context/mcp) and merge the entries in `mcp.generated.json` into the user-level `~/.cursor/mcp.json`. A local project can also use `.cursor/mcp.json` if kept out of Git. Reload the tool list.

## Other hosts

Use a host supporting stdio MCP. Set the command, arguments and environment from one generated entry. For a host using different configuration keys, map those fields individually. A remote-only chat cannot start a local Node process just by receiving the repository URL.

## Verify

Start with one service. Check that the server lists tools, then request a small authorized read. For example, ask “Show the processing status of the file feeds for my selected Merchant account. Do not edit anything.” Check the account returned. An installed server alone does not prove API access. If the host fails, run doctor.js with the same profile. Check absolute paths and restart the host after changing settings.
