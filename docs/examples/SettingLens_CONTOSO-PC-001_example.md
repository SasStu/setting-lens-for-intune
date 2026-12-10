# CONTOSO-PC-001

10.0.26100.2033. Primary user adele@contoso.test. Serial CONTOSO-SN-001. Last sync 11/24/2026, 8:00:00 AM.

Loaded 11/24/2026, 9:00:00 AM, exported 11/24/2026, 9:01:00 AM with Setting Lens for Intune.

**32** Settings, **2** Conflicts, **3** Errors, **4** Not reported, **1** Gaps

## Settings

### BitLocker

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Require Device Encryption** (device) | Enabled | Single | Not reported |  |
| ↳ Contoso Defender baseline (Settings catalog) | Enabled |  | Not reported | Group 'Contoso Devices' (device) |
| **Require Device Encryption > Recovery Key** (device) | \*\*\* | Single | Not reported |  |
| ↳ Contoso Defender baseline (Settings catalog) | \*\*\* |  | Not reported | Group 'Contoso Devices' (device) |

### BITS

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Bandwidth Throttling Start Time** (device) | 8 | Single | Succeeded |  |
| ↳ Contoso BITS pilot (Settings catalog) | 8 |  | Succeeded | Group 'Contoso Devices' (device) |

### Defender

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Allow Archive Scanning** (device) | Conflict | Conflict | Error |  |
| ↳ Contoso Defender baseline (Settings catalog) | Allowed |  | Succeeded | Group 'Contoso Devices' (device) |
| ↳ Contoso Defender strict (Settings catalog) | Not allowed |  | Error | All devices (device), filter include 'Corporate devices' = match |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | 1 |  | Succeeded | Group 'Contoso Devices' (device) |

### Endpoint Privilege Management

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Endpoint Privilege Management** (device) | Enabled | Single | Succeeded |  |
| ↳ Contoso EPM elevation (Settings catalog) | Enabled |  | Succeeded | Group 'Contoso Devices' (device) |

### Microsoft Edge > Startup

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Startup page URL** (user) | https://a.contoso.test | Single | Succeeded |  |
| ↳ Contoso Edge user (Settings catalog) | https://a.contoso.test |  | Succeeded | Group 'Contoso Users' (user) |
| **Startup page URL** (user) | https://b.contoso.test | Single | Succeeded |  |
| ↳ Contoso Edge user (Settings catalog) | https://b.contoso.test |  | Succeeded | Group 'Contoso Users' (user) |

### Administrative Templates (template profiles) > Microsoft Edge > Startup

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Configure the home page URL** (device) | Enabled; Home page URL=https://intranet.contoso.test | Single | Succeeded |  |
| ↳ Contoso Edge ADMX (Templates) | Enabled; Home page URL=https://intranet.contoso.test |  | Succeeded | Group 'Contoso Devices' (device) |

### Custom (OMA-URI) > Contoso

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Greeting** (user) | hello | Single | Succeeded |  |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | hello |  | Succeeded | Group 'Contoso Devices' (device) |
| **Token** (device) | \*\*\* | Single | Succeeded |  |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | \*\*\* |  | Succeeded | Group 'Contoso Devices' (device) |

### Custom (OMA-URI) > Recovery > PointInTimeRestore

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **EnablePointInTimeRestore** (device) | true | Single | Succeeded |  |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | true |  | Succeeded | Group 'Contoso Devices' (device) |

### Templates (legacy profiles) > Update rings

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Automatic update mode** (device) | autoInstallAtMaintenanceTime | Single | Succeeded |  |
| ↳ Contoso update ring (Legacy template) | autoInstallAtMaintenanceTime |  | Succeeded | Group 'Contoso Devices' (device) |
| **Feature updates deferral period in days** (device) | 0 | Single | Succeeded |  |
| ↳ Contoso update ring (Legacy template) | 0 |  | Succeeded | Group 'Contoso Devices' (device) |
| **Installation schedule > Active hours end** (device) | 17:00:00.0000000 | Single | Succeeded |  |
| ↳ Contoso update ring (Legacy template) | 17:00:00.0000000 |  | Succeeded | Group 'Contoso Devices' (device) |
| **Installation schedule > Active hours start** (device) | 08:00:00.0000000 | Single | Succeeded |  |
| ↳ Contoso update ring (Legacy template) | 08:00:00.0000000 |  | Succeeded | Group 'Contoso Devices' (device) |
| **Quality updates deferral period in days** (device) | Conflict | Conflict | Succeeded |  |
| ↳ Contoso update ring (Legacy template) | 7 |  | Succeeded | Group 'Contoso Devices' (device) |
| ↳ Contoso update ring pilot (Legacy template) | 3 |  | Succeeded | Group 'Contoso Devices' (device) |

