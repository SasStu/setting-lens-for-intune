# Device comparison: CONTOSO-PC-002

10.0.26100.2033. Primary user adele@contoso.test. Serial CONTOSO-SN-002. Last sync 11/24/2026, 8:00:00 AM.

Loaded 11/24/2026, 9:00:00 AM, exported 11/24/2026, 9:01:00 AM with Setting Lens for Intune.

Compared with the reference device CONTOSO-PC-001, loaded 11/24/2026, 8:30:00 AM. Same 27, Different 1, Different status 0, Only on reference 1, Only on this device 1, Not compared 3. Compares what Intune configures and reports for the two devices. This is not a compliance result.

## Settings

### BitLocker

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Require Device Encryption** (device) | Enabled | Single | Not reported |  | Same |
| ↳ Contoso Defender baseline (Settings catalog) | Enabled |  | Not reported | Group 'Contoso Devices' (device) |  |
| **Require Device Encryption > Recovery Key** (device) | \*\*\* | Single | Not reported |  | Not compared: The value is secret, so it is not compared. |
| ↳ Contoso Defender baseline (Settings catalog) | \*\*\* |  | Not reported | Group 'Contoso Devices' (device) |  |

### BITS

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Bandwidth Throttling Start Time** (device) | Contoso other value | Single | Succeeded |  | Different value. Reference: 8, Succeeded, from Contoso BITS pilot via Group 'Contoso Devices' (device) |
| ↳ Contoso BITS pilot (Settings catalog) | 8 |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Contoso setting only on this device** (device) | On | Single | Succeeded |  | Only on this device |
| ↳ Contoso BITS pilot (Settings catalog) | 8 |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Defender

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Allow Archive Scanning** (device) | Conflict | Conflict | Error |  | Same |
| ↳ Contoso Defender baseline (Settings catalog) | Allowed |  | Succeeded | Group 'Contoso Devices' (device) |  |
| ↳ Contoso Defender strict (Settings catalog) | Not allowed |  | Error | All devices (device), filter include 'Corporate devices' = match |  |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | 1 |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Endpoint Privilege Management

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Endpoint Privilege Management** (device), from the reference device | Enabled | Single | Succeeded |  | Only on reference |
| ↳ Contoso EPM elevation (Settings catalog) | Enabled |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Microsoft Edge > Startup

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Startup page URL** (user) | https://a.contoso.test | Single | Succeeded |  | Same |
| ↳ Contoso Edge user (Settings catalog) | https://a.contoso.test |  | Succeeded | Group 'Contoso Users' (user) |  |
| **Startup page URL** (user) | https://b.contoso.test | Single | Succeeded |  | Same |
| ↳ Contoso Edge user (Settings catalog) | https://b.contoso.test |  | Succeeded | Group 'Contoso Users' (user) |  |

