# Setting Lens for Intune

Setting Lens for Intune is a side panel for Microsoft Edge and Google Chrome that answers "which profile sets this?" for an Intune managed device (Windows, iOS/iPadOS, macOS, Android or Linux), right next to the Intune admin center: search any setting and see its effective value and every profile that sets it. It is a resultant set of settings and assignments, like rsop.msc: every setting the device gets, and every assignment that reaches it. Earlier names are listed in the [changelog](CHANGELOG.md).

Website: https://settinglens.sastu-insights.com

When a device page is open in the admin center, the panel lists every setting the device gets from Settings Catalog and Administrative Templates profiles. Settings are sorted like the Settings Catalog picker (categories and settings by name, child settings under their parent), with template profiles in their own root at the end. For each setting the panel shows the effective value, the profiles that set it, how each profile reaches the device (group, user or device, include or exclude, assignment filter), the reported status, conflicts and error codes. Settings that no profile reports for the device are hidden by default ("Show not reported" brings them back), and "Expand all" and "Collapse all" open or close the whole tree. Opening a branch with a single item opens it down to that item and its profiles. A theme button in the header switches between Auto (follows the browser), Dark and Light. Ctrl (Cmd on a Mac) with plus, minus or 0, or with the mouse wheel, zooms the panel from 80% to 150%. An Issues tab collects conflicts, errors, settings that are not reported and resolution gaps (profiles Intune reports for the device although their assignments do not target it).

The Assignments tab lists everything assigned to the device, in sections:

- Configuration: the configuration profiles Intune reports for the device (and, with "Show not reported", every profile that targets it).
- Compliance: compliance policies with their state on the device, the built-in default compliance policy, and each policy's settings with their state.
- Updates: update rings, feature, quality and driver updates and Apple software update policies (their settings stay in the Settings tab). Intune's device report has no status for feature, quality and driver update profiles, so they and their settings show without "Show not reported" and their status reads "Not reported".
- Apps: required, available and uninstall assignments with the install state of the primary user on this device, and dependencies and supersedence when an app is opened.
- Scripts and remediations: Windows platform scripts and remediations (detection and remediation result), macOS shell scripts and custom attributes, with the last run result, and Linux script profiles (also listed under Configuration).
- Enrollment: enrollment restrictions, device limits, enrollment status pages and Windows Hello, with the winner by priority and what overrules the others, plus the Autopilot profile of a Windows device, and for iOS/iPadOS and macOS the Apple enrollment type (user-initiated enrollment) that wins by priority and the automated device enrollment profile.
- App protection: app protection and app configuration policies for the primary user, with the apps on this device that applied them, and app configuration for managed devices.

Configuration, Compliance, Updates, Enrollment and App protection load with the device, so their settings are in the Settings tab without opening anything. Apps, and Scripts and remediations, load when you open them ("Open to load") or with "Load apps" and "Load scripts" in the device header, which load them without leaving the tab and then read "Apps loaded" or "Scripts loaded" (with a missing permission or an error, they open the section in Assignments). Both buttons work while the device is still loading, also on the loading screen: they then read "Apps queued" or "Scripts queued" and load as soon as the profiles are done; a second click takes them out again. While anything is still loading, the header shows a spinner and what is left. The device header and the tabs stay in view while the content scrolls. A section whose permission is missing shows "Needs permission" with a "Grant access" button; one that failed shows the error and "Retry"; other sections are not affected. Each item shows how it reaches the device (group, user or device, include or exclude, assignment filter), its state, error codes in red, and "Open in Intune" where the link form has been checked. The search box, the Errors chip and "Show not reported" work across every loaded section. The Errors counter and the Issues tab include errors from the sections loaded so far, and Issues names the sections not loaded yet. "Refresh" sends those sections back to "Open to load".

Apps, App protection, Scripts and remediations, and Enrollment each need an added permission, and you choose whether to include them under Sections in the options page (all four are on by default). A section you turn off is hidden completely: not loaded, not listed, its settings left out of the Settings tab, the counters and Issues. Exports then name the turned-off sections in their header. The same block shows whether your account's token has each section's permission and grants the missing ones of the included sections with one "Grant access".