### Templates (legacy profiles) > Wi-Fi > Contoso Wi-Fi

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Pre shared key** (device) | \*\*\* | Single | Succeeded |  |
| ↳ Contoso Wi-Fi (Legacy template) | \*\*\* |  | Succeeded | Group 'Contoso Devices' (device) |
| **Ssid** (device) | CONTOSO-TEST | Single | Succeeded |  |
| ↳ Contoso Wi-Fi (Legacy template) | CONTOSO-TEST |  | Succeeded | Group 'Contoso Devices' (device) |
| **Wifi security type** (device) | wpa2Personal | Single | Succeeded |  |
| ↳ Contoso Wi-Fi (Legacy template) | wpa2Personal |  | Succeeded | Group 'Contoso Devices' (device) |

### Templates (legacy profiles) > Windows11 future thing configuration

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Future setting** (device) | on | Single | Succeeded |  |
| ↳ Contoso future profile (Legacy template) | on |  | Succeeded | Group 'Contoso Devices' (device) |

### Endpoint security (legacy templates) > Application control > Microsoft Defender Application Control

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **SmartScreen in the shell** (device) | true | Single | Succeeded |  |
| ↳ Contoso app control (older) (Endpoint security (legacy)) | true |  | Succeeded | Group 'Contoso Devices' (device) |

### Windows updates > Feature updates

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Feature update version** (device) | Windows 11, version 25H2 | Single | Not reported |  |
| ↳ Contoso feature update 25H2 (Windows update) | Windows 11, version 25H2 |  | Not reported | Group 'Contoso Devices' (device) |

### Compliance policies > Contoso kiosk compliance

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Secure boot enabled** (device) | true | Single | Not reported |  |
| ↳ Contoso kiosk compliance (Compliance policy) | true |  | Not reported | Group 'Contoso devices' (device) |

### Compliance policies > Contoso Windows compliance

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Bit locker enabled** (device) | true | Single | Error |  |
| ↳ Contoso Windows compliance (Compliance policy) | true |  | Error | Group 'Contoso devices' (device) |
| **Os minimum version** (device) | 10.0.26100 | Single | Succeeded |  |
| ↳ Contoso Windows compliance (Compliance policy) | 10.0.26100 |  | Succeeded | Group 'Contoso devices' (device) |

### Compliance policies > Default Device Compliance Policy

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Is active** (device) |  | Single | Succeeded |  |
| ↳ Default Device Compliance Policy (Compliance policy) |  |  | Succeeded |  |

### Enrollment > Contoso Autopilot profile

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Device name template** (device) | CNT-%SERIAL% | Single | Succeeded |  |
| ↳ Contoso Autopilot profile (Enrollment) | CNT-%SERIAL% |  | Succeeded |  |
| **Out of box experience setting > Privacy settings hidden** (device) | true | Single | Succeeded |  |
| ↳ Contoso Autopilot profile (Enrollment) | true |  | Succeeded |  |
| **Out of box experience setting > User type** (device) | standard | Single | Succeeded |  |
| ↳ Contoso Autopilot profile (Enrollment) | standard |  | Succeeded |  |

### Enrollment > Contoso ESP

| Setting | Value | Outcome | Status | Assignment |
| --- | --- | --- | --- | --- |
| **Install progress timeout in minutes** (device) | 60 | Single | Succeeded |  |
| ↳ Contoso ESP (Enrollment) | 60 |  | Succeeded | Group 'Contoso devices' (device) |
| **Selected mobile app ids** (device) | Company Portal; app-gone | Single | Succeeded |  |
| ↳ Contoso ESP (Enrollment) | Company Portal; app-gone |  | Succeeded | Group 'Contoso devices' (device) |
| **Show installation progress** (device) | true | Single | Succeeded |  |
| ↳ Contoso ESP (Enrollment) | true |  | Succeeded | Group 'Contoso devices' (device) |

## Assignments

### Configuration

