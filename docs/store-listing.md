# Store listing: Edge Add-ons and Chrome Web Store

Text to paste into the store dashboards for version 0.12.3. Upload `dist/store` (from `npm run build:store`) as a zip of its contents. Screenshots (1280x800, the size both stores accept) are in `docs/store-screenshots/`, with the two promotional tiles: `promo-small-440x280.png` (small promotional tile, 440x280) and `promo-large-1400x560.png` (marquee or large promotional tile, 1400x560). They show only the synthetic `contoso.test` data of the preview page; regenerate them with `npm run build` and then `npm run screenshots`, which writes the tiles too (headless Edge or Chrome; set `BROWSER` to pick one). The Chrome Web Store takes at most five screenshots, so leave one out there (for example `04-platforms.png`); Edge Add-ons takes all six. Never take store images from a real tenant.

## Name

Setting Lens for Intune

The toolbar button and short name are "Setting Lens". "for Intune" only says what the extension works with (Microsoft trademark rules).

## Category

- Chrome Web Store: Developer Tools (alternative: Productivity / Tools)
- Edge Add-ons: Developer tools

## Short description

Chrome Web Store summary and Edge short description. Same text as the manifest description (109 characters; the stores allow 132 at most, and `npm run check` enforces it):

> Search any Intune setting on a device and see which profiles set it, plus every assignment the device gets.

## Long description

Which profile sets this? Setting Lens for Intune answers it for any device. Open a device in the Microsoft Intune admin center, type part of a setting name in the side panel, and see the setting's effective value on that device and every profile that sets it: each profile's value, its reported status and how it reaches the device (group, user or device, include or exclude, assignment filter). When two profiles disagree, the conflict is marked in red with both values.

It is a resultant set of settings and assignments, like rsop.msc for Intune: every setting the device gets and every assignment that reaches it, in one place.

Settings
- Every setting from Settings Catalog, Administrative Templates and legacy profiles, searchable and sorted like the Settings Catalog picker.
- For each setting: the effective value, the profiles that set it, how each profile reaches the device, the reported status and error codes.
- Conflicts between profiles are shown in red with both sources and their values.
- An Issues tab collects conflicts, errors, settings that are not reported and profiles that Intune reports although their assignments do not target the device.

Compare with template (Windows)
- Pick a Microsoft security baseline from your tenant and see which settings your profiles set the same, set differently or do not set, with the recommended value. It compares what Intune configures and is not a compliance result.

Compare with a reference device
- Pin one device as the reference and open another: each setting shows Same, Different, Different status, Only on reference, Only on this device or Not compared, with the reference device's value. It compares what Intune configures and reports and is not a compliance result.

Assignments
- Configuration profiles, compliance policies with their state, update policies, apps with their install state, scripts and remediations with their last result, enrollment configurations (with the winner by priority) and app protection and app configuration policies.
- "Open in Intune" links for each item where available.

Device pages (optional)
- Switch on Microsoft Defender, the Microsoft Entra admin center or the Azure portal in the options, and the panel also follows device pages there. The device header links to the device in Intune, Entra and Defender.

Platforms
- Windows, iOS/iPadOS, macOS, Android and Linux.

Export
- Download the device report as HTML or Markdown, save it as PDF, or copy it as Markdown or the settings as CSV.
- An export holds everything loaded, only what the filters show, or only the template or device comparison. It can load the sections you have not opened first.
- The HTML report has the panel's search and filter chips.

Privacy and security
- Read-only: the extension only reads from Microsoft Graph and never changes anything in your tenant.
- No server, no analytics, no telemetry. It talks only to Microsoft Graph and Microsoft Entra sign-in.
- Uses your own Entra app registration with delegated, read-only permissions. Sign-in tokens live in session storage and are gone when the panel closes.
- Secret setting values, onboarding packages and deployment keys are masked; script bodies and script output are never read.

Setup
Create a single-tenant app registration in Entra with the redirect URI shown in the extension's options page and the read-only Microsoft Graph delegated permissions listed in the documentation, then enter the application id and tenant id in the options page. Organizations can deploy the extension and its settings through Intune as managed extension settings.

Setting Lens for Intune is an independent project and is not affiliated with or endorsed by Microsoft.

## Single purpose (Chrome Web Store)

Show the settings and assignments that a Microsoft Intune managed device receives, read from Microsoft Graph, in a side panel next to the Intune admin center.

## Permission justifications

In the Chrome Web Store, the host entries below go into the single host permission field as the paragraph under the next heading.