### Administrative Templates (template profiles) > Microsoft Edge > Startup

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Configure the home page URL** (device) | Enabled; Home page URL=https://intranet.contoso.test | Single | Succeeded |  | Same |
| ↳ Contoso Edge ADMX (Templates) | Enabled; Home page URL=https://intranet.contoso.test |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Custom (OMA-URI) > Contoso

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Greeting** (user) | hello | Single | Succeeded |  | Same |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | hello |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Token** (device) | \*\*\* | Single | Succeeded |  | Not compared: The value is secret, so it is not compared. |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | \*\*\* |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Custom (OMA-URI) > Recovery > PointInTimeRestore

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **EnablePointInTimeRestore** (device) | true | Single | Succeeded |  | Same |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | true |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Templates (legacy profiles) > Update rings

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Automatic update mode** (device) | autoInstallAtMaintenanceTime | Single | Succeeded |  | Same |
| ↳ Contoso update ring (Legacy template) | autoInstallAtMaintenanceTime |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Feature updates deferral period in days** (device) | 0 | Single | Succeeded |  | Same |
| ↳ Contoso update ring (Legacy template) | 0 |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Installation schedule > Active hours end** (device) | 17:00:00.0000000 | Single | Succeeded |  | Same |
| ↳ Contoso update ring (Legacy template) | 17:00:00.0000000 |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Installation schedule > Active hours start** (device) | 08:00:00.0000000 | Single | Succeeded |  | Same |
| ↳ Contoso update ring (Legacy template) | 08:00:00.0000000 |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Quality updates deferral period in days** (device) | Conflict | Conflict | Succeeded |  | Same |
| ↳ Contoso update ring (Legacy template) | 7 |  | Succeeded | Group 'Contoso Devices' (device) |  |
| ↳ Contoso update ring pilot (Legacy template) | 3 |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Templates (legacy profiles) > Wi-Fi > Contoso Wi-Fi

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Pre shared key** (device) | \*\*\* | Single | Succeeded |  | Not compared: The value is secret, so it is not compared. |
| ↳ Contoso Wi-Fi (Legacy template) | \*\*\* |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Ssid** (device) | CONTOSO-TEST | Single | Succeeded |  | Same |
| ↳ Contoso Wi-Fi (Legacy template) | CONTOSO-TEST |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Wifi security type** (device) | wpa2Personal | Single | Succeeded |  | Same |
| ↳ Contoso Wi-Fi (Legacy template) | wpa2Personal |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Templates (legacy profiles) > Windows11 future thing configuration

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Future setting** (device) | on | Single | Succeeded |  | Same |
| ↳ Contoso future profile (Legacy template) | on |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Endpoint security (legacy templates) > Application control > Microsoft Defender Application Control

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **SmartScreen in the shell** (device) | true | Single | Succeeded |  | Same |
| ↳ Contoso app control (older) (Endpoint security (legacy)) | true |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Windows updates > Feature updates

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Feature update version** (device) | Windows 11, version 25H2 | Single | Not reported |  | Same |
| ↳ Contoso feature update 25H2 (Windows update) | Windows 11, version 25H2 |  | Not reported | Group 'Contoso Devices' (device) |  |

### Compliance policies > Contoso kiosk compliance

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Secure boot enabled** (device) | true | Single | Not reported |  | Same |
| ↳ Contoso kiosk compliance (Compliance policy) | true |  | Not reported | Group 'Contoso devices' (device) |  |

### Compliance policies > Contoso Windows compliance

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Bit locker enabled** (device) | true | Single | Error |  | Same |
| ↳ Contoso Windows compliance (Compliance policy) | true |  | Error | Group 'Contoso devices' (device) |  |
| **Os minimum version** (device) | 10.0.26100 | Single | Succeeded |  | Same |
| ↳ Contoso Windows compliance (Compliance policy) | 10.0.26100 |  | Succeeded | Group 'Contoso devices' (device) |  |

### Compliance policies > Default Device Compliance Policy

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Is active** (device) |  | Single | Succeeded |  | Same |
| ↳ Default Device Compliance Policy (Compliance policy) |  |  | Succeeded |  |  |

### Enrollment > Contoso Autopilot profile

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Device name template** (device) | CNT-%SERIAL% | Single | Succeeded |  | Same |
| ↳ Contoso Autopilot profile (Enrollment) | CNT-%SERIAL% |  | Succeeded |  |  |
| **Out of box experience setting > Privacy settings hidden** (device) | true | Single | Succeeded |  | Same |
| ↳ Contoso Autopilot profile (Enrollment) | true |  | Succeeded |  |  |
| **Out of box experience setting > User type** (device) | standard | Single | Succeeded |  | Same |
| ↳ Contoso Autopilot profile (Enrollment) | standard |  | Succeeded |  |  |

### Enrollment > Contoso ESP

| Setting | Value | Outcome | Status | Assignment | Comparison |
| --- | --- | --- | --- | --- | --- |
| **Install progress timeout in minutes** (device) | 60 | Single | Succeeded |  | Same |
| ↳ Contoso ESP (Enrollment) | 60 |  | Succeeded | Group 'Contoso devices' (device) |  |
| **Selected mobile app ids** (device) | Company Portal; app-gone | Single | Succeeded |  | Same |
| ↳ Contoso ESP (Enrollment) | Company Portal; app-gone |  | Succeeded | Group 'Contoso devices' (device) |  |
| **Show installation progress** (device) | true | Single | Succeeded |  | Same |
| ↳ Contoso ESP (Enrollment) | true |  | Succeeded | Group 'Contoso devices' (device) |  |
