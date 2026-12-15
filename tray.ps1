$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.SystemIcons]::Information
$tray.Text = "Canvas Assistant"
$tray.Visible = $true
$menu = New-Object System.Windows.Forms.ContextMenuStrip
function Open-Canvas { [Console]::WriteLine("open") }
[void]$menu.Items.Add("Open Canvas", $null, { Open-Canvas })
[void]$menu.Items.Add("Snooze 1 hour", $null, { [Console]::WriteLine("snooze") })
[void]$menu.Items.Add("Exit", $null, { [Console]::WriteLine("exit") })
$tray.ContextMenuStrip = $menu
$tray.add_DoubleClick({ Open-Canvas })
$tray.add_BalloonTipShown({ [Console]::WriteLine("shown") })
$tray.add_BalloonTipClicked({ Open-Canvas })
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 500
$reader = New-Object IO.StreamReader([Console]::OpenStandardInput())
$script:line = $reader.ReadLineAsync()
$timer.add_Tick({
 if ($script:line.IsCompleted) {
  $msg = $script:line.Result
  if (!$msg) { [Windows.Forms.Application]::Exit(); return }
  $tray.ShowBalloonTip(8000, "Canvas Assistant", [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($msg)), [Windows.Forms.ToolTipIcon]::Info)
  $script:line = $reader.ReadLineAsync()
 }
})
$timer.Start()
[Console]::WriteLine("ready")
try { [Windows.Forms.Application]::Run() } finally { $tray.Dispose() }