The settings of compliance policies, app protection and app configuration policies, the winning enrollment status page and the Autopilot profile also show in the Settings tab, each policy in its own branch under the roots "Compliance policies", "App protection" and "Enrollment", once their section is loaded. They are never compared with configuration settings or with each other, so they never count as conflicts. Compliance settings carry their own state from Intune's per-setting compliance report; the others carry the policy's state with the PROFILE badge. A not compliant policy counts once in Errors and Issues, as its red settings.

The Export menu (Settings and Assignments tabs) turns the device into one report: device, counters, the settings with their sources, every assignment section (sections not loaded or still loading are named as such), Issues and Incomplete data. An export holds everything that is loaded, whatever the panel filters, also the settings and assignments no profile reports (marked "Not reported"). Checkboxes in the menu change that; they are off each time the panel opens:

- "Only what the filters show" limits every export to the panel's current view and names its filters in the header.
- "Only the template comparison" is there while a template is picked (see "Compare with template") and can be ticked once its settings are loaded. Every export then holds only the settings of the template, with the header, the template, the count per label and Incomplete data: no other settings, assignments, issues or counters. The file name has "template-comparison" in it.
- "Only the device comparison" takes its place while a reference device is compared (see "Compare with a reference device"). Every export then holds only the settings of the two devices with their labels, the header naming both devices with the count per label, and Incomplete data. The file name has "device-comparison" in it.
- "Load Apps, Scripts and remediations first" opens the sections that are not loaded yet and exports when they are done; it names only the missing ones and is not there when nothing is missing. A section that needs a permission or fails is named in the report, and the export goes on. A refresh or another device cancels it. If the browser refuses to copy because you moved to another window meanwhile, the panel says "Loaded, copy again". App dependencies and supersedence stay limited to the apps you opened.

The exports:

- "Download HTML" saves a standalone page that looks like the panel (light and dark). It has the panel's filter chips (Conflicts, Multiple profiles, Errors, Only not reported, Hide not applicable, Show not reported) and one search for settings, assignments and issues, and opens with the chips and the settings search the panel had. The Conflicts, Errors and Not reported counters switch the matching chip, "Settings" clears the search and the "show only" chips, and each Issues entry opens the setting or item it names. A line in the header names what is filtered, and a print of the page shows what the chips show. Its one small script holds no report data; without it every row shows and the folding still works.
- "Download Markdown" saves a Markdown file with one table per category and section.
- "Save as PDF" opens the report on an extension page with the browser's print dialog, where "Save as PDF" is a destination. It prints everything, opened; pages break before Settings, Assignments and Issues, and states print as text as well as color.
- "Copy as Markdown" puts the same report on the clipboard, and "Copy settings as CSV" the settings.

Files are named `SettingLens_<device>_<date>` and go to the browser's downloads folder. [docs/examples](docs/examples) has an HTML, Markdown and PDF export of the synthetic Contoso test device, the same three of "Only the template comparison" with a made-up template, and of "Only the device comparison" with two made-up devices.

Screenshot description: a narrow panel with the device name, primary user, OS version and last sync at the top, counters for settings, conflicts, errors, not reported and resolution gaps, then a search box, filter chips and the settings tree. A conflicting setting is shown in red with both source profiles and their values underneath.

### Compare with template

On a Windows device, "Compare with template" above the filter chips compares what your Intune profiles configure with one of the active baseline templates in your tenant: Microsoft's security baselines (Windows, Defender for Endpoint, Microsoft 365 Apps, Edge and others) and Microsoft's CIS template for Windows 11. The default is "None"; the choice is not stored and ends when the panel closes.

Each setting of the template gets a label:

- "Same as template".
- "Different from template", with the recommended value below the configured one. When several profiles set it, each profile has its own label. Different does not mean better or worse.
- "Not set by Intune": no profile sets it. The filter "Not set" lists these settings in their category; they are not in the counters above.
- "Compare manually": the template gives no value, or the panel cannot tell for sure.

One filter group (All, Different, Not set, Compare manually) works together with the chips and the search. The exports name the template and version and carry the labels and recommended values.

For an export of just the comparison, tick "Only the template comparison" in the Export menu. It lists every setting of the template with all four labels, also "Not set by Intune", whatever the panel filters. Together with "Only what the filters show", the search, the chips and the filter group narrow it: a search for "firewall" gives every firewall setting of the template, set or not.

