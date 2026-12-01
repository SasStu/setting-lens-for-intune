# Managed settings through an Intune remediation (Windows)

The Settings Catalog has no setting for an extension's own managed settings (the `3rdparty` extension policy). This remediation writes them to the registry instead, for Microsoft Edge and Google Chrome:

- `Detect-SettingLensSettings.ps1` checks that the policy key of each browser and extension id holds exactly the configured values.
- `Remediate-SettingLensSettings.ps1` rewrites the policy keys when they don't, then checks the result.

The values land under `HKLM\SOFTWARE\Policies\Microsoft\Edge\3rdparty\extensions\<id>\policy` and `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<id>\policy`. Settings pushed this way are shown locked in the options page.

## Configure

Edit the `CONFIG` block at the top of **both** scripts; it has to be the same in both.

| Setting | Value | Registry |
| --- | --- | --- |
| `clientId` | Application (client) ID of the app registration | `REG_SZ` |
| `tenantId` | Directory (tenant) ID or a verified domain | `REG_SZ` |
| `cacheHours` | Category cache lifetime in hours, for example `24` | `REG_DWORD` |
| `backgroundTabs` | `$true` or `$false`: admin center links in background tabs | `REG_DWORD` (1 or 0) |
| `sections` | The optional sections the panel includes, for example `@('apps', 'scripts')`; `@()` for none | Subkey `sections` with the values `1`, `2`, ... |

`$null` leaves a setting unmanaged, so users can set it in the options page. `clientId` and `tenantId` are required: with either missing, detection reports the config as invalid and the remediation writes nothing.

`$ExtensionIds` lists the ids of all three builds: Chrome Web Store (also used when Edge installs from there), Microsoft Edge Add-ons and the GitHub build. Remove the ones you don't use. `$BrowserRoots` lists both browsers; writing the policy for a browser that is not installed does no harm.

The remediation replaces each policy key completely, so values you remove from the config also disappear from the devices.

## Create the remediation

1. In the Intune admin center, go to **Devices** > **Scripts and remediations** > **Create**.
2. Upload `Detect-SettingLensSettings.ps1` as the detection script and `Remediate-SettingLensSettings.ps1` as the remediation script.
3. Set **Run this script using the logged-on credentials** to **No** and **Run script in 64-bit PowerShell** to **Yes**.
4. Assign it to the devices of your Intune admins, with a schedule such as daily.

The browsers pick the change up within minutes. To check on a device, open `edge://policy` or `chrome://policy`, select **Reload policies** and look for the extension's policies, or open the extension's options page.

## Install the extension

Force-install the extension with the Settings Catalog, not with this remediation:

| Browser and store | Settings Catalog setting | Value |
| --- | --- | --- |
| Edge, from Edge Add-ons | Microsoft Edge > Extensions > Control which extensions are installed silently | `mgdllinncocoihfghcaeaegklackdjhj` |
| Edge, from the Chrome Web Store | Microsoft Edge > Extensions > Control which extensions are installed silently | `laffggcndpfiefkcphfdmndahkibldab;https://clients2.google.com/service/update2/crx` |
| Chrome | Google > Google Chrome > Extensions > Configure the list of force-installed apps and extensions | `laffggcndpfiefkcphfdmndahkibldab` |

Each store build needs its redirect URI in the app registration; the main [README](../../README.md#setup) lists them.
