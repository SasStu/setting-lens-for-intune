# Setting Lens for Intune

Search any Intune setting on a device and see which profiles set it, plus every assignment the device gets. A side panel for Microsoft Edge and Google Chrome, next to the Intune admin center, with read-only Microsoft Graph access.

From version 0.10, the panel can also open a device from its page in Microsoft Defender, the Microsoft Entra admin center or the Azure portal. Each portal is opt-in in the options, and the device header links to the device in Intune, Entra and Defender.

From version 0.11, "Compare with template" shows which settings of a Microsoft security baseline from your tenant your profiles set the same, set differently or do not set on a Windows device. It is not a compliance result. An export holds everything loaded for the device, only what the filters show, or only the template comparison.

From version 0.12, "Use as reference" pins one device, and every other device of the same platform you open is compared with it: each setting shows Same, Different, Different status, Only on reference, Only on this device or Not compared, with the reference device's value. It is not a compliance result either, and the reference device stays in the panel's memory only until you unpin it or close the panel.

![Settings tab: a setting search with the profiles that set it](store-screenshots/01-settings.png)

![Assignments tab: every assignment the device gets](store-screenshots/03-assignments.png)

## Get it

- [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/setting-lens-for-intune/mgdllinncocoihfghcaeaegklackdjhj){:target="_blank" rel="noopener"}, for Microsoft Edge
- [Chrome Web Store](https://chromewebstore.google.com/detail/setting-lens-for-intune/laffggcndpfiefkcphfdmndahkibldab){:target="_blank" rel="noopener"}, for Google Chrome (Microsoft Edge can install it from there too)
- [GitHub Releases](https://github.com/SasStu/setting-lens-for-intune/releases/latest): when you can't install from a store, the precompiled build for "Load unpacked" in Edge or Chrome ([how to install it](https://github.com/SasStu/setting-lens-for-intune#install))

## Set up

1. Create a single-tenant app registration in Entra with the platform **Single-page application** and the redirect URI that the extension's options page shows.
2. Add the read-only, delegated Microsoft Graph permissions listed in the [README](https://github.com/SasStu/setting-lens-for-intune#setup) and grant admin consent.
3. Open the extension's options, enter the client id and tenant id, and select "Test connection".
4. Optional, from version 0.10: under **Device pages** in the options, switch on Microsoft Defender, Microsoft Entra admin center or Azure portal. The browser asks once for access to that site; your organization can't switch it on for you.

## Example exports

What an export of the synthetic Contoso test device looks like. It holds everything loaded for the device:

- [HTML](examples/SettingLens_CONTOSO-PC-001_example.html){:target="_blank" rel="noopener"}: the whole device as one page with the panel's filter chips, search, folding and dark mode
- [PDF](examples/SettingLens_CONTOSO-PC-001_example.pdf){:target="_blank" rel="noopener"}
- [Markdown](https://github.com/SasStu/setting-lens-for-intune/blob/main/docs/examples/SettingLens_CONTOSO-PC-001_example.md){:target="_blank" rel="noopener"}, shown on GitHub, which renders the tables

From version 0.11, "Only the template comparison" exports just the settings of the template you compare with. Here the same test device, with two more made-up profiles, is compared with a made-up template. Its recommended values are not advice:

- [HTML](examples/SettingLens_CONTOSO-PC-001_template-comparison_example.html){:target="_blank" rel="noopener"}: every setting of the template with its label, and filter chips for "Different", "Not set" and "Compare manually"
- [PDF](examples/SettingLens_CONTOSO-PC-001_template-comparison_example.pdf){:target="_blank" rel="noopener"}
- [Markdown](https://github.com/SasStu/setting-lens-for-intune/blob/main/docs/examples/SettingLens_CONTOSO-PC-001_template-comparison_example.md){:target="_blank" rel="noopener"}, shown on GitHub

From version 0.12, "Only the device comparison" exports just the settings of two devices you compare. Here a made-up CONTOSO-PC-002 is compared with the test device as the reference device CONTOSO-PC-001:

- [HTML](examples/SettingLens_CONTOSO-PC-002_device-comparison_example.html){:target="_blank" rel="noopener"}: every setting of both devices with its label, and filter chips for "All differences", "Different", "Different status", "Only on reference", "Only on this device" and "Not compared"
- [PDF](examples/SettingLens_CONTOSO-PC-002_device-comparison_example.pdf){:target="_blank" rel="noopener"}
- [Markdown](https://github.com/SasStu/setting-lens-for-intune/blob/main/docs/examples/SettingLens_CONTOSO-PC-002_device-comparison_example.md){:target="_blank" rel="noopener"}, shown on GitHub

The same kind of export from a real tenant, with every name replaced: devices, user, profiles, groups, filters, domains, IDs and certificates. The settings, values, statuses and labels are as the extension exported them. Most settings here differ only in their reported status, and "Different status" keeps them apart from the three that are configured differently:

- [HTML](examples/SettingLens_CONTOSO-PC02_device-comparison_real-world_example.html){:target="_blank" rel="noopener"}: about 1,400 settings of two Windows devices with 82 profiles, with the same filter chips

## More

- [README on GitHub](https://github.com/SasStu/setting-lens-for-intune#readme): what the panel shows, setup, permissions and limits
- [Privacy policy](privacy.md)
- [Graph notes](graph-notes.md): the Microsoft Graph and admin center behaviour the extension relies on

Setting Lens for Intune is an independent project and is not affiliated with or endorsed by Microsoft.
