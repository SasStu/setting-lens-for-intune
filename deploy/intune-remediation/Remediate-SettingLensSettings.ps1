<#
    Remediate-SettingLensSettings.ps1
    Setting Lens for Intune: managed extension settings, REMEDIATION script.

    Intune Remediation remediation script. Run as SYSTEM in 64-bit PowerShell.
    Rewrites the managed settings of the extension (the "3rdparty" extension policy) for every browser
    and extension id below, so they hold exactly the configured values, then checks the result.
    The browsers pick the change up within minutes (edge://policy or chrome://policy, "Reload policies").

    Exit codes:
      0  remediated
      1  failed (the output line says why)
#>
# ======================================================================
# CONFIG: KEEP THIS BLOCK THE SAME IN Detect-SettingLensSettings.ps1
# ======================================================================
# The managed settings (schema: src/managed-schema.json). $null leaves a setting unmanaged:
# users can set it in the options page.
$Settings = [ordered]@{
    clientId       = ''      # Application (client) ID of the app registration, a GUID
    tenantId       = ''      # Directory (tenant) ID (a GUID) or a verified domain
    cacheHours     = $null   # Category cache lifetime in hours, for example 24
    backgroundTabs = $null   # $true or $false: admin center links in background tabs
    sections       = $null   # Optional sections, for example @('apps', 'scripts', 'enrollment', 'appProtection'); @() for none
}

# Extension ids: Chrome Web Store (also when Edge installs from there), Edge Add-ons, GitHub build.
# Remove the ones you do not use.
$ExtensionIds = @(
    'laffggcndpfiefkcphfdmndahkibldab'
    'mgdllinncocoihfghcaeaegklackdjhj'
    'ocmmcfgghgjollibdcoojhdioebpiobd'
)

# Policy keys of the browsers.
$BrowserRoots = [ordered]@{
    Edge   = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge'
    Chrome = 'HKLM:\SOFTWARE\Policies\Google\Chrome'
}
# ======================================================================
# END CONFIG
# ======================================================================

# ======================================================================
# SHARED: KEEP THIS BLOCK THE SAME IN Detect-SettingLensSettings.ps1
# ======================================================================
$SectionNames = @('apps', 'scripts', 'enrollment', 'appProtection')

function Get-ConfigProblems {
    $p = @()
    if ("$($Settings.clientId)" -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') { $p += 'clientId is not a GUID' }
    if ("$($Settings.tenantId)" -notmatch '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|(?=.{4,253}$)([A-Za-z0-9-]+\.)+[A-Za-z]{2,})$') { $p += 'tenantId is neither a GUID nor a domain' }
    if ($null -ne $Settings.cacheHours -and -not ($Settings.cacheHours -is [int] -and $Settings.cacheHours -gt 0)) { $p += 'cacheHours is not a positive integer' }
    if ($null -ne $Settings.backgroundTabs -and $Settings.backgroundTabs -isnot [bool]) { $p += 'backgroundTabs is not $true or $false' }
    if ($null -ne $Settings.sections) {
        $unknown = @(@($Settings.sections) | Where-Object { $SectionNames -cnotcontains $_ })
        if ($unknown.Count) { $p += "sections has unknown names: $($unknown -join ', ')" }
    }
    return , $p
}

# The registry values to write: Key '' is the policy key itself, 'sections' its list subkey
# (a list is a subkey with the values 1, 2, 3, ...).
function Get-DesiredEntries {
    $e = @()
    foreach ($name in $Settings.Keys) {
        $v = $Settings[$name]
        if ($null -eq $v) { continue }
        if ($name -eq 'sections') {
            $i = 0
            foreach ($s in @($v)) { $i++; $e += [pscustomobject]@{ Key = 'sections'; Name = "$i"; Kind = 'String'; Data = [string]$s } }
        } elseif ($v -is [bool]) {
            $e += [pscustomobject]@{ Key = ''; Name = $name; Kind = 'DWord'; Data = [int]$v }
        } elseif ($v -is [int]) {
            $e += [pscustomobject]@{ Key = ''; Name = $name; Kind = 'DWord'; Data = $v }
        } else {
            $e += [pscustomobject]@{ Key = ''; Name = $name; Kind = 'String'; Data = "$v".Trim() }
        }
    }
    return , $e
}

# What differs between a policy key and the configured settings; empty when they match.
function Get-KeyProblems([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return , @('missing') }
    $p = @()
    $want = Get-DesiredEntries
    $wantSections = $null -ne $Settings.sections
    foreach ($sub in @('', 'sections')) {
        $full = if ($sub) { "$Path\$sub" } else { $Path }
        $prefix = if ($sub) { "$sub\" } else { '' }
        if ($sub) {
            $exists = Test-Path -LiteralPath $full
            if (-not $wantSections) { if ($exists) { $p += 'sections not configured' }; continue }
            if (-not $exists) { $p += 'sections missing'; continue }
        }
        $wantHere = @($want | Where-Object { $_.Key -eq $sub })
        $item = Get-Item -LiteralPath $full
        $names = @($item.GetValueNames())
        foreach ($w in $wantHere) {
            if ($names -notcontains $w.Name) { $p += "$prefix$($w.Name) missing"; continue }
            $kind = $item.GetValueKind($w.Name).ToString()
            $data = $item.GetValue($w.Name, $null, 'DoNotExpandEnvironmentNames')
            if ($kind -ne $w.Kind -or "$data" -cne "$($w.Data)") { $p += "$prefix$($w.Name) differs" }
        }
        $wantNames = @($wantHere | ForEach-Object { $_.Name })
        foreach ($n in $names) { if ($wantNames -notcontains $n) { $p += "$prefix$(if ($n) { $n } else { '(default)' }) not configured" } }
    }
    foreach ($k in @((Get-Item -LiteralPath $Path).GetSubKeyNames() | Where-Object { $_ -ne 'sections' })) { $p += "$k\ not configured" }
    return , $p
}

function Get-PolicyPath([string]$Root, [string]$Id) { "$Root\3rdparty\extensions\$Id\policy" }
# ======================================================================
# END SHARED
# ======================================================================

try {
    $config = Get-ConfigProblems
    if ($config.Count) { Write-Output "Failed: the script config is invalid ($($config -join '; '))"; exit 1 }

    $want = Get-DesiredEntries
    foreach ($browser in $BrowserRoots.Keys) {
        foreach ($id in $ExtensionIds) {
            $path = Get-PolicyPath $BrowserRoots[$browser] $id
            # Start from an empty key, so values that are no longer configured go away.
            if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
            New-Item -Path $path -Force | Out-Null
            if ($null -ne $Settings.sections) { New-Item -Path "$path\sections" -Force | Out-Null }
            foreach ($w in $want) {
                $target = if ($w.Key) { "$path\$($w.Key)" } else { $path }
                New-ItemProperty -LiteralPath $target -Name $w.Name -PropertyType $w.Kind -Value $w.Data -Force | Out-Null
            }
        }
    }

    $problems = @()
    foreach ($browser in $BrowserRoots.Keys) {
        foreach ($id in $ExtensionIds) {
            $kp = Get-KeyProblems (Get-PolicyPath $BrowserRoots[$browser] $id)
            if ($kp.Count) { $problems += "$browser $id`: $($kp -join ', ')" }
        }
    }
    if ($problems.Count) { Write-Output "Failed: $($problems -join ' | ')"; exit 1 }
    Write-Output "Remediated: $($BrowserRoots.Count) browser(s) x $($ExtensionIds.Count) extension id(s)"
    exit 0
} catch {
    Write-Output "Failed: $($_.Exception.Message)"
    exit 1
}
