# Changelog

All notable changes to Setting Lens for Intune are listed here. Versions follow [Semantic Versioning](https://semver.org/); the extension manifest takes its version from `package.json`.

## 0.12.3 - 2026-12-22

- Assignment resolution follows Intune's filter mode order when several assignments reach a device. An exclude filter that matches now keeps the profile or app off the device ("Filtered out") even next to an assignment without a filter or with a matching include filter; before, the panel said "Applies". An exclude filter with an unknown result makes it "Uncertain".
- Apps: the intent is decided first, by Microsoft's table for conflicting intents through user and device groups, and only the filters of the winning intent count. A user Available now wins over a device Uninstall, and a Required assignment that is filtered out no longer shows as Uninstall. "Available without enrollment" is named as such.
- Assignments whose filter Intune overrules are marked "Check filters", for profiles, apps, compliance policies and scripts: an include filter that does not match but is ignored because an assignment without a filter (or with an exclude filter) also reaches the device, and an assignment the matching exclude filter of another one blocks. The opened row says which assignment and why, Issues lists them under "Filters to check", a "Check filters" counter shows at the top as soon as there are any (for apps, once Apps is loaded), and the exports have all of it. Marked rows show even when Intune reports no status for them. An overruled filter is marked also when Intune did not evaluate it. Several include filters that add up are not marked.
- Apps assigned as Required and Available name the intent of each assignment. When both reach the device through its user, Intune evaluates their filters together: an app can install although its Required filter leaves the device out, and that is marked "Check filters". When Required goes to devices and Available to users, each filter decides only its own assignment: such an app shows as Available only, and the opened row says why it is not Required.
- "Load apps" and "Load scripts" can be clicked while the device is still loading, also on the loading screen. They then read "Apps queued" or "Scripts queued" and load as soon as the profiles are done; a second click takes them out again. Before, a click during that time did nothing.
- A profile clicked in Issues always opens in Assignments and scrolls into view. Before, a profile that was already open there closed instead. For profiles and apps, a search or the Errors chip in Assignments no longer hides the entry.
- Lists in template profiles that add up and name an app or bundle, such as the privacy access controls of a macOS Device restrictions profile, are matched by that name instead of their place in the list. Entries for different apps in two profiles ("Privacy access controls 1" in both) were shown as a conflict; now each shows under its own name ("Privacy access controls (com.contoso.agent)"), and only the same app set differently is a conflict.
- Apple payloads that a device holds several of, following Apple's device management reference, are kept per profile and no longer show as a conflict: system and kernel extension policies (and the macOS Extensions template), single sign-on extensions, associated domains, AirPrint, relays, content filters, managed login items and LDAP, CalDAV, CardDAV, subscribed calendar, Google and other accounts. AirPrint printers in a Device features profile are matched by address, a single sign-on extension by its extension id.
- The macOS firewall is compared across profiles. Apple merges several firewall payloads into the most restrictive settings, so different values are no conflict: a switch that is on wins, and a blocked app wins over an allowed one. Custom firewall profiles were kept per profile and their values shown as "***", like a certificate; their apps are now matched by bundle id.
- Comparing two devices: Apple settings that are kept per profile are now paired when the two devices get them from different profiles. Before, the same single sign-on, privacy access, notification, login item, content filter or Defender exclusion showed as "Only on reference" and as "Only on this device" at once; now it is "Same, set by another profile", or "Different" when the value differs. They are paired by app, service or extension, and list entries without such a name only when their content is the same. The conflict check is unchanged.
- The CSV of a device comparison has a new column "Profiles on reference". When both devices have the same name, as iPhones often do, the panel and the exports add the serial number of the reference device to its name.
- CSV exports, and the reference side of a comparison, name the values of a conflict in the order of the profiles ("Conflict: 0 | 10") instead of only "Conflict".
- Settings Catalog lists of free keys and values, such as the extension data of single sign-on, name each type and value by its key: "Type (device_registration) > Value".
- Settings for which the Intune portal shows a grey dot without a text read "No status in Intune (8)" instead of "Unknown(8)".
- The Status column of the CSV export uses the same words as the panel and the column "Status on reference", for example "Not reported" instead of "NotReported".
- Onboarding packages and deployment keys show as `***` in the panel and in every export, in all kinds of profiles: the Microsoft Defender onboarding package, activation, license, product and API keys, and registration and enrollment tokens. So do lists of secrets in `.mobileconfig` files and app settings whose name says password, secret or token. Before, they were readable, because Intune does not mark them as secret; an export made with an earlier version may still hold them. Two profiles with different hidden keys still show as a conflict. Placeholders such as `{{DEVICEREGISTRATION}}` stay readable.
- Rules about passwords are readable: "Password required", "Password minimum length", "Password required type" and the like showed as `***` in templates, compliance policies, endpoint security profiles and `.mobileconfig` files, only because of their name. They are now compared between devices too, and different values in two profiles show as a conflict. Passwords themselves stay hidden, also when they are only digits.
- Microsoft Defender Antivirus exclusions (paths, extensions and processes) from several endpoint security Antivirus policies are no conflict any more: Intune merges them, so the panel shows the combined list, with each policy's own entries below, and the outcome "Merged". For other profile types, which Microsoft's documentation does not name, the lists count as merged when Intune reports the setting as succeeded in every profile; otherwise they stay a conflict. Comparing two devices ignores the order of the entries.
- Managed preferences in custom macOS profiles (`com.apple.ManagedClient.preferences`) show under each app domain they set, like a payload of that type. The same app settings in the two formats are now compared, between profiles and between devices; before, they showed as "Only on reference" and "Only on this device" at once, and two unrelated profiles shared an empty "Duplicate" row.
- Declarative software update settings from several profiles are one setting each and no longer listed once per profile. Different values show the one that counts by Apple's rules, such as the longest deferral, with the outcome "Merged".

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