| Name | Type | Intent | Assignment | State |
| --- | --- | --- | --- | --- |
| Contoso app control (older) | Endpoint security (legacy) |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso BITS pilot | Settings catalog |  | Excluded (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso custom OMA-URI | Custom OMA-URI |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso Defender baseline | Settings catalog |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso Defender strict | Settings catalog |  | Applies (All devices (device), filter include 'Corporate devices' = match) | Error |
| Contoso Edge ADMX | Templates |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso Edge user | Settings catalog |  | Applies (Group 'Contoso Users' (user)) | Succeeded |
| Contoso EPM elevation | Settings catalog |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso future profile | Legacy template |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso legacy restrictions | Other type |  | Not resolved | Succeeded |
| Contoso Wi-Fi | Legacy template |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |

### Compliance

| Name | Type | Intent | Assignment | State |
| --- | --- | --- | --- | --- |
| Contoso kiosk compliance | Compliance policy |  | Excluded (Group 'Contoso devices' (device)) | Not reported |
| Contoso Windows compliance<br>Minimum OS version: 10.0.26100, Compliant<br>Require BitLocker: Off, Not compliant | Compliance policy |  | Applies (Group 'Contoso devices' (device)) | Not compliant |
| Default Device Compliance Policy<br>Is active, Compliant | Built-in |  | Applies | Compliant |

### Updates

| Name | Type | Intent | Assignment | State |
| --- | --- | --- | --- | --- |
| Contoso feature update 25H2 | Windows update |  | Applies (Group 'Contoso Devices' (device)) | Not reported |
| Contoso update ring | Legacy template |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |
| Contoso update ring pilot | Legacy template |  | Applies (Group 'Contoso Devices' (device)) | Succeeded |

### Apps

| Name | Type | Intent | Assignment | State |
| --- | --- | --- | --- | --- |
| 7-Zip<br>Version: 24.08<br>Depends on: Contoso runtime (installs automatically)<br>Supersedes: 7-Zip 22 (update) | Win32 app | Required | Applies (Group 'Contoso users' (user)) | Failed |
| Company Portal<br>Version: 11.2 | Microsoft Store app | Required | Applies (Group 'Contoso devices' (device)) | Installed |
| Contoso CAD | Win32 app | Required | Filtered out (Group 'Contoso devices' (device), filter include 'Contoso laptops' = notMatch) | Not reported |
| Notepad++<br>Version: 8.6 | Win32 app | Available | Applies (Group 'Contoso users' (user)) | Available |
| Old VPN client<br>Version: 3.1 | Win32 app | Uninstall | Applies (Group 'Contoso devices' (device)) | Not installed |

### Scripts and remediations

| Name | Type | Intent | Assignment | State |
| --- | --- | --- | --- | --- |
| Map drives | Platform script |  | Applies (Group 'Contoso users' (user)) | Not reported |
| Restart stale services<br>Detection, Issue found<br>Remediation, Remediated | Remediation |  | Applies (Group 'Contoso devices' (device)) | Remediated |
| Set time zone | Platform script |  | Applies (Group 'Contoso devices' (device)) | Succeeded |

### Enrollment

Intune applies enrollment assignments when a device enrolls. Shown is what wins now.

| Name | Type | Intent | Assignment | State |
| --- | --- | --- | --- | --- |
| Contoso Windows corporate only | Device platform restriction |  | Applies (Group 'Contoso users' (user)) | Applies (priority 1) |
| All users and all devices | Device platform restriction |  | Applies (All users (user)) | Overruled by Contoso Windows corporate only |
| All users and all devices | Device limit restriction |  | Applies (All devices (device)) | Applies (default) |
| Contoso ESP | Enrollment status page |  | Applies (Group 'Contoso devices' (device)) | Applies (priority 1) |
| Contoso Autopilot profile | Autopilot profile |  | Applies | Assigned |

### App protection

Nothing assigned matches.

## Issues

### Conflicts (2)

- Allow Archive Scanning: Defender
- Quality updates deferral period in days: Templates (legacy profiles) > Update rings

### Errors (2)

- Allow Archive Scanning: Defender
- Bit locker enabled: Compliance policies > Contoso Windows compliance

### Assignment errors (1)

- 7-Zip: Apps > Failed

### Not reported (4)

- Recovery Key: BitLocker
- Require Device Encryption: BitLocker
- Feature update version: Windows updates > Feature updates
- Secure boot enabled: Compliance policies > Contoso kiosk compliance

### Resolution gaps (1)

- Contoso BITS pilot: Excluded through group g-dev.