- `sidePanel`: The extension's whole interface is a side panel that opens next to the Intune admin center and shows the device that is open there.
- `identity`: Used for `chrome.identity.launchWebAuthFlow` to sign the user in to Microsoft Entra ID with their own app registration (authorization code flow with PKCE), and `getRedirectURL` to show the redirect URI the admin must register. No Google or Microsoft account data is sent anywhere other than Microsoft Entra ID and Microsoft Graph.
- `storage`: Keeps the options (application id, tenant id, cache hours, background tabs, included sections) in sync storage, reads settings an organization pushes through managed storage, keeps the theme, the panel zoom and the signed-in account name in local storage so "Sign out" can stop silent sign-in, and hands a report to the "Save as PDF" page through session storage, which deletes it once read.
- `scripting`: Registers the Defender content script only after the user switches on Defender device pages in the options, and removes it when they switch it off. No script is injected otherwise.
- `https://intune.microsoft.com/*`: The panel reads the address of the admin center tab to find the id of the device that is open. A content script on this host reads only whether the page is in light or dark mode (one class on the body) so the panel's Auto theme can follow it. It does not read page content and does not change the page.
- `https://graph.microsoft.com/*`: All data comes from Microsoft Graph with read-only delegated permissions (GET requests and read-only report and filter status queries): the device, its user and groups, policies, Microsoft's baseline templates, apps, scripts, enrollment and app protection configuration. The access token is sent only to graph.microsoft.com.
- `https://security.microsoft.com/*` (optional, asked for at runtime): Only after the user switches on Defender device pages. A content script reads one value on a Defender device page, the Entra device ID next to "Device AAD id", so the panel can find the same device in Intune. It reads nothing else and does not change the page.
- `https://entra.microsoft.com/*` (optional, asked for at runtime): Only after the user switches on Entra device pages. The panel reads the address of the tab to find the Entra device that is open. No script runs on this host.
- `https://portal.azure.com/*` (optional, asked for at runtime): Only after the user switches on Azure portal device pages. The panel reads the address of the tab to find the Entra device that is open. No script runs on this host.

## Host permission justification (Chrome Web Store, 1000 characters at most)

intune.microsoft.com: the panel reads the tab address to find the device that is open; a content script reads only whether the page is in light or dark mode, for the Auto theme. graph.microsoft.com: all data comes from Microsoft Graph with read-only delegated permissions, and the access token is sent only there. Optional, requested at runtime only after the user switches them on in the options: security.microsoft.com, where a content script reads one value on a Defender device page (the Entra device ID next to "Device AAD id") to find the same device in Intune; entra.microsoft.com and portal.azure.com, where the panel reads only the tab address to find the Entra device that is open, with no script. The extension never changes these pages and reads nothing else on them.

## Remote code

No. All code is in the package. The extension loads no remote scripts and does not use `eval`.

## Data usage (Chrome Web Store privacy practices)

The developer collects no user data: the extension has no server, and nothing is sent anywhere except Microsoft Graph and Microsoft Entra sign-in under the user's own account. What the extension handles in the browser:

- Authentication information: Entra sign-in tokens, held in session storage only for the lifetime of the panel.
- Personally identifiable information: device, user and group names read from Microsoft Graph and shown in the panel. Not stored except in the per-tenant policy cache (profile settings and setting definitions) and in exports the user saves.
- Website content (only with Defender device pages switched on): the Entra device ID shown on a Defender device page, kept with the Defender machine id in session storage until the browser closes, and used only to look up the same device in Microsoft Graph.

Certify on the dashboard:
- Data is not sold or transferred to third parties outside the approved use cases.
- Data is not used or transferred for purposes unrelated to the single purpose.
- Data is not used or transferred to determine creditworthiness or for lending.

Whether the dashboard checkboxes for "Authentication information" and "Personally identifiable information" must be ticked depends on how the store reads "collect" for data that never leaves the browser except to the service the user signs in to; the conservative choice is to tick both and describe them as above.

## Privacy policy URL

The privacy policy address is `https://settinglens.sastu-insights.com/privacy` (GitHub Pages with a custom domain, from [privacy.md](privacy.md)). The stores need a public URL.

## Visibility

Unlisted is enough for organizations that force-install the extension through Intune (`ExtensionInstallForcelist`); public listing is optional.

## Test notes for reviewers

The extension needs an Intune tenant and an Entra app registration to show data, so reviewers cannot sign in without one. Suggested note:

> This extension is for Microsoft Intune administrators. It needs the reviewer's own Entra app registration (single-page application, redirect URI shown on the options page) and an Intune tenant with at least one managed device. Without them the panel shows its setup and sign-in screens. All Microsoft Graph access is read-only. Screenshots use synthetic data.