This is not a compliance result, and there is no score. The panel compares what the profiles configure. It does not read what is set on the device, so a setting that is not set by Intune can still have the recommended value there.

Microsoft's CIS template has no setting ids and no values, only recommendations with a title. The panel reads these titles from your tenant, finds the setting by its name and compares the value in the title. A name that fits several settings or none (Windows services, for example) and a value that is not clear are "Compare manually". The panel shows number and level (L1, L2, BL) of a recommendation; exports carry these and the label, not the title or its value. The extension contains no CIS content. Setting Lens for Intune is an independent project. It is not authorized, sponsored or approved by CIS (the Center for Internet Security).

### Compare with a reference device

"Use as reference", a button in the device header, pins the open device once it has fully loaded (the per-setting status and the sections that load with the device). A bar above the header then reads "Reference: <name>, loaded <time>", with Reload, which reads the reference device again, and Unpin. Open another device of the same platform and "Compare with" picks "Reference device: <name>" by itself. You can switch to a template or None at any time; the pin stays. On the reference device itself the panel says "This is the reference device", and a device of another platform gets a note instead of the choice. The pin stays for the next device of its platform, and the bar then reads "Reference: <name> (Windows), not compared: this is an iOS/iPadOS device".

When you open another device while one is shown, an orange area under the blue "Another device is open" bar, laid out the same way, reads "Compare the new device with <shown device>." with the button "Use as reference and compare" (or "Use as new reference and compare", replacing the one pinned before): one click pins the shown device, loads the new one and compares them. Clicked while the shown device is still loading, it names what it waits for, offers Cancel, and pins and compares once loading is done. It is not there when the shown device already is the reference or the new device runs another platform (the panel reads its operating system first).

Every setting of the open device gets a label, with the reference device's side under the row:

- "Same": the same value and, where both devices report a final status (Succeeded, Error, Not applicable), the same status. A status still open on one device is noted, and so is the same value set by another profile.
- "Different": another value or a conflict on one device only, whatever the status. The line names what differs and shows the reference device's value, status, profiles and groups.
- "Different status": the same value, but another final status (for example Succeeded on the reference and Not applicable here). For profiles and Assignments entries: the same targeting, but another reported state. Kept apart so that a device which reports little, or has not synced for a while, does not hide the few settings that are really configured differently.
- "Only on reference": the reference device has the setting and this device does not. These settings are listed in their category with the filter "Only on reference"; they are not in the counters.
- "Only on this device".
- "Not compared": the data of one device is incomplete (a profile or section that could not be read, or a section not loaded yet), so the panel cannot tell whether a setting is missing. A secret value is never compared either.

Settings match by setting and place, Linux scripts also by their profile. Apple settings that add up on a device (single sign-on, privacy access, notifications, content filters, exclusions) match across profiles by the app, service or extension they name, and list entries without such a name only when they are the same. Networks, VPN connections, mail profiles and certificates of the templates are not matched across profiles; profiles and Assignments entries match by their Intune id and get the same labels, by assignment and reported state. What only the reference device has follows the list. Apps and Scripts and remediations load for the reference device too when you open them. When the two devices have different primary users, the count line says so: user settings can differ for that alone.

One filter group (All, All differences, Different, Different status, Only on reference, Only on this device, Not compared) works together with the chips and the search. "All differences" shows Different, Different status, Only on reference and Only on this device at once; Not compared stays out, as missing data is not a difference. It also shows in Assignments and Issues (see below). In the Export menu, "Only the device comparison" takes the place of "Only the template comparison"; the full report carries the labels too. A device comparison report holds data from two devices, and its header names both.

The reference device stays in the panel's memory only, until you unpin it or close the panel; nothing about it is stored, and it needs no added permission. This is not a compliance result, and there is no score: the panel compares what Intune configures and reports for the two devices.

### Comparison filters in Assignments and Issues

While a template or the reference device is compared, Assignments and Issues show the same filter group with "Compared with <name>. Change this in Settings."; the choice is made in Settings only, and a chip chosen in one tab is chosen in all three. In Assignments, the device chips filter profiles and entries by their own label, and "Only on reference" lists what only the reference device has. A template chip shows a profile when its own value of a setting has that label (with two profiles setting one setting, "Different" shows only the one that differs) and hides apps, scripts and the other entries; "Not set" settings belong to no profile. In Issues, settings are filtered by their label, assignment errors by their entry's label (hidden under a template chip), and resolution gaps and unmatched results by their profile. The Issues tab then says how many issues the filter hides; the tab badge and the counters above keep counting everything. Exports do not change.

