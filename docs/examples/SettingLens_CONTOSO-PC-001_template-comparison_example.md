# Template comparison: CONTOSO-PC-001

10.0.26100.2033. Primary user adele@contoso.test. Serial CONTOSO-SN-001. Last sync 11/24/2026, 8:00:00 AM.

Loaded 11/24/2026, 9:00:00 AM, exported 11/24/2026, 9:01:00 AM with Setting Lens for Intune.

Compared with Contoso example template for Windows, Version 1. Same as template 14, Different from template 4, Not set by Intune 4, Compare manually 3. Compares what Intune profiles configure with Microsoft's template. This is not a compliance result.

## Settings of the template

### Browser

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Allow saving passwords in the browser** (device) | Not allowed | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | Not allowed |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Warn before unusual downloads** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Defender

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Allow Archive Scanning** (device) | Conflict | Conflict | Error |  | Different from template. Recommended: Allowed |
| ↳ Contoso Defender baseline (Settings catalog) | Allowed |  | Succeeded | Group 'Contoso Devices' (device) | Same as template |
| ↳ Contoso Defender strict (Settings catalog) | Not allowed |  | Error | All devices (device), filter include 'Corporate devices' = match | Different from template |
| ↳ Contoso custom OMA-URI (Custom OMA-URI) | 1 |  | Succeeded | Group 'Contoso Devices' (device) | Same as template |

### Event log

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Keep old events when the log is full** (device) |  |  |  |  | Not set by Intune. Recommended: On |
| **Record changes to settings** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Record sign-ins** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Size of the event log in MB** (device) | 48 | Single | Succeeded |  | Different from template. Recommended: 96 |
| ↳ Contoso Windows settings (Settings catalog) | 48 |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Lock screen

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Allow notifications on the lock screen** (device) | Not allowed | Duplicate | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | Not allowed |  | Succeeded | Group 'Contoso Devices' (device) | Same as template |
| ↳ Contoso lock screen (Settings catalog) | Not allowed |  | Succeeded | All devices (device) | Same as template |
| **Lock the screen when idle** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Lock the screen when idle > Idle time in minutes** (device) | 20 | Single | Succeeded |  | Different from template. Recommended: 12 |
| ↳ Contoso Windows settings (Settings catalog) | 20 |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Microsoft Edge > Startup

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Startup page URL** (user) | https://a.contoso.test | Single | Succeeded |  | Compare manually |
| ↳ Contoso Edge user (Settings catalog) | https://a.contoso.test |  | Succeeded | Group 'Contoso Users' (user) |  |
| **Startup page URL** (user) | https://b.contoso.test | Single | Succeeded |  | Compare manually |
| ↳ Contoso Edge user (Settings catalog) | https://b.contoso.test |  | Succeeded | Group 'Contoso Users' (user) |  |

### Network

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Block unknown inbound connections** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Connect to the office network at sign-in** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Share files with older devices** (device) | Off | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | Off |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Write a connection log** (device) |  |  |  |  | Not set by Intune. Recommended: On |
| **Write a connection log > Size of the connection log in MB** (device) |  |  |  |  | Not set by Intune. Recommended: 24 |

### Printing

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Allow printers outside the office** (device) | Not allowed | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | Not allowed |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Remote help

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Allow unsolicited remote help** (device) | Not allowed | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | Not allowed |  | Succeeded | Group 'Contoso Devices' (device) |  |

### Sign-in

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Hide the name of the last user** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Show a notice before sign-in** (device) | On | Single | Succeeded |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Text of the sign-in notice** (device) | This device belongs to Contoso. | Single | Succeeded |  | Compare manually |
| ↳ Contoso Windows settings (Settings catalog) | This device belongs to Contoso. |  | Succeeded | Group 'Contoso Devices' (device) |  |
| **Wrong passwords before a pause** (device) | 12 | Single | Succeeded |  | Different from template. Recommended: 7 |
| ↳ Contoso Windows settings (Settings catalog) | 12 |  | Succeeded | Group 'Contoso Devices' (device) |  |

### USB drives

| Setting | Value | Outcome | Status | Assignment | Template |
| --- | --- | --- | --- | --- | --- |
| **Block copying to USB drives** (device) | On | Single | Not reported |  | Same as template |
| ↳ Contoso Windows settings (Settings catalog) | On |  | Not reported | Group 'Contoso Devices' (device) |  |
| **Scan USB drives when they are connected** (device) |  |  |  |  | Not set by Intune. Recommended: On |
