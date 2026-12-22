# Setting Lens for Intune privacy policy

Last updated: 2026-12-21

Setting Lens for Intune is a side panel for Microsoft Edge and Google Chrome that shows the settings and assignments an Intune managed device receives, next to the Intune admin center. This policy describes what the extension reads, where it keeps it and where it sends it.

## Summary

- The extension has no server. The developer receives no data from it: no analytics, no telemetry, no crash reports, no ads.
- It talks only to Microsoft Graph (`graph.microsoft.com`) and Microsoft Entra sign-in (`login.microsoftonline.com`), using the app registration and the account that you or your organization configure.
- Microsoft Graph access is read-only.
- Everything the extension reads stays in your browser, except what you export yourself to your downloads folder or clipboard.

## What the extension reads

- **Intune and Entra data through Microsoft Graph**, with your own delegated, read-only permissions: the device you have open in the admin center, its primary user, the groups used in assignments, configuration and compliance policies, update policies, apps and their install states, scripts and remediations (their settings and run results, never script bodies or script output), enrollment configurations, and app protection and app configuration policies. All calls are GET requests or read-only report and filter status queries; the extension never creates, changes or deletes anything in your tenant.
- **Baseline templates of your tenant**: their list for a Windows device, and the content of a template only after you pick it under "Compare with template". For Microsoft's CIS template the names of all Windows settings in Intune are read too. These are Microsoft's templates and setting names, not your data. The comparison happens in your browser.
- **The address of the admin center tab**, to find the id of the device you have open.
- **Device pages in Defender and Entra, only if you switch them on** under "Device pages" in the options (each asks your browser for access to that site):
  - Microsoft Defender (`security.microsoft.com`): a script reads one value, the Entra device ID next to "Device AAD id" on a device's Overview tab, and the Defender machine id from the page address. It reads nothing else and does not change the page.
  - Microsoft Entra admin center (`entra.microsoft.com`) and Azure portal (`portal.azure.com`): only the page address, which holds the Entra device's object id. No script runs there.
  - The extension then looks up that device in Microsoft Graph by its Entra device ID.
- **The admin center's light or dark mode**: a small content script on `intune.microsoft.com` reads one class on the page body so the panel's Auto theme can follow it. It reads nothing else from the page and does not change the page.

## Where data is kept

- **Sign-in tokens** are held by the Microsoft Authentication Library (MSAL) in the panel's session storage and are gone when the panel closes. Tokens are never written to disk by the extension and never cached elsewhere.
- **The name of the signed-in account** is kept in the extension's local storage, so that "Sign out" can stop silent sign-in until you sign in again. Sign out removes the tokens from every open panel and from the options page.
- **A cache in IndexedDB** holds profile settings and setting definitions (refreshed when a profile changes), the setting category list, the list of baseline templates and the settings of the templates you picked, kept separately per tenant. "Refresh" in the panel clears it. No tokens are cached.
- **Settings** you enter in the options page (application id, tenant id or domain, cache hours, background tabs, the included sections) are kept in the browser's extension sync storage. If you use browser sync, the browser syncs them with your browser account like other extension settings. Settings pushed by your organization's policy are read from managed storage.
- **The panel theme, the panel zoom and the admin center mode** are kept in the extension's local storage.
- **Defender machine ids with their Entra device IDs** (only with Defender device pages on) are kept in the extension's session storage, in memory, until the browser closes.
- **A pinned reference device** (what the panel read for it, as for the open device) is kept in the panel's memory only, until you unpin it or the panel closes. It is never written to storage.
- **A report waiting for "Save as PDF"** is kept in the extension's session storage until the report page reads it, which removes it right away.

## What is sent where

- Requests for the data above go to Microsoft Graph, and sign-in goes to Microsoft Entra ID. Microsoft handles these requests under your organization's agreement with Microsoft.
- Nothing is sent anywhere else.

## Exports

The Export menu writes a report of everything loaded for the device (device, user, group and policy names, settings, assignments and their states), also what the panel's filters hide, unless you tick "Only what the filters show". With "Only the template comparison" ticked it holds only the settings of the picked template, with their values, states, profiles and assignments, and the same device header. A downloaded HTML report of the whole device opens with the search and filters the panel had, but it still holds everything; the search text is in the file too. With "Load ... first" ticked, the assignment sections you have not opened are read from Microsoft Graph before the export, the same reads as opening them. It is written only to your browser's downloads folder or to the clipboard, and only when you choose an export. Secret setting values are always shown as `***`, and script bodies are never part of an export.

While a reference device is compared, the report also holds data from that second device: its name, load time and primary user, and per setting its value, status, profiles and groups. With "Only the device comparison" ticked it holds only the settings of the two devices with their labels.

With a template picked, the report also holds its name and version, a label per setting and the recommended values. For Microsoft's CIS template it holds the number and level of a recommendation, not its title or text.

## Secrets

Secret setting values are always shown as `***`. In `.mobileconfig` files, keys named like a password, secret or token (but not rules about them, such as a minimum length) and the content of every certificate payload show as `***`; binary data shows as its size. Onboarding packages and deployment keys (activation, license, product and API keys, registration and enrollment tokens) are recognized by the name of the setting and show as `***` in every kind of profile. A key under a name that does not say so stays readable, so look through an export before you share it. Secret values are never compared with a template.

## Removing data

Closing the panel drops the sign-in tokens. "Sign out" in the options drops them everywhere and stops silent sign-in. "Refresh" clears the cache. Removing the extension removes all of its storage, including the cache and settings.

## CIS

Microsoft's CIS template is read from your tenant; the extension contains no CIS content. Setting Lens for Intune is an independent project. It is not authorized, sponsored or approved by CIS (the Center for Internet Security).

## Children

The extension is a tool for Intune administrators and is not directed at children.

## Changes

Changes to this policy are recorded in this file and in the [changelog](https://github.com/SasStu/setting-lens-for-intune/blob/main/CHANGELOG.md).

## Contact

Questions about this policy: open an issue in the project's repository, or use the contact details on the extension's store page.
