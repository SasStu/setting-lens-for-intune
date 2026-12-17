# Changelog

All notable changes to Setting Lens for Intune are listed here. Versions follow [Semantic Versioning](https://semver.org/); the extension manifest takes its version from `package.json`.

## 0.12.2 - 2026-12-17

- The outlined toolbar buttons in the panel line up with the filter chips and the search box (4px in from the panel edge, as they are).

## 0.12.1 - 2026-12-17

- The panel zooms with Ctrl (Cmd on a Mac) and plus, minus or 0, or with Ctrl and the mouse wheel, in steps from 80% to 150%. The size is kept per browser, like the theme.
- The Setup steps in the options page and the README list each Graph permission on its own line, the optional ones per section (Apps and App protection, Scripts and remediations, Enrollment) included. A click on a permission name in the options page selects all of it for copying.
- The options page marks Save with a ring and "Unsaved changes" while a change is not saved yet; undoing the change clears the mark.
- Expand all, Collapse all and Export in the panel, and the toolbar buttons of the HTML report, have an outline, so they read as buttons.
- The privacy policy lists the panel zoom with the theme as kept in local storage.

## 0.12.0 - 2026-12-16

### Compare with a reference device

- "Use as reference", a button in the device header, pins the open device once it has fully loaded. When another device is opened, an orange area under the blue bar pins the shown device (in place of an earlier reference), loads the new one and compares them with one click, also while the shown device is still loading (it then waits for it); it is only offered for a device of the same platform. A bar above the header names it with its load time, Reload and Unpin. Open another device of the same platform and "Compare with" picks "Reference device" by itself; a template or None can still be picked, and the pin stays.
- Each setting of the open device is labelled Same, Different, Only on reference, Only on this device or Not compared, with the reference device's value, status, profiles and groups under the row. A status counts only where both devices report a final one. Incomplete data on one device gives Not compared, never Only on; a secret value is never compared.
- Profiles and Assignments entries match by their Intune id and get the same labels. Apps and Scripts and remediations load for the reference device too when they are opened.
- A filter group (All, All differences, Different, Different status, Only on reference, Only on this device, Not compared) combines with the chips and the search. "Different status" holds what differs only in its reported status, so the few settings configured differently stand out under "Different". "All differences" shows every kind of difference at once, without Not compared. The count line notes when the two devices have different primary users.
- All exports carry the labels and name the reference device; "Only the device comparison" in the Export menu limits them to the settings of the two devices, and the HTML report has the same filter group. An example is in docs/examples.
- The comparison filter groups also show in Assignments and Issues while a template or the reference device is compared, with one choice for all three tabs. Profiles, entries and issues are filtered by their own label; a template chip shows a profile when its own value of a setting has that label. Issues says how many issues the filter hides; the counters keep counting everything.
- The reference device stays in the panel's memory until it is unpinned or the panel closes. No new permission, nothing stored.

### Panel

- "Load apps" and "Load scripts" in the device header load those Assignments sections without leaving the tab.

### Fixed

- Feature, quality and driver update profiles that target the device, and their settings, show without "Show not reported". Intune's device report never has a status for them, so until now they only showed with that chip. The profile says that Intune reports no status for its type.

## 0.11.0 - 2026-12-10

### Compare with template

- "Compare with template" in the Settings tab of a Windows device compares what the Intune profiles configure with a baseline template of the tenant: Microsoft's security baselines and Microsoft's CIS template for Windows 11. Each setting of the template is "Same as template", "Different from template" (with the recommended value), "Not set by Intune" or "Compare manually". It is not a compliance result, and there is no score.
- A filter group (All, Different, Not set, Compare manually) combines with the chips and the search. "Not set" also lists the settings no profile sets.
- All exports name the template and version and carry the labels and recommended values; the HTML report has the same filter group. For Microsoft's CIS template they carry number, level and label of a recommendation.
- "Only the template comparison" in the Export menu limits all five exports to the settings of the picked template, set by a profile or not, with the count per label. It leaves out other settings, assignments, issues and counters, and the file name says "template-comparison". Together with "Only what the filters show" the search and filters narrow it.
- The template is read only after you pick it and cached like the rest. No new permission.

### Export

- An export holds everything that is loaded, whatever the panel filters, also settings and assignments no profile reports (marked "Not reported"). "Only what the filters show" in the Export menu limits all five exports to the current view, as before.
- "Load Apps, Scripts and remediations first" in the Export menu loads the sections not opened yet before exporting. It names only the missing ones; a section that needs a permission or fails is named in the report.
- The HTML report has the panel's filter chips. They combine, work together with the search on settings, assignments and issues, and start as they were in the panel. The counters switch the matching chip, and group counts follow the visible rows.
- Printing the HTML report prints what its chips show, and a line in the header names the filter; before, printing cleared it. "Save as PDF" prints everything.
- The search in the HTML report follows the panel's for settings: name, value, profiles and their values. It no longer matches the scope, status or outcome.
- "Copy settings as CSV" of the filtered view shows a conflict between profiles Intune does not report as a conflict while "Show not reported" is on, as the panel does.

### Panel

- The Export menu stays open while data loads in the background and closes with Escape or a click elsewhere. Scrollbars follow a theme chosen in the panel.

## 0.10.0 - 2026-12-04

### Device pages

- The panel can follow device pages in Microsoft Defender, the Microsoft Entra admin center and the Azure portal. Each is off until switched on under "Device pages" in the options, which asks the browser for that site once; an update asks for nothing.
- Defender: an opt-in script reads the Entra device ID on the device's Overview tab; other tabs show "Waiting for Defender" until the Overview tab is open. Entra and Azure portal: the device comes from the page address.
- The panel finds the Intune device by Entra device ID; a device Intune does not manage shows "Not in Intune".
- The device header links to the device in Intune, Entra and Defender ("Open in Defender" when the Defender machine id is known).
- "Open in admin center" is now "Open in Intune" everywhere.

## 0.9.1 - 2026-12-03

### Settings

- A "Multiple profiles" chip shows only the settings that two or more profiles set, whether their values agree or conflict, with the number of such settings. The export names it among the active filters.

## 0.9.0 - 2026-11-30

First release for Microsoft Edge Add-ons and the Chrome Web Store, and on GitHub Releases as a precompiled build for "Load unpacked" with a fixed extension id.

- Named Setting Lens for Intune (was Intune RSOA, and Intune RSOP before that), after what sets it apart: search any setting and see which profiles set it.

### Settings

- Side panel next to the Intune admin center that shows every setting a device gets, rsop.msc style: the effective value, the profiles that set it, how each profile reaches the device (group, user or device, include or exclude, assignment filter), the reported status, conflicts and error codes.
- Settings Catalog and Administrative Templates profiles, sorted like the Settings Catalog picker, with template profiles in their own root.
- Legacy profiles: templates, Custom OMA-URI, older endpoint security templates and security baselines, and Windows update policies.
- Search, filter chips (including Errors), "Show not reported", "Expand all" and "Collapse all".
- Issues tab with conflicts, errors, settings that are not reported, resolution gaps and incomplete data.

### Platforms

- Windows, including Endpoint Privilege Management settings.
- iOS/iPadOS and macOS: Settings Catalog (including Apple declarative settings), legacy templates, custom `.mobileconfig` profiles read per payload, and macOS preference files.
- Android: Settings Catalog (Android Enterprise), legacy templates and Custom OMA-URI.
- Linux: Settings Catalog, including custom configuration script profiles (run settings and size only, never the script body).
- Devices with any other OS show a "Not supported" message that names the OS.

### Assignments

- Assignments tab with every assignment that reaches the device, in sections: Configuration, Compliance (including the built-in default compliance policy and per-setting compliance state), Updates, Apps (install state, dependencies and supersedence), Scripts and remediations (Windows platform scripts and remediations, macOS shell scripts and custom attributes, Linux script profiles), Enrollment (restrictions, device limits, enrollment status pages, Windows Hello, Autopilot, Apple enrollment types and automated device enrollment) and App protection (app protection and app configuration policies).
- Sections that need an optional permission show "Needs permission" with "Grant access"; a failed section shows its error and "Retry" without affecting the others.
- Sections in the options page: include or turn off Apps, App protection, Scripts and remediations, and Enrollment (a turned-off section is hidden completely, and exports name it), see whether each permission is granted, and grant the missing ones in one consent window.
- Compliance, app protection, app configuration, enrollment status page and Autopilot settings also show in the Settings tab, in their own roots, never compared as conflicts.
- "Open in admin center" links wherever the link form has been checked.

### Export

- Export menu: "Download HTML" (standalone page, light and dark, no scripts), "Download Markdown", "Save as PDF" (through the browser's print dialog), "Copy as Markdown" and "Copy settings as CSV".
- Reports hold what the panel shows, with the active filters; secrets stay `***`.

### Sign-in, settings and privacy

- Uses your own Entra app registration with delegated, read-only Microsoft Graph permissions; nothing runs on a server.
- Options page with "Test connection", "Sign in" and "Sign out"; sign out drops the tokens in every open panel and stops silent sign-in until you sign in again.
- Managed extension settings (`clientId`, `tenantId`, `cacheHours`, `backgroundTabs`, `sections`) for deployment through Intune, shown locked in the options page.
- Theme button (Auto, Dark, Light); Auto follows the admin center's light or dark mode.
- Tokens only in session storage; a per-tenant IndexedDB cache that "Refresh" clears. See [docs/privacy.md](docs/privacy.md).