### Device pages in Defender and Entra

The panel can also follow a device page in Microsoft Defender (`security.microsoft.com`), the Microsoft Entra admin center (`entra.microsoft.com`) or the Azure portal (`portal.azure.com`). Each portal is off until you switch it on under "Device pages" in the options; the browser then asks once for access to that site. Your organization cannot switch it on for you: the browser grants site access only after a click.

- Defender: a device page carries only the Defender machine id, so a small script on `security.microsoft.com` reads the Entra device ID next to the "Device AAD id" label on the device's Overview tab, and nothing else. On another tab of a device the panel has not seen yet, it shows "Waiting for Defender" until you open the Overview tab.
- Entra admin center and Azure portal: the panel reads the device from the page address; no script runs there.
- The panel then finds the Intune device with that Entra device ID (the most recent sync wins when a device was enrolled again). A device Intune does not manage shows "Not in Intune".
- The device header has "Open in Intune", "Open in Entra" for every device with an Entra device ID, and "Open in Defender" when the Defender machine id is known (the device was opened from Defender in this browser session).

### Platforms

The device's OS picks what the panel reads:

- Windows: Settings Catalog (including Endpoint Privilege Management), Administrative Templates, legacy templates, Custom OMA-URI, older endpoint security templates and baselines, and Windows update policies.
- iOS/iPadOS and macOS: Settings Catalog (including Apple declarative settings) and legacy templates. Custom profiles are read from their `.mobileconfig` file: each payload type gets its own branch under "Custom (mobileconfig)" with its keys as settings. A key that a Settings Catalog profile also sets joins that setting as one more source, so different values show as a conflict. Payloads that add up across profiles (Wi-Fi, VPN, mail, certificates, managed login items, privacy preferences (TCC) and notification settings) are kept per profile and never compared. Managed preferences (`com.apple.ManagedClient.preferences`) show under each app domain they set, like a payload of that type, so the same setting matches in both formats; settings that are only set once stay in the original payload. Signed and binary `.mobileconfig` files cannot be read; they show as "Contents not readable" and are listed under "Incomplete data". macOS preference files (custom app configuration) show their keys under "App preferences", one branch per bundle id.
- Android: Settings Catalog (Android Enterprise), legacy templates (work profile, fully managed and dedicated, device administrator, AOSP) and Custom OMA-URI.
- Linux: Settings Catalog, including custom configuration scripts. A script profile is listed as "Script" and shows its run settings and its size, never its body. Checked on one Ubuntu device; Linux per-setting status has not been seen yet.

Lists in template profiles that add up on a device and name an app or bundle (the privacy access controls of a macOS Device restrictions profile, for example) are matched by that name, so entries for different apps in two profiles are not a conflict. Lists that count as a whole, such as a Home Screen layout or a list of allowed apps, are compared by place. Apple payloads a device holds several of (extensions, single sign-on extensions, accounts, AirPrint, associated domains, content filters) are kept per profile. The macOS firewall is compared across profiles, and different values are no conflict, because Apple applies the most restrictive settings of all firewall payloads. Declarative software update settings of several profiles are one setting each: the device combines them by Apple's rules (the longest deferral, for example), so the panel shows the value that counts and the outcome "Merged". Microsoft Defender Antivirus exclusions of several endpoint security Antivirus policies show as one combined list, as Intune merges them; exclusions from other profile types do so when Intune reports the setting as succeeded in every profile.

