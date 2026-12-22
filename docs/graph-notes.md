# Graph notes

Microsoft Graph beta and Intune admin center behaviour that Setting Lens for Intune relies on, found by checking real tenants with read-only calls and by opening pages in the admin center. Graph beta changes without notice, so treat each note as "true when written". Code comments point here by section anchor. Ids, names and values below are placeholders.

## Device page addresses

Device pages are hash routes on `https://intune.microsoft.com/`. Two forms open a managed device:

| Form | Hash | Where it comes from |
|---|---|---|
| Current | `#view/Microsoft_Intune_ManagedDevices/ManagedDeviceMenu.MenuView/~/<section>/managedDeviceId/<guid>` | Clicking a device in "Windows devices" or "All devices" |
| Legacy | `#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/<section>/mdmDeviceId/<guid>` | Old links and bookmarks; still opens the device and the address stays in this form |

- `<section>` follows the device menu (`overview`, `deviceConfiguration`, and so on); the device id stays in the address on every section.
- `<guid>` is the Intune managed device id (`managedDevices/{id}`) in both forms.
- Matching rule: `/(?:managedDeviceId|mdmDeviceId)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i` on the hash.
- The extension opens devices with the current form and the `overview` section.

Navigation:
- In-portal navigation (list to device, device to device) uses `history.pushState`. No `hashchange` fires; `popstate` and `hashchange` fire only for direct hash assignment or back and forward.
- `chrome.tabs.onUpdated` (`changeInfo.url`) sees every pushState change, so the panel's own listener is enough; no message from the service worker is needed.
- The portal changes the address many times while loading a page, so address handling is debounced and acts only when the device id changes.
- Portal content runs in sandboxed iframes (`sandbox-*.reactblade.portal.azure.net`), and the portal's Graph calls come from there. The extension never injects into or reads from the portal's content.

## Defender and Entra device pages

Checked 2026-12-04 (structure only, ids replaced with `<id>`).

Defender (`https://security.microsoft.com/`):
- A device page is `/machines/v2/<id>/<tab>` (older links: `/machines/<id>/<tab>`). `<id>` is the Defender machine id, 40 hex characters; no managedDevice property holds it.
- The device details are label and value pairs with generated CSS classes. The label `Device AAD id` is followed by the element with the Entra device id. The same list also holds the `Hardware UUID`, another GUID, so only the value right after the label is taken.
- The id is only on the **Overview** tab; other device tabs do not have it, and a collapsed details section is removed from the page. The section name differs by device kind ("VM details" for a VM), so the label is matched, not the section.
- Defender is a single-page app: going from the device inventory to a device does not load a new document, so the opt-in script matches the whole site and acts only on device pages.

