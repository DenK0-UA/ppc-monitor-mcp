# Connect your own Google accounts

You need a browser and the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) for a new login. If an administrator already provides Desktop authorized-user ADC with the appropriate scopes, reuse its absolute path in private settings and skip the new login. Do not send tokens or OAuth files to an AI assistant.

## 1. Choose the project and account

1. In [Google Cloud Console](https://console.cloud.google.com/projectselector2/home/dashboard) select a project you administer or create a new one. Copy its **project ID**, not the display name or numeric project number.
2. In **APIs & Services → Library** enable the APIs required for your workflow. Combined reports use [Google Ads](https://console.cloud.google.com/apis/library/googleads.googleapis.com), [Analytics Admin](https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com), [Analytics Data](https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com) and [Merchant](https://console.cloud.google.com/apis/library/merchantapi.googleapis.com).
3. Use an identity with the minimum roles needed to read the intended accounts. Check [Merchant developer registration](https://developers.google.com/merchant/api/guides/quickstart/registration) for the project. Have an authorized administrator complete any missing registration. Setup never registers or changes a Merchant account.
4. For real Ads data use an approved [Google Ads developer token](https://developers.google.com/google-ads/api/docs/get-started/dev-token) with production access. Look in the manager account's API Center. A test-only token cannot read live advertiser accounts. Developer token approval is separate from OAuth and manager access.

## 2. Prepare a Desktop OAuth client

In [Google Auth Platform](https://console.cloud.google.com/auth/overview), set up Branding, Audience and Data Access. Choose an audience appropriate for your organization. For an external app in testing, add the Google identity you will sign in with to Test users. Use the following scopes for a combined report.

* `https://www.googleapis.com/auth/analytics.readonly`
* `https://www.googleapis.com/auth/adwords`
* `https://www.googleapis.com/auth/content`

Ads and Merchant scopes may permit writes depending on account roles. Keep read-only roles where available. The monitor blocks writes independently. External apps in testing can require frequent reauthorization. Follow Google's [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies) if distributing an app to other users.

Open **Clients → Create client → Desktop app**. Download its JSON into the private configuration folder as `desktop-client.json`. Keep this file private. It identifies your OAuth app. The credential used to access your accounts will be created after sign-in.

## 3. Set up the local profile

The default private folder is `~/.config/ppc-monitor-mcp` on macOS/Linux and `$HOME\.config\ppc-monitor-mcp` in Windows PowerShell. The wizard creates it. You can set PPC_CONFIG_DIR to an absolute folder outside the checkout before starting. Keep that selection for later commands.

Use the wizard to set the project and access mode. Choose direct if the signed-in identity has direct advertiser access, otherwise use the 10-digit manager ID without punctuation. Save the developer token as a single line in the file `ads-token` in this folder using a local editor. On macOS and Linux use permissions 700 on the directory and 600 on secret files. On Windows restrict access to your user. Existing macOS Keychain entries and the GOOGLE_ADS_DEVELOPER_TOKEN environment variable are also supported.

## 4. Authorize and verify

Run `node setup.js` and choose login, or run `node setup.js --login` separately after saving desktop-client.json. The wizard launches [gcloud application-default login](https://cloud.google.com/sdk/gcloud/reference/auth/application-default/login) with your own desktop client, the three scopes above and a separate CLOUDSDK_CONFIG under the private folder. Complete the Google sign-in yourself. Review the account and permissions in the browser. No consent is automated.

The generated ADC path is saved in private settings.json. A pre-existing explicit ADC path takes priority and blocks a new wizard login. To renew without overwriting a working profile, use a new private config directory, configure it, then verify the new login before switching. Do not delete the previous credentials during diagnosis.

1. Run `node doctor.js`. Fix any missing local prerequisites.
2. Run `node setup.js --discover`. Select a GA4 property, one of its linked advertisers and a Merchant store. The list may contain private client names. Confirm the store belongs to the advertiser. Discovery checks access, not ownership. It only lists accessible top-level Merchant accounts. For a missing subaccount use the manual clients.json template and verify the ID.
3. Run `node doctor.js --live shop-a` using your saved slug. This verifies Google reads without scheduling or editing.
4. Run `node plugin/server/monitor.js shop-a` for the first report. If access fails, check that you used the same identity across services, the right manager, an approved developer token, a direct GA4 link and a registered Merchant project. Never paste the credential file, terminal history or a complete client list into chat.