Assignments, assignment filters and the reported status work the same way on every platform. When several assignments reach a device, the resolution follows Intune's order: an exclude filter that matches wins over the other assignments, an assignment without a filter wins over include filters, and include filters need only one match. For apps, the intent is chosen first, by Microsoft's conflict table for user and device groups, and only the filters of that intent count. An app can be both Required and Available. When both reach the device the same way (both through its user, for example), Intune evaluates their filters together, so the app can install although its Required filter leaves the device out. When Required goes to devices and Available to users, each depends only on its own filters. A conflict counts only profiles that reach the device: a profile that is excluded or filtered out, that Intune reports as not applicable, or that Intune does not report while it reports other profiles for the device (an Android Settings Catalog profile on a personally owned work profile device, for example) still shows its value but is not compared. With "Show not reported" (or "Only not reported") on, profiles Intune does not report are compared too, so a conflict between them shows. Admin center links exist for the profile kinds whose link form has been checked in the portal; others say "No Intune link for this profile type yet." Devices with any other OS get a "Not supported" message that names the OS. Where this order overrules an assignment, which is seldom meant, the row carries a "Check filters" mark and Issues lists it under "Filters to check", with a counter at the top of the panel once there are any: an include filter that has no effect because another assignment takes precedence (it does not match, or Intune did not evaluate it), or an assignment blocked by the exclude filter of another one. For apps, this includes Required and Available when Intune evaluates their filters together.

## Install