Entra device blade:
- Entra admin center > Devices > All devices > a device opens `https://entra.microsoft.com/#view/Microsoft_AAD_Devices/DeviceDetailsMenuBlade/~/Properties/objectId/<id>/deviceId/`. The object id (the Entra device object's `id`) is always there; `deviceId` was empty. The blade runs in iframes, so only the address is read.
- Expected, not checked yet: the same blade on `portal.azure.com` (Microsoft Entra ID > Devices) and opened from `intune.microsoft.com`. Both hosts are matched with the same rule.

Graph lookups:
- `GET /deviceManagement/managedDevices?$filter=azureADDeviceId eq '<id>'&$select=id,lastSyncDateTime`: 200 with the matching managed device, on beta and v1.0 (checked live). A device enrolled again can have several records; the most recent `lastSyncDateTime` wins.
- `GET /devices/<object id>?$select=deviceId` (Entra blade to Entra device id) and `GET /devices(deviceId='<id>')?$select=id` (for the "Open in Entra" link): documented, not called in the live check (the test app has no `Device.Read.All`). The alternate key form is the one the device load already uses for `transitiveMemberOf`, with the same `Device.Read.All`.

## Sign-in from a side panel

Behaviour in Microsoft Edge and Google Chrome is the same.

- App registration: platform **Single-page application**, redirect URI `https://<extension id>.chromiumapp.org/` (`chrome.identity.getRedirectURL()` gives the same form in Edge and Chrome).
- Interactive sign-in: MSAL `loginRedirect` with `onRedirectNavigate` returning false, the address handed to `chrome.identity.launchWebAuthFlow({ interactive: true })`, and the response passed to `handleRedirectPromise({ hash, navigateToLoginRequestUrl: false })`. Response mode is fragment with an auth code.
- Token redemption from the extension page (origin `chrome-extension://...`) against an SPA registration works without a cross-origin error and without a host permission for `login.microsoftonline.com`.
- `acquireTokenSilent` with `CacheLookupPolicy.RefreshToken` gets a new token without UI.
- `prompt=none` through `launchWebAuthFlow({ interactive: false })` gets a new code and token without any window.
- Reopening the panel: `sessionStorage` is per panel instance, so MSAL starts with no cached account. The panel goes straight to `prompt=none`; the "Sign in" button is only needed for an expired Entra session or missing consent.
- Graph needs a host permission for `graph.microsoft.com` only.

## Settings Catalog order and categories

The admin center's "Add settings" picker:
- "Browse by category" lists the root categories sorted by display name, case-insensitive (`BitLocker` before `BITS`).
- Some roots have subcategories (Administrative Templates, Microsoft Edge, the Office apps, and others); children are sorted the same way.
- Settings in a category are sorted by display name. Child settings sit under their parent setting, not as separate rows.

Graph:
- `GET /deviceManagement/configurationCategories?$filter=platforms has 'windows10' and technologies has 'mdm' and parentCategoryId eq '00000000-0000-0000-0000-000000000000'` returns the picker's root categories.
- Roots have `parentCategoryId` set to the empty GUID; `rootCategoryId` points to the root at every level.
- Results come back ordered by id, not by name, so the extension sorts by `displayName` (case-insensitive) at each level.
- `platforms` and `technologies` are comma lists. Paging a filtered list needs the `$skiptoken` link; a filtered page may be empty while more pages follow.

Category filters per platform:

| Platform | Filter | Notes |
|---|---|---|
| Windows | `platforms has 'windows10' and technologies has 'mdm'` | |
| iOS, macOS | `platforms has 'iOS'` (or `'macOS'`) `and (technologies has 'mdm' or technologies has 'appleRemoteManagement')` | Declarative categories carry `appleRemoteManagement` only; shared Apple categories carry `platforms` `iOS,macOS`. |
| Android | `platforms has 'androidEnterprise' and technologies has 'android'` | Some categories carry `androidEnterprise,aosp`. |
| Linux | `platforms has 'linux' and technologies has 'linuxMdm'` | Returns nothing, also with `technologies eq 'linuxMdm'`, although the category "Linux Custom Configuration" exists and answers `GET configurationCategories/<id>`. Categories a filter misses are read one by one. `platforms has 'linux'` alone returns Defender (`microsoftSense`) categories only. |

The Settings Catalog has its own root called **Administrative Templates** (ADMX-backed Windows settings), so the branch for template profiles (`groupPolicyConfigurations`) is named **Administrative Templates (template profiles)** and sorts after the Catalog roots.

## Reports and per-setting status

Report responses:
- `POST reports/getConfigurationPoliciesReportForDevice` and `POST reports/getConfigurationSettingsReport` answer with content type `text/plain`; `POST reports/getGroupPolicySettingsDeviceSettingsReport` with `application/octet-stream`. All three bodies are the usual Schema and Values JSON, so responses are read with `response.text()` and `JSON.parse`, never by content type.
- Reports page with `skip` and `top` (`TotalRowCount` tells how many rows there are). Columns may come back in another order than requested, and extra `_loc` columns come with their base columns.

Device report (`getConfigurationPoliciesReportForDevice`):
- Answers 400 without a `PolicyBaseTypeName` clause. The portal sends four base types, and no other appears on any platform: `Microsoft.Management.Services.Api.DeviceConfiguration` (Custom and legacy templates), `DeviceManagementConfigurationPolicy` (Settings Catalog), `DeviceConfigurationAdmxPolicy` (Administrative Templates), `Microsoft.Management.Services.Api.DeviceManagementIntent` (endpoint security intents).
- Columns: `IntuneDeviceId, PolicyBaseTypeName, PolicyId, PolicyStatus, UPN, UserId, PspdpuLastModifiedTimeUtc, PolicyName, UnifiedPolicyType`.
- `UnifiedPolicyType` values seen on iOS: `Custom`, `DeviceFeatures`, `DeviceRestrictions`, `Email`, `ScepCertificate`, `SettingsCatalog`, `TrustedCertificate`.
- The report may spell a policy id in other case than the profile lists, so policy ids compare without case.
- Feature, quality and driver update policies have no row (no base type covers them), so their settings show as Not reported.

Per-setting reports:

| Kind | Report | Select |
|---|---|---|
| Settings Catalog | `getConfigurationSettingsReport` | `SettingName, SettingStatus, ErrorCode, SettingId, SettingInstanceId`; an unknown column answers 400 |
| Administrative Templates | `getGroupPolicySettingsDeviceSettingsReport` | `SettingName, SettingStatus, ErrorCode, SettingId`; answers 500 without a select |
| Custom and legacy templates | `getConfigurationSettingNoncomplianceReport` (the portal's "Profile Settings" blade) | `SettingName, SettingStatus, ErrorCode, SettingInstanceId, SettingInstancePath` |
| Endpoint security intents | `getDeviceManagementIntentSettingsReport` (the portal's "Policy Settings" blade) | `SettingName, SettingStatus, ErrorCode, SettingInstanceId, LocalizedSettingName`, with `search: ""` |

- The legacy and intent reports filter on `(PolicyId eq '<id>') and (DeviceId eq '<id>') and (UserId eq '<id>')`. `UserId` is the one on the profile's row in the device report (a device row has the zero GUID); another user's id returns no rows.
- How a row names its setting: Custom rows have `SettingName` set to the profile type and `SettingInstancePath` `root\ccm\cimodels:CustomConfiguration.Key='<OMA-URI>',Type=<n>`, with the OMA-URI as entered. Legacy template rows name `<ODataTypeInPascalCase>.<PropertyInPascalCase>Backing` with the CSP path in `SettingInstancePath`. Intent rows name the setting's `definitionId` without its `deviceConfiguration--` prefix, with the display name in `LocalizedSettingName_loc`. An iOS device features row named `IOSDeviceFeaturesConfiguration.IOSSingleSignOnExtension.UnderlyingType` with `SettingInstancePath` `<policyId>/Type`.
- Intents report only some settings: a setting set to `false` or left at `"notConfigured"` may have no row.
- Intune reports per-setting status only for a profile's top-level setting (for example "Attack Surface Reduction Rules", not each rule), so nested settings take their top-level setting's status.
- Some profiles report for the device but have no per-setting rows (Windows Firewall Rules, Wi-Fi templates); their settings take the profile status.
- Some results come under names that are not one of the profile's settings (Tamper Protection from a Defender security experience profile is reported as "Tamper Protection Blob"); the extension lists them as unmatched results.
- Per-setting reports answer for Windows, iOS, macOS Catalog profiles and Android templates. Linux per-setting status has not been seen yet.
- `managedDevices/{id}/deviceConfigurationStates` answers 429, also when filtered to one profile, so it is not used.

Status integers (`PolicyStatus`, `SettingStatus`, the same in every report): `1` Not applicable, `2` Succeeded, `5` Error. Empty means not reported. `8` was seen on macOS Settings Catalog settings. The portal shows a grey dot without a text for it, the report has no `SettingStatus_loc` column, and Microsoft does not document it, so the panel reads "No status in Intune (8)".

## Merged antivirus exclusions

Microsoft documents a policy merge for three settings, `Defender/ExcludedPaths`, `Defender/ExcludedExtensions` and `Defender/ExcludedProcesses`: the lists of "Microsoft Defender Antivirus" and "Microsoft Defender Antivirus exclusions" policies become one superset ([Antivirus policy](https://learn.microsoft.com/en-us/intune/intune-service/protect/endpoint-security-antivirus-policy), "Policy merge for settings"). Both are `configurationPolicies` with `templateReference.templateFamily` `endpointSecurityAntivirus`. Nothing in the setting definition marks the merge, and the page does not say whether plain Settings Catalog, baseline or Custom OMA-URI profiles take part. For those the extension uses the per-setting report: two different lists that both succeeded were both applied. That is a conclusion, not documented behaviour, and was not checked on a device.

## Combined software update settings

The Settings Catalog group `softwareupdate_softwareupdate` is Apple's declaration `com.apple.configuration.softwareupdate.settings`, which Apple marks as `apply: combined`: the device combines the declarations of several profiles key by key. The rule per key is `combinetype` in [Apple's schema](https://github.com/apple/device-management/blob/release/declarative/declarations/configurations/softwareupdate.settings.yaml).

- `softwareupdate_deferrals_*`: `number-max`, the longest deferral.
- `softwareupdate_automaticactions_*` and `softwareupdate_recommendedcadence`: `enum-last`, the value that comes last in Apple's list (Allowed, AlwaysOn, AlwaysOff; All, Oldest, Newest).
- `softwareupdate_notifications`, `softwareupdate_allowstandarduserosupdates` and `softwareupdate_rapidsecurityresponse_*`: `boolean-and`, off wins.
- The options carry these words as `optionValue`. Deferrals, automatic actions and rapid security response are nested groups; the beta settings are not combined here and stay per profile.

## Baseline templates

Behind "Compare with template". All calls are GET and need only `DeviceManagementConfiguration.Read.All`.

- `deviceManagement/configurationPolicyTemplates?$filter=templateFamily eq 'baseline' and lifecycleState eq 'active'` lists the active baselines. `technologies` tells the kinds apart: Microsoft's security baselines have `mdm`, the audit templates `extensibility`. All are for Windows; baselines for HoloLens and Windows 365 are in the same list.
- `configurationPolicyTemplates/{id}/settingTemplates?$expand=settingDefinitions` has the recommended values: `choiceSettingValueTemplate.defaultValue.settingDefinitionOptionId` with `children`, `simpleSettingValueTemplate.defaultValue.constantValue`, and the collection forms. Group templates have `groupSettingCollectionValueTemplate[].children`. The same child ids can occur in more than one entry of a group. `settingTemplateCount` of the template says how many settings to expect.
- In an audit template every setting is a choice whose option only says how often the check runs. The recommendation is in `settingInstanceTemplate.auditRuleInformation.auditRuleMetadata`: `ruleId` (with the level in front), `ruleName` (the title) and `ruleSeverity` (the level). There is no setting id and no value.
- `configurationSettings` with `$select` and `$top=25000` returns all Windows settings (about 15,400) in one answer. With `$top=1000` it returns 1,000 and no next link, so the panel also asks for `$count` and refuses a shorter list. Without `$select` the answer is far too large.
- `rootDefinitionId` of a sub-setting is the id of the setting it belongs to; a top-level setting has its own id there.

## Assignment filters

- `getAssignmentFiltersStatusDetails` answers 200 for profiles, apps and remediations, but may return empty `evalutionSummaries` (spelled that way) for a device, for example one that has not synced for a long time. The filter result is then unknown, and an assignment that depends on it resolves as Uncertain.
- Profiles that a filter keeps off the device are reported as Not applicable.
- An app assigned as Required and Available: Microsoft's page (filters/troubleshoot, "App intent") says that the device evaluates the filters of both assignments. Tested on Windows in December 2026 with the same Win32 app, a Required include filter that does not match, and Available without a filter:
  - Both on user groups with the same user: merged. The agent's policy has one entry with `Intent` 3, the filter ids of both assignments (a zero GUID for "no filter") and `AppApplicabilityStateDueToAssginmentFilters` 0 (spelled that way), and the app installs by itself.
  - Required on All devices, Available on All users: not merged. The entry has only the Required filter, state 1010 and `Intent` 0, and the app is not installed. A Microsoft Store app gave the same, also with a matching filter on Available, and Company Portal still offered it.
  - Setting Lens merges the filters when both intents reach the device the same way (user or device groups), on every platform. Not tested: iOS, macOS and Android, both intents through device groups, Required on a device group, and exclude filters or two include filters on a merged app.
- `evaluationResult` can be `notEvaluated`. Microsoft's page: this "can show when a policy has a conflicting assignment on the device". An include filter next to a stronger assignment (no filter, or an exclude filter) may therefore have no usable result, so Setting Lens marks it unless Intune reports a match.
- Several assignments of one profile, tested on Windows in December 2026 with two device groups: no filter wins over an include filter that does not match, and so does an exclude filter that does not match; an exclude filter that matches keeps the profile off the device although the other assignment's include filter matches.
- `mobileAppIntentAndStates` still says `requiredAndAvailableInstall` for such an app, and its install state can be `notApplicable` although the app is available or even installed.

## Platforms

Device `operatingSystem` values:

| Platform | `operatingSystem` | Notes |
|---|---|---|
| Windows | `Windows` | |
| iOS and iPadOS | `iOS` | A user enrollment iPhone has `deviceEnrollmentType` `userEnrollment`, `managementAgent` `mdm`; device-scoped profiles report Not applicable on it. |
| macOS | `macOS` | |
| Android | `Android` | |
| Linux | `Linux (<distribution>)`, for example `Linux (ubuntu)` | |

Settings Catalog `platforms` and `technologies`:

| Platform | `platforms` | `technologies` | Other values |
|---|---|---|---|
| iOS | `iOS` | `mdm,appleRemoteManagement` | `enrollment` (enrollment profiles, not settings) |
| macOS | `macOS` | `mdm,appleRemoteManagement` | `enrollment` |
| Android | `androidEnterprise` (some `androidEnterprise,aosp`) | `android` | |
| Linux | `linux` | `linuxMdm` | |

Apple setting ids:
- A definition id is the lowercase `<PayloadType>_<Key>`. Restrictions keys sit in a group collection per payload type, `com.apple.applicationaccess_com.apple.applicationaccess`, with each key a child such as `com.apple.applicationaccess_allowcamera` (`name` `allowCamera`, the payload key). The Catalog setting is a child of the payload group, not a top-level setting.
- Boolean choice values are `<definitionId>_true` and `<definitionId>_false`; the definition's options carry `optionValue` `"true"` and `"false"` (strings). Some choices use numbers (`..._0`).
- Declarative settings follow the same pattern, for example `ddm-latestsoftwareupdate_ddm-latestsoftwareupdate` with `ddm-latestsoftwareupdate_delayindays`.
- Several Apple payload types add up on the device instead of conflicting (Wi-Fi, VPN, mail accounts, certificates, fonts, managed login items `com.apple.servicemanagement`, privacy rules `com.apple.TCC.configuration-profile-policy`, `com.apple.notificationsettings`). `PayloadEnabled` is not a setting.
- A group definition (`deviceManagementConfigurationSettingGroupCollectionDefinition`) has a `maximumCount`: 1 for a fixed structure (the payload group itself, a dictionary such as `com.apple.extensiblesso_platformsso`), more for a list (`com.apple.extensiblesso_extensiondata`, `com.apple.notificationsettings_notificationsettings`). The device comparison pairs a structure key by key and a list entry by entry (`src/core/match.ts`).

Custom profile shapes:

| Type | Properties | Plain GET returns the file |
|---|---|---|
| `iosCustomConfiguration` | `payload` (base64 XML property list, CRLF line ends), `payloadName`, `payloadFileName` | Yes |
| `macOSCustomConfiguration` | same, plus `deploymentChannel` (`deviceChannel`) | Yes |

`$select` of a derived property on the base collection answers 400, and the cast segment `/<id>/microsoft.graph.<type>` has no route, so a candidate profile is read with a plain GET.

Android: a new template profile stores `deviceDefault`, `none` and `allowAllExceptGoogleAccounts` for settings left at the portal's default; these count as not configured. A Wi-Fi template's `networkName` is a generated id, not the network name the portal shows. Settings Catalog profiles for corporate-owned work profile devices are not reported for personally owned work profile devices.

Linux:
- Custom configuration scripts are configuration policies with `templateReference.templateFamily` `deviceConfigurationScripts`, template "Custom Configuration" (`92439f26-2b30-4503-8429-6d40f7e172dd_1`). They are created under Devices > Scripts and remediations > Platform scripts; there is no Linux profile type under Devices > Configuration.
- The script is `linux_customconfig_script` (string, base64), with siblings `linux_customconfig_executioncontext` (`_user`, `_root`), `linux_customconfig_executionfrequency` and `linux_customconfig_executionretries`. The extension shows the script's size, never its body.

## Legacy and newer profile types

Intent templates:

| Call | Properties |
|---|---|
| `GET /beta/deviceManagement/templates/<templateId>` | `displayName`, `templateType` (`securityTemplate`), `templateSubtype`, `versionInfo`, `isDeprecated`, `platformType` |
| `GET /beta/deviceManagement/templates/<templateId>/categories` | `value[]`: `id`, `displayName`, `hasRequiredSetting` |
| `GET /beta/deviceManagement/templates/<templateId>/categories/<categoryId>/settingDefinitions?$select=id,displayName` | `value[]`: `id` (equals the intent setting's `definitionId`), `displayName` |
| `GET /beta/deviceManagement/intents/<id>/settings` | `value[]`: `@odata.type`, `id`, `definitionId`, `valueJson`, `value`; an unset string is `"notConfigured"` |

Newer pages:

| Page | Collection | Notes |
|---|---|---|
| Devices > Manage devices > Maintenance windows | `configurationPolicies` with `templateReference/templateFamily eq 'maintenanceWindows'` | Configuration policies with their own template family. Their `platforms` and `technologies` are not recorded, so they are not collected yet. |
| Devices > Manage devices > Intune recovery > Configuration | Same with `templateFamily eq 'windowsRecoveryAndRemediationConfiguration'` | Same shape. |
| Devices > Manage devices > Deployments (preview) | `deployments?$filter=mode eq microsoft.graph.deviceAndAppManagementDeploymentMode'active'` | Ring rollouts of existing policies; no settings of their own. |
| Devices > Windows updates | `windowsFeatureUpdateProfiles`, `windowsQualityUpdatePolicies`, `windowsDriverUpdateProfiles`, each with `$expand=assignments` | `windowsQualityUpdateProfiles` (expedite) is a separate collection. |

Assignments of the other kinds: `deviceConfigurations/<id>/assignments`, `intents/<id>/assignments` and `configurationPolicies('<id>')/assignments`.

Administrative Templates: Graph allows only one `$expand` level on `groupPolicyConfigurations/{id}/definitionValues` (400, "The maximum depth allowed is 1"). Definition values are read with `$expand=definition`, and their presentation values with one call per value. ADMX-backed Settings Catalog settings give a parent and its children the same OMA-URI, so the OMA-URI alone does not tell a parent setting from its children.

Custom (OMA-URI) string values come back encrypted; the extension shows `***` for them.

## Admin center link forms

All forms are hash routes under `https://intune.microsoft.com/#view/`. `<name>` is `encodeURIComponent` of the display name. A wrong `policyType` opens the wrong blade (an imported ADMX profile opened with `policyType~/10` shows "No Name", Android Enterprise, Custom), so a type without a recorded number gets no link.

Profiles:

| Kind | Form |
|---|---|
| Settings Catalog, Windows | `Microsoft_Intune_Workflows/PolicySummaryBlade/policyId/<id>/isAssigned~/true/technology/mdm/templateId//platformName/windows10` |
| Settings Catalog, other platforms | the same with `technology/<the policy's technologies>` and `platformName` `iOS`, `macOS`, `androidEnterprise` |
| Linux script | the short Catalog form with `technology/linuxMdm/templateId//platformName/linux` |
| Administrative Templates, imported ADMX | `Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/<id>/showReporting~/true/policyType~/71/isAssigned~/true/policyJourneyState~/7/policyName/<name>` |
| Administrative Templates, built in | `Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/<id>/policyName/<name>/policyJourneyState~/0/policyType~/10/isAssigned~/true` (not checked) |
| Custom and legacy templates | `Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/<id>/policyName/<name>/policyJourneyState~/0/policyType~/<n>/isAssigned~/true` |
| Update rings (`windowsUpdateForBusinessConfiguration`) | `Microsoft_Intune_DeviceSettings/SoftwareUpdatesConfigurationSummaryReportBlade/id/<id>/softwareUpdatesType/windows/configurationName/<name>/policyId/<id>/policyType/Windows10DesktopSoftwareUpdate/policyJourneyState/WindowsUpdates/policyName/<name>` |
| Endpoint security intent | `Microsoft_Intune_Workflows/IntentReportPerIntentMenu/~/overview/intentId/<id>/intentName/<name>/templateId/<templateId>/profileType/0/isDeprecated~/false/templateFamilyName/<template display name>` |
| Feature update | `Microsoft_Intune_DeviceSettings/WindowsFeatureUpdateProfileMenu/~/0/profileId/<id>/profileName/<name>/hasWufbEnabledLicense~/false` |

The collector tells imported from built-in ADMX profiles by `policyConfigurationIngestionType` (`custom` is imported).

`policyType` per `@odata.type` (each checked against the opened page's title):

| `@odata.type` | `policyType` |
|---|---|
| `windows10CustomConfiguration` | 74 |
| `windowsHealthMonitoringConfiguration` | 109 |
| `windowsKioskConfiguration` | 80 |
| `windows81SCEPCertificateProfile` | 93 |
| `windows81TrustedRootCertificate` | 94 |
| `iosCustomConfiguration` | 41 |
| `iosDeviceFeaturesConfiguration` | 42 |
| `iosEasEmailProfileConfiguration` | 45 |
| `iosGeneralDeviceConfiguration` | 46 |
| `iosScepCertificateProfile` | 50 |
| `iosTrustedRootCertificate` | 51 |
| `macOSCustomConfiguration` | 56 |
| `macOSDeviceFeaturesConfiguration` | 58 |
| `macOSEndpointProtectionConfiguration` | 59 |
| `macOSGeneralDeviceConfiguration` | 61 |
| `androidWorkProfileGeneralDeviceConfiguration` | 13 |
| `androidWorkProfileWiFiConfiguration` | 19 |

Assignment items:

| Kind | Form |
|---|---|
| Compliance policy | `Microsoft_Intune_DeviceSettings/CompliancePolicyOverview.ReactView/policyId/<id>/policyName/<name>/platform~/<n>/policyType~/<n>/policyJourneyState~/1`, with `platform~`/`policyType~` Windows 10 and later `8/35`, iOS `3/33`, macOS `4/34`, Android Enterprise work profile `2/30`, Android Enterprise fully managed `2/31` (its page adds `configurationId/<id>`, which the link leaves out), Linux Settings Catalog compliance `10/118` |
| App | `Microsoft_Intune_Apps/SettingsMenu/~/0/appId/<id>` |
| Remediation | `Microsoft_Intune_Enrollment/UXAnalyticsScriptMenu/~/overview/id/<id>/scriptName/<name>/isFirstParty~/false` |
| Windows platform script | `Microsoft_Intune_DeviceSettings/ConfigureWMPolicyMenuBlade/~/overview/policyId/<id>/policyType~/0` |
| macOS shell script | the same with `policyType~/1` |
| macOS custom attribute | `Microsoft_Intune_DeviceSettings/ConfigureCustomAttributesPolicyMenuBladeViewModel/~/overview/id/<id>/displayName/<name>` |
| Device limit restriction | `Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/<id>` |
| Device platform restriction, default device type restriction | `Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/<id>/afwId//isSinglePlatform~/true` |
| Apple enrollment type | `Microsoft_Intune_Enrollment/UserInitiatedEnrollmentProfileMenuBlade/~/overview/profileId/<id>` |
| Automated device enrollment profile | `Microsoft_Intune_Enrollment/DepProfileMenuBlade/~/overview/depProfileId/<tokenId>_<profileId>/tokenId/<tokenId>` (the Graph profile id is `<tokenId>_<profileId>`) |
| Enrollment status page | `Microsoft_Intune_Enrollment/EnrollmentStatusPageMenuBlade/~/overview/profileId/<id>` |
| Autopilot profile | `Microsoft_Intune_Enrollment/AutopilotMenuBlade/~/overview/apProfileId/<id>` |
| App protection | `Microsoft_Intune_AppProtection/AppProtectionPolicy.MenuView/~/overview/policyId/<id>/policyOdataType/<url-encoded @odata.type>/policyName/<name>` |
| App configuration, managed devices | `https://intune.microsoft.com/#blade/Microsoft_Intune_Apps/AppConfigPolicySettingsMenu/appConfigPolicyId/<id>` (a `#blade` form) |
| App configuration, managed apps | `Microsoft_Intune/TargetedAppConfigInstanceBlade/~/fullscreensummary/id/<id>/odataType/0/scopeTags/%5B%220%22%5D` (default scope tag) |

No link form recorded: quality and driver update profiles, maintenance windows, `iosVpnConfiguration`, `macOSSoftwareUpdateConfiguration`, `macOSCustomAppConfiguration`, the other Android templates and custom profiles, Android device administrator compliance, ADE profile ids with an `ECV2_` prefix, and the built-in default compliance policy. Windows Hello for Business opens in a pane without an address of its own.

Links open in a background tab, so the panel keeps the device it shows.

## Assignment sections

Delegated, read-only scopes per section: `DeviceManagementApps.Read.All` (apps, app protection and app configuration), `DeviceManagementScripts.Read.All` (scripts and remediations), `DeviceManagementServiceConfig.Read.All` (enrollment), plus the configuration scopes. A primary user's app states and app registrations answer without `User.Read.All`.

Compliance:
- `managedDevices/<id>/deviceCompliancePolicyStates`: one state per policy, `id` equals the policy id; fields `id`, `displayName`, `version`, `platformType`, `state` (`compliant`, `notApplicable`, `error`), `settingCount`, `userId`, `userPrincipalName`, `settingStates`. `settingStates` is always empty.
- A policy of another platform assigned to all devices still shows as a state (`notApplicable`).
- The built-in default policy appears as a state with its own id, `displayName` "Default Device Compliance Policy", `platformType` `all`; it is not in `deviceCompliancePolicies`.
- Per-setting state: `POST reports/getDevicePolicySettingsComplianceReport` with `(DeviceId eq '<id>') and (PolicyId eq '<id>')`. Select base column names only (`SettingName`, `SettingNm`, `SettingStatus`, `ErrorCode`, `SettingValue`); the `_loc` columns come with them, and naming one answers 400. `SettingNm_loc` is the label; `SettingStatus` is `1` not applicable, `2` compliant, `5` error, with `SettingStatus_loc`. Works for the default policy.
- Settings Catalog compliance lives in `/deviceManagement/compliancePolicies` (Linux: `platforms` `linux`, `technologies` `linuxMdm`, no `templateReference`); the other platforms in `deviceCompliancePolicies`.

Apps:
- `retrieveDeviceAppInstallationStatusReport` is per app: it needs an `ApplicationId` filter and cannot filter on `DeviceId`, so it is not used.
- The device's Managed Apps page reads `GET /users('<userId>')/mobileAppIntentAndStates('<managedDeviceId>')`: one entity with `mobileAppList[]` of `applicationId`, `displayName`, `mobileAppIntent` (`available`, `requiredInstall`), `displayVersion`, `installState` (`installed`, `failed`, `notInstalled`, `pendingInstall`, `unknown`), `supportedDeviceTypes`. No error code. The list form `/users/<id>/mobileAppIntentAndStates` answers empty. Intune keeps these per user, so a device without a primary user has none.
- App details: `mobileApps/<id>/?$expand=categories,assignments` and `mobileApps/<id>/relationships?$filter=targetType eq microsoft.graph.mobileAppRelationshipType'child'`.

Scripts and remediations:
- `deviceManagementScripts`, `deviceShellScripts`, `deviceCustomAttributeShellScripts`; their `deviceRunStates?$filter=managedDevice/id eq '<id>'&$select=...` answers.
- `deviceHealthScripts`: Microsoft's global scripts have `isGlobalScript` true, no assignments and `lastModifiedDateTime` `0001-01-01`. Assignments carry `runRemediationScript` and `runSchedule`.
- `managedDevices/<id>/deviceHealthScriptStates` (behind the device's Remediations page) ignores `$select` and always returns script output and error fields, so it is never used.
- `deviceHealthScripts/<id>/deviceRunStates?$select=id,detectionState,remediationState,lastStateUpdateDateTime` honours `$select`. `id` is `<scriptId>:<managedDeviceId>`. `$filter` on `managedDevice/id` or `id` answers 400 and GET by key has no route, so the device's row is found by paging and matching the id suffix. States: `detectionState` `success`, `fail`, `notApplicable`; `remediationState` `skipped`, `unknown`, and others.
- Never selected: `scriptContent`, `detectionScriptContent`, `remediationScriptContent`, `resultMessage`, `preRemediationDetectionScriptOutput`, `preRemediationDetectionScriptError`, `remediationScriptError`, `postRemediationDetectionScriptOutput`, `postRemediationDetectionScriptError`.

Enrollment:
- `deviceEnrollmentConfigurations?$expand=assignments` answers; `$select` of `platformType` on the base type answers 400. Defaults have `priority` 0, ids `<accountId>_DefaultLimit`, `_DefaultPlatformRestrictions`, `_DefaultWindowsHelloForBusiness`, `_DefaultWindows10EnrollmentCompletionPageConfiguration`, `_WindowsRestore`, and target all devices. Created ones have priority 1 and up; the lowest number wins, and the default applies last. An assignment can carry the zero GUID as filter id with filter type `none`.
- Apple enrollment types are `appleUserInitiatedEnrollmentProfiles`, with a default at priority 0.
- `windowsAutopilotDeviceIdentities`: any `$select` answers 500; `$filter=contains(serialNumber,'<serial>')` without `$select` works. The record has `managedDeviceId`. Its profile: `GET windowsAutopilotDeviceIdentities/<id>?$expand=deploymentProfile,intendedDeploymentProfile`; the navigation GET `/<id>/deploymentProfile` has no route (400). `deploymentProfileAssignmentStatus` reads `assignedUnkownSyncState` (spelled that way) in the list and the current state on the record read by id.
- `importedAppleDeviceIdentities`: `$select` answers 500, `eq` answers 400 ("Only 'contains' function is allowed"); `$filter=contains(serialNumber,'<serial>')` works. `depOnboardingSettings?$select=id` answers. `enrollmentProfiles/<id>?$select=id,displayName` answers; ids are `<settingId>_<guid>` or `ECV2_<settingId>_<guid>`, types `depIOSEnrollmentProfile` and `depMacOSEnrollmentProfile`.
- An imported device's `requestedEnrollmentProfileId` is not always accepted as that key: a GET of `depOnboardingSettings/<id>/enrollmentProfiles/<requestedEnrollmentProfileId>` can answer 400 "Found invalid token id or profile identifier in the request". The extension lists `depOnboardingSettings/<id>/enrollmentProfiles` instead and picks the profile whose id equals the requested id or holds it as one `_`-separated part (compared without case); the listed objects carry the profile settings.

App protection and app configuration:
- `/users/<id>/managedAppRegistrations?$select=...&$expand=appliedPolicies($select=id)` answers. A registration names the device by `azureADDeviceId` (also `deviceName`, `deviceTag`); `appIdentifier` is for example `iosMobileAppIdentifier` with `bundleId`. `appliedPolicies` ids equal the policy ids: app protection `T_<guid>`, managed app configuration `A_<guid>`.
- `iosManagedAppProtections`, `androidManagedAppProtections` and `targetedManagedAppConfigurations` with `$expand=assignments` answer; assignments are group targets. `windowsManagedAppProtections` is read the same way but has not been checked against a tenant.
- `mobileAppConfigurations/<id>/deviceStatuses` accepts only `$top`, `$filter` and `$skipToken` (`$select` answers 400). Fields `id`, `deviceDisplayName`, `userName`, `deviceModel`, `platform`, `status`, `lastReportedDateTime`, `userPrincipalName`. `id` is `<accountId>_<configId>_<managedDeviceId>`, so the device's row is matched by the id suffix; device names repeat.

## Admin center theme

- The portal marks its mode on `<body>`: `fxs-mode-dark` or `fxs-mode-light`, next to the color theme (`fxs-theme-azure`, `fxs-theme-blue`, `fxs-theme-light`, `fxs-theme-dark`) and `fxs-mode-standardcontrast`.
- The admin center can be dark while the browser reports light (`prefers-color-scheme`), so the panel's Auto theme follows the admin center, not the browser.
- A theme picked in Portal settings > Appearance takes effect with Apply, which reloads the page. The mode never changes in place, so the content script reads it on each page load (and still watches the class). Other admin center tabs keep their mode until they reload; a tab opened before the extension was installed or reloaded has no content script until it reloads.
- Edge draws the side panel's title bar itself; it follows Edge's theme and shows no extension icon, and the page cannot change it.
- Chromium gives extension pages `body { font-family: system-ui, sans-serif; font-size: 75% }`, so the panel sets its root font size itself.

## Throttling

- Intune throttles per tenant for a while. All reads of a device load and its opened sections share one request limit of 6.
- 429, 503 and 504 are retried, honouring `Retry-After` and otherwise backing off exponentially with the wait capped at 30 seconds. A 429 is retried up to 8 times. A 500 is not retried.
- A newer load stops a superseded one, so switching devices does not pile up requests.