Install Setting Lens for Intune from [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/setting-lens-for-intune/mgdllinncocoihfghcaeaegklackdjhj) for Microsoft Edge or from the [Chrome Web Store](https://chromewebstore.google.com/detail/setting-lens-for-intune/laffggcndpfiefkcphfdmndahkibldab) for Google Chrome. Then continue with [Setup](#setup).

### Precompiled build from GitHub

When you can't install from a store (for example because a browser policy blocks store installs, or to try a release before it reaches the stores), install the precompiled build from GitHub Releases:

1. Download `setting-lens-for-intune-<version>-unpacked.zip` from the [latest release](https://github.com/SasStu/setting-lens-for-intune/releases/latest).
2. Unzip it into a folder you keep, for example `%LOCALAPPDATA%\SettingLens`. The browser loads the extension from that folder every time it starts, so do not move or delete it.
3. Open `edge://extensions` (or `chrome://extensions`), turn on Developer mode, click "Load unpacked" and pick the folder that holds `manifest.json`.
4. Continue with [Setup](#setup). The precompiled build always has the id `ocmmcfgghgjollibdcoojhdioebpiobd`, so its redirect URI is `https://ocmmcfgghgjollibdcoojhdioebpiobd.chromiumapp.org/`.

To update, unzip the new release over the same folder and click "Reload" on the extension's card. The id stays the same, so the app registration needs no change. The browser may remind you about developer mode extensions when it starts; store installs do not get that reminder.

The release also has a `-store.zip`: the build for Edge Add-ons and the Chrome Web Store. It has no key, so if you load it unpacked its id depends on the folder it is in. Use the `-unpacked.zip` for daily use.

### Your own extension id

Every copy of the precompiled build has the same id. That is fine for most tenants: the id is public, and only the redirect URIs in your own app registration decide where a sign-in can return to. To give your copy an id of its own (for example to keep two app registrations apart, or to load two copies side by side), give it its own key. In PowerShell 7, with `$folder` set to the unzipped folder:

```powershell
$folder = "$env:LOCALAPPDATA\SettingLens"
$rsa = [System.Security.Cryptography.RSA]::Create(2048)
$spki = $rsa.ExportSubjectPublicKeyInfo()
$key = [Convert]::ToBase64String($spki)
$hash = [System.Security.Cryptography.SHA256]::HashData($spki)
$id = -join ($hash[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) })
$manifest = Join-Path $folder 'manifest.json'
(Get-Content $manifest -Raw) -replace '"key":\s*"[^"]*"', "`"key`": `"$key`"" | Set-Content $manifest -NoNewline
$key | Set-Content (Join-Path $folder '..\setting-lens-key.txt')
"New id: $id"
"Redirect URI: https://$id.chromiumapp.org/"
```

Then:

1. If the extension is already loaded, remove it in `edge://extensions` (its options are stored under the old id and go with it), then load the folder again with "Load unpacked". The card shows the new id.
2. Add the new redirect URI to your app registration (Setup step 2).
3. After each update, put your key back before clicking "Reload": a new release's `manifest.json` carries the shared key again, and without yours the id switches back.

   ```powershell
   $folder = "$env:LOCALAPPDATA\SettingLens"
   $key = (Get-Content (Join-Path $folder '..\setting-lens-key.txt') -Raw).Trim()
   $manifest = Join-Path $folder 'manifest.json'
   (Get-Content $manifest -Raw) -replace '"key":\s*"[^"]*"', "`"key`": `"$key`"" | Set-Content $manifest -NoNewline
   ```

Only the public key matters for an unpacked load, so the private key needs no keeping.

When you build from source, run `npm run new-key` instead. It writes a new public key to `config/manifest-key.txt` and its id to `config/extension-id.txt` and prints the redirect URI; `npm run build` and `npm run build:release` then use it.

## Setup

The extension uses your own Entra app registration. Nothing runs on a server; the panel talks only to Microsoft Graph and Entra sign-in.

1. In the Entra admin center, open App registrations and create a new registration (single tenant).
2. Add the platform **Single-page application** with the redirect URI `https://<extension id>.chromiumapp.org/`. The options page shows the exact URI for the running extension.
   - Unpacked builds (the precompiled release and `npm run build`) have the fixed id `ocmmcfgghgjollibdcoojhdioebpiobd`, derived from the public key in `config/manifest-key.txt` (the id is in `config/extension-id.txt`). To change it, see [Your own extension id](#your-own-extension-id).
   - Each store and the GitHub build give the extension a different id. Add one redirect URI for each one you use:
     - Chrome Web Store (also when Edge installs from there): `https://laffggcndpfiefkcphfdmndahkibldab.chromiumapp.org/`
     - Microsoft Edge Add-ons: `https://mgdllinncocoihfghcaeaegklackdjhj.chromiumapp.org/`
     - GitHub build: `https://ocmmcfgghgjollibdcoojhdioebpiobd.chromiumapp.org/`
3. Under API permissions, add these Microsoft Graph **delegated** permissions and grant admin consent:
   - `DeviceManagementConfiguration.Read.All`
   - `DeviceManagementManagedDevices.Read.All`
   - `Device.Read.All`
   - `GroupMember.Read.All`
   - `User.Read.All`

   Optional, per section (also delegated and read-only; without them only these sections show "Needs permission"):
   - `DeviceManagementApps.Read.All` for Apps and App protection
   - `DeviceManagementScripts.Read.All` for Scripts and remediations
   - `DeviceManagementServiceConfig.Read.All` for Enrollment

   Grant admin consent for them too, or let users grant them with "Grant access" under Sections in the options page (or in the panel's section) where your tenant allows user consent. Sections you do not want can be turned off there instead; they then need no permission.
4. Do not add secrets or certificates, and leave implicit grant off.
5. Open the extension options, enter the application (client) ID and the directory (tenant) ID or domain, save, and click "Test connection".
6. Optional: to follow device pages in Defender, the Entra admin center or the Azure portal, switch them on under "Device pages" in the options (see [Device pages in Defender and Entra](#device-pages-in-defender-and-entra)). They need no extra Graph permission.
7. To drop the account or switch to another tenant, click "Sign out" under Account in the options. Open panels return to their sign-in screen. For another tenant, enter its IDs, save, and click "Sign in"; the sign-in window asks which account to use.

## Development

```powershell
npm install
npm test
npm run typecheck
npm run build
npm run build:store
npm run build:release
npm run check
```

`npm run check` runs the release scans that tests do not cover: no en or em dashes, no manifest key or dev defaults in `dist/store`, a store manifest description of 132 characters at most, a `dist/release` key that gives the id in `config/extension-id.txt` and no dev defaults there, `config/local.json` not tracked, no old names and no private traces in the public files. GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci`, typecheck, tests, the three builds and the check on every push to `main` and on pull requests.

Extension icons: edit `assets/icons/icon-large.svg` (128 and 48 px) or `icon-small.svg` (32 and 16 px), then run `npm run icons` and commit the PNGs and the website favicon (`docs/favicon.ico` and `docs/favicon.svg`).

`npm run build` writes:
- `dist/extension`: the unpacked extension with the fixed key, not minified, with the `config/local.json` defaults. Load it through `edge://extensions` or `chrome://extensions` (Developer mode, "Load unpacked").

`npm run build:release` writes `dist/release`: the same extension minified, with the fixed key and never with dev defaults. It is what the GitHub Release ships as the `-unpacked.zip`.
- `dist/preview`: the panel rendered from synthetic fixture data, for layout checks without a tenant (`preview.html?w=320&theme=dark&open=all&tab=settings`; `phase=notSupported` and the other screen names show a message screen; `platform=ios`, `macos`, `android` or `linux` shows that platform's fixture device; `tab=assignments` opens the Assignments tab, `open=all` or `open=apps,scripts` loads and opens assignment sections, `state=needsPermission&section=apps` shows a section asking for its permission, `export=html` shows the HTML export of that state instead of the panel (`export=pdf` as "Save as PDF" prints it, `scope=filtered` only the filtered view), `chips=conflicts,errors` presses filter chips, `template=1` picks an invented template (`template=audit` an invented audit template, `only=template` with `export=html` or `export=pdf` just the comparison, `baseline=different`, `notSet` or `manual` its filter), `menu=1` opens the Export menu, `sections=apps,scripts` includes only those optional sections as if the options turned the others off).

For development, put your own app registration in `config/local.json` (git-ignored). The dev build uses it as the options defaults:

```json
{ "clientId": "<application id>", "tenantId": "<tenant id or domain>" }
```

`npm run screenshots` (after `npm run build`) writes the store screenshots in `docs/store-screenshots/` from the preview page with headless Edge or Chrome.

`npm run examples` regenerates the example exports in `docs/examples/`, the whole device and the template comparison, from the fixtures (the PDFs with headless Edge or Chrome; set `BROWSER` to pick one). `SettingLens_CONTOSO-PC02_device-comparison_real-world_example.html` is not generated: it is an export from a real tenant with every name, domain, ID and certificate replaced, and `npm run examples` leaves it alone.

Tests use only synthetic data (`contoso.test`). Never commit tenant data, recorded responses or screenshots of a real tenant.

## Deployment

```powershell
npm run build:store
```

`dist/store` has no fixed key, no defaults and is minified. Zip its contents and upload it to Edge Add-ons and the Chrome Web Store (unlisted is enough). CI uploads the zipped `dist/store` as the `setting-lens-store` build artifact. Pushing a tag `v<version>` (the version in `package.json`) runs `.github/workflows/release.yml`, which builds, runs the tests and the check, and publishes a GitHub Release with `setting-lens-for-intune-<version>-unpacked.zip` (`dist/release`: fixed key, no dev defaults), `setting-lens-for-intune-<version>-store.zip` and that version's CHANGELOG section as notes. The listing text, permission justifications and screenshots are in [docs/store-listing.md](docs/store-listing.md), the privacy policy in [docs/privacy.md](docs/privacy.md) (online at https://settinglens.sastu-insights.com/privacy) and the release notes in [CHANGELOG.md](CHANGELOG.md).

Organizations can force-install the extension through Intune (`ExtensionInstallForcelist`) and push the settings as managed extension settings (the `3rdparty` extension policy). The keys are `clientId`, `tenantId`, `cacheHours`, `backgroundTabs` (admin center links open in background tabs unless it is `false`; users can turn it off in the options page) and `sections` (the optional sections the panel includes, a list of `apps`, `scripts`, `enrollment` and `appProtection`; missing means all four, an empty list none, and the sections left out are hidden completely); the schema is `managed-schema.json`. Values pushed by policy are shown locked in the options page. The Settings Catalog has no setting for an extension's managed settings, so [deploy/intune-remediation](deploy/intune-remediation) has a remediation script pair that writes them for Edge and Chrome.

## Privacy and permissions

- Graph access is read-only: GET calls plus the read-only report and filter status queries.
- Script bodies and script or remediation output are never requested or shown. Remediation results are read from each remediation's own run states, which leave the output out; the per-device remediation call is not used because it always returns the output.
- App protection reads the primary user's app registrations, and Apps reads the primary user's app install states on the device.
- Browser permissions: `sidePanel`, `identity`, `storage`, `scripting`, and host access to `intune.microsoft.com` and `graph.microsoft.com`. Access to `security.microsoft.com`, `entra.microsoft.com` and `portal.azure.com` is optional and asked for only when you switch that portal on under "Device pages"; `scripting` registers the Defender script only then. The Defender script reads one value, the Entra device ID on a device's Overview tab, and the service worker keeps it with the Defender machine id in the browser's session memory until the browser closes. On Entra and Azure portal pages only the address is read. The extension does not change the admin center page. It reads the tab URL to find the device id, and a small content script reads whether the page is in light or dark mode (one class on the page body) so the panel's Auto theme can follow it; it reads nothing else from the page.
- Tokens are held by MSAL in the panel's session storage and are gone when the panel closes. Reopening the panel signs in again without a window while the Entra session is valid. "Sign out" in the options drops the tokens in the options page and in every open panel, and stops sign-in without a window until you sign in again with the account picker. The name of the signed-in account is kept in the extension's local storage for this; the Entra session itself is not ended, so the account still appears in the picker.
- The cache in IndexedDB holds profile settings (refreshed when a profile changes) and the setting category list, separated per tenant. "Refresh" clears it. No tokens are cached.
- Secret setting values are always shown as `***`. In `.mobileconfig` files, keys named like a password, secret or token (but not rules about them, such as a minimum length) and the content of every certificate payload show as `***`; binary data shows as its size. Onboarding packages and deployment keys (activation, license, product and API keys, registration and enrollment tokens) are recognized by the name of the setting and show as `***` in every kind of profile. A key under a name that does not say so stays readable, so look through an export before you share it.
- Profile files (`.mobileconfig`, preference files) are parsed in the panel as plain values and never inserted into the page as markup.
- A pinned reference device is held in the panel's memory only, until it is unpinned or the panel closes. While it is compared, an export holds data from both devices.
- An export holds everything loaded for the device, also what the panel filters out unless "Only what the filters show", "Only the template comparison" or "Only the device comparison" is ticked, including device, user, group and policy names; secrets stay `***` and script bodies are never in it. It is written only to the downloads folder or the clipboard. For "Save as PDF" the report waits in the extension's session storage until the report page reads it, which removes it right away.
- Nothing is sent anywhere except Microsoft Graph and Entra sign-in.

The full privacy policy is in [docs/privacy.md](docs/privacy.md) and online at https://settinglens.sastu-insights.com/privacy.

## Limits of v1

- Windows, iOS/iPadOS, macOS, Android and Linux devices (see Platforms). Other policy types are listed by name, status and assignment.
- Per-setting status: when Intune's per-setting report has no row for a setting (for example a profile that is not applicable to the device, or a `.mobileconfig` key), the setting shows the profile's status with a dashed PROFILE badge. Linux and Apple declarative settings, and Android Settings Catalog profiles (they apply to corporate-owned devices; only a personally owned work profile device was checked), have not been checked on a real device yet.
- Admin center links are verified for Android Enterprise Settings Catalog profiles and the personally owned work profile device restrictions and Wi-Fi templates. Other Android templates, macOS preference files, iOS VPN and macOS software update profiles have no link yet; their names show as text.
- No snapshots. One reference device at a time, of the same platform, and only while the panel is open.
- "Compare with template" is for Windows devices and the templates in your tenant. The STIG audit template is not in the list, and you cannot add a baseline of your own. A setting of an Administrative Templates, legacy or custom profile is compared when the panel shows it together with the Settings Catalog setting, and is "Compare manually" when only its name or OMA-URI matches. If such a profile uses another name, the template's setting shows as "Not set by Intune".
- Enrollment shows what wins now, not what applied when the device enrolled. Enrollment configuration types other than those listed under Enrollment above are not shown.
- Linux has no apps or app protection; its scripts are Settings Catalog script profiles.
- App install states come from the primary user's view of the device: a device without a primary user shows its apps as not reported, and install errors carry no error code.
- Remediation results cost one paged call per remediation that targets the device. Gaps (a remediation Intune reports although its assignments do not target the device) are not detected.
- Checked against fixtures only (not yet on a real device): Windows platform scripts, macOS shell script results, Apple automated enrollment, Windows and Android app protection.
- Assignment items link to the admin center wherever the link form has been checked. These have no link: Windows Hello for Business (its pane has no address of its own), Android device administrator compliance policies (out of support), automated device enrollment profiles whose id starts with `ECV2_`, quality and driver update profiles (no form recorded yet), and the built-in default compliance policy.
- Profile links for built-in Administrative Templates profiles are not verified yet (imported ADMX and Settings Catalog links are).

## License

MIT, see [LICENSE](LICENSE).
