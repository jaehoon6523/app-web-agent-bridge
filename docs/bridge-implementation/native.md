---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 5.4 운영체제 연동 · 검증 스크립트

[전체 명세](README.md)

## 5.4.1 start-live.cmd

| 행 | 입력 · 분기 · 외부 명령 · 결과 |
|---|---|
| 1 | <code>@echo off</code> |
| 2 | <code>cd /d "%~dp0"</code> |
| 3 | <code>node scripts/start-live.mjs</code> |

## 5.4.2 src/repository/folder-picker.cs

| 행 | 입력 · 분기 · 외부 명령 · 결과 |
|---|---|
| 1 | <code>using System;</code> |
| 2 | <code>using System.Runtime.InteropServices;</code> |
| 4 | <code>namespace Bridge {</code> |
| 6 | <code>&#91;ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)&#93;</code> |
| 7 | <code>public interface IFileDialog {</code> |
| 8 | <code>&#91;PreserveSig&#93; int Show(IntPtr owner);</code> |
| 9 | <code>void SetFileTypes(uint count, IntPtr filters);</code> |
| 10 | <code>void SetFileTypeIndex(uint index);</code> |
| 11 | <code>void GetFileTypeIndex(out uint index);</code> |
| 12 | <code>void Advise(IntPtr events, out uint cookie);</code> |
| 13 | <code>void Unadvise(uint cookie);</code> |
| 14 | <code>void SetOptions(uint options);</code> |
| 15 | <code>void GetOptions(out uint options);</code> |
| 16 | <code>void SetDefaultFolder(IShellItem folder);</code> |
| 17 | <code>void SetFolder(IShellItem folder);</code> |
| 18 | <code>void GetFolder(out IShellItem folder);</code> |
| 19 | <code>void GetCurrentSelection(out IShellItem item);</code> |
| 20 | <code>void SetFileName(&#91;MarshalAs(UnmanagedType.LPWStr)&#93; string name);</code> |
| 21 | <code>void GetFileName(out IntPtr name);</code> |
| 22 | <code>void SetTitle(&#91;MarshalAs(UnmanagedType.LPWStr)&#93; string title);</code> |
| 23 | <code>void SetOkButtonLabel(&#91;MarshalAs(UnmanagedType.LPWStr)&#93; string label);</code> |
| 24 | <code>void SetFileNameLabel(&#91;MarshalAs(UnmanagedType.LPWStr)&#93; string label);</code> |
| 25 | <code>void GetResult(out IShellItem item);</code> |
| 28 | <code>&#91;ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)&#93;</code> |
| 29 | <code>public interface IShellItem {</code> |
| 30 | <code>void BindToHandler(IntPtr context, ref Guid handler, ref Guid iid, out IntPtr value);</code> |
| 31 | <code>void GetParent(out IShellItem parent);</code> |
| 32 | <code>void GetDisplayName(uint kind, out IntPtr name);</code> |
| 33 | <code>void GetAttributes(uint mask, out uint attributes);</code> |
| 34 | <code>void Compare(IShellItem other, uint hint, out int order);</code> |
| 37 | <code>public static class NativeFolderPicker {</code> |
| 38 | <code>public static string Show(IntPtr owner) {</code> |
| 39 | <code>var dialog = (IFileDialog)Activator.CreateInstance(Type.GetTypeFromCLSID(</code> |
| 40 | <code>new Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")));</code> |
| 41 | <code>IShellItem item = null;</code> |
| 42 | <code>IntPtr name = IntPtr.Zero;</code> |
| 43 | <code>try {</code> |
| 44 | <code>uint options;</code> |
| 45 | <code>dialog.GetOptions(out options);</code> |
| 47 | <code>dialog.SetOptions(options &#124; 0x20u &#124; 0x40u &#124; 0x800u &#124; 0x8u);</code> |
| 48 | <code>dialog.SetTitle("프로젝트 폴더 선택");</code> |
| 49 | <code>dialog.SetOkButtonLabel("이 폴더 선택");</code> |
| 50 | <code>int result = dialog.Show(owner);</code> |
| 51 | <code>if (result == unchecked((int)0x800704C7)) return null; // User cancelled.</code> |
| 52 | <code>Marshal.ThrowExceptionForHR(result);</code> |
| 53 | <code>dialog.GetResult(out item);</code> |
| 54 | <code>item.GetDisplayName(0x80058000u, out name); // SIGDN_FILESYSPATH</code> |
| 55 | <code>return Marshal.PtrToStringUni(name);</code> |
| 56 | <code>} finally {</code> |
| 57 | <code>if (name != IntPtr.Zero) Marshal.FreeCoTaskMem(name);</code> |
| 58 | <code>if (item != null) Marshal.FinalReleaseComObject(item);</code> |
| 59 | <code>Marshal.FinalReleaseComObject(dialog);</code> |

## 5.4.3 scripts/run-delivery-ux-verification.ps1

| 행 | 입력 · 분기 · 외부 명령 · 결과 |
|---|---|
| 2 | <code>$ErrorActionPreference = 'Continue'</code> |
| 3 | <code>$root = Split-Path -Parent $PSScriptRoot</code> |
| 4 | <code>$log = Join-Path $root 'test-latest.log'</code> |
| 5 | <code>Push-Location $root</code> |
| 6 | <code>try {</code> |
| 7 | <code>$base = (git rev-parse HEAD 2&gt;&amp;1 &#124; Out-String).Trim()</code> |
| 8 | <code>$status = (git status --porcelain=v1 2&gt;&amp;1 &#124; Out-String).Trim()</code> |
| 9 | <code>$statusText = if (&#91;string&#93;::IsNullOrWhiteSpace($status)) { '(clean)' } else { $status }</code> |
| 10 | <code>@("Delivery UX verification", "UTC: $((Get-Date).ToUniversalTime().ToString('o'))",</code> |
| 11 | <code>"Local HEAD: $base", "Node: $(node --version)", "Working tree:", $statusText, '') &#124;</code> |
| 12 | <code>Set-Content -Path $log -Encoding utf8</code> |
| 13 | <code>$script:failed = $false</code> |
| 14 | <code>function Invoke-Logged($label, $command) {</code> |
| 15 | <code>Add-Content -Path $log -Value "&#96;n=== $label ===" -Encoding utf8</code> |
| 16 | <code>&amp; cmd.exe /d /s /c $command 2&gt;&amp;1 &#124; ForEach-Object {</code> |
| 17 | <code>$line = "$_"</code> |
| 18 | <code>Write-Output $line</code> |
| 19 | <code>Add-Content -Path $log -Value $line -Encoding utf8</code> |
| 21 | <code>$code = $LASTEXITCODE</code> |
| 22 | <code>Add-Content -Path $log -Value "Exit code &#91;$label&#93;: $code" -Encoding utf8</code> |
| 23 | <code>if ($code -ne 0) { $script:failed = $true }</code> |
| 25 | <code>Invoke-Logged 'UI mock tests' 'node --test tests/delivery-recovery-ui.test.js'</code> |
| 26 | <code>Invoke-Logged 'Recovery contract tests' 'node --experimental-sqlite --test tests/delivery-terminal-reconciliation.test.js tests/delivery-terminal-http.test.js tests/extension-delivery-review.test.js'</code> |
| 27 | <code>Invoke-Logged 'Platform regression' 'npm run test:platform'</code> |
| 28 | <code>Invoke-Logged 'Full verification (check, browser, native extension, browser platform, controlled E2E)' 'npm run verify:all'</code> |
| 29 | <code>if ($script:failed) { exit 1 }</code> |
| 30 | <code>} finally {</code> |
| 31 | <code>Pop-Location</code> |

## 5.4.4 scripts/run-extension-pairing-verification.ps1

| 행 | 입력 · 분기 · 외부 명령 · 결과 |
|---|---|
| 1 | <code>$ErrorActionPreference = 'Stop'</code> |
| 2 | <code>Set-Location (Resolve-Path (Join-Path $PSScriptRoot '..'))</code> |
| 3 | <code>$logDirectory = Join-Path (Get-Location) '.agent-controller\diagnostics'</code> |
| 4 | <code>New-Item -ItemType Directory -Path $logDirectory -Force &#124; Out-Null</code> |
| 5 | <code>$log = Join-Path $logDirectory 'extension-pairing-verification-latest.log'</code> |
| 6 | <code>Set-Content -Path $log -Value "Verification started: $(Get-Date -Format o)&#96;nNode: $(node --version)&#96;n" -Encoding UTF8</code> |
| 8 | <code>function Invoke-Verification(&#91;string&#93;$Name, &#91;string&#91;&#93;&#93;$Arguments) {</code> |
| 9 | <code>Add-Content -Path $log -Value "&#96;n== $Name ==" -Encoding UTF8</code> |
| 10 | <code>&amp; $Arguments&#91;0&#93; $Arguments&#91;1..($Arguments.Length - 1)&#93; 2&gt;&amp;1 &#124;</code> |
| 11 | <code>ForEach-Object { $_.ToString() } &#124; Tee-Object -FilePath $log -Append</code> |
| 12 | <code>if ($LASTEXITCODE -ne 0) {</code> |
| 13 | <code>Add-Content -Path $log -Value "FAILED: $Name (exit $LASTEXITCODE)" -Encoding UTF8</code> |
| 14 | <code>throw "Verification failed: $Name. See $log"</code> |
| 18 | <code>try {</code> |
| 19 | <code>Invoke-Verification 'pairing and reconnect tests' @('node', '--experimental-sqlite', '--test',</code> |
| 20 | <code>'--experimental-test-isolation=none', 'tests/extension-pairing.test.js',</code> |
| 21 | <code>'tests/extension-pairing-http.test.js', 'tests/extension-reconnect.test.js')</code> |
| 22 | <code>Invoke-Verification 'repository check' @('npm', 'run', 'check')</code> |
| 23 | <code>Add-Content -Path $log -Value "&#96;nPASS: $(Get-Date -Format o)" -Encoding UTF8</code> |
| 24 | <code>Write-Host "Latest verification log: $log"</code> |
| 25 | <code>} catch {</code> |
| 26 | <code>Write-Host "Latest verification log: $log"</code> |
| 27 | <code>exit 1</code> |

## 5.4.5 scripts/run-preparation-tab-ux-verification.ps1

| 행 | 입력 · 분기 · 외부 명령 · 결과 |
|---|---|
| 1 | <code>param(&#91;string&#93;$ChromePath = $env:CHROME_PATH, &#91;switch&#93;$FullRegression)</code> |
| 2 | <code>$ErrorActionPreference = 'Stop'</code> |
| 3 | <code>$root = Split-Path $PSScriptRoot -Parent</code> |
| 4 | <code>Set-Location $root</code> |
| 5 | <code>$log = Join-Path $root 'preparation-tab-ux-verification-latest.log'</code> |
| 6 | <code>"Started: $(&#91;DateTime&#93;::UtcNow.ToString('o'))" &#124; Set-Content -Encoding utf8 $log</code> |
| 7 | <code>function Invoke-Logged(&#91;string&#93;$Program, &#91;string&#91;&#93;&#93;$Arguments) {</code> |
| 8 | <code>"RUN: $Program $($Arguments -join ' ')" &#124; Tee-Object -FilePath $log -Append</code> |
| 9 | <code>$previousPreference = $ErrorActionPreference</code> |
| 10 | <code>$ErrorActionPreference = "Continue"</code> |
| 11 | <code>try { &amp; $Program @Arguments 2&gt;&amp;1 &#124; Tee-Object -FilePath $log -Append; $code = $LASTEXITCODE }</code> |
| 12 | <code>finally { $ErrorActionPreference = $previousPreference }</code> |
| 13 | <code>if ($code -ne 0) { throw "Verification failed ($code): $Program" }</code> |
| 15 | <code>try {</code> |
| 16 | <code>Invoke-Logged 'git' @('rev-parse', 'HEAD')</code> |
| 17 | <code>Invoke-Logged 'node' @('--version')</code> |
| 18 | <code>Invoke-Logged 'node' @('scripts/lint.js')</code> |
| 19 | <code>Invoke-Logged 'node' @('scripts/architecture-check.js')</code> |
| 20 | <code>Invoke-Logged 'npm.cmd' @('run', 'typecheck')</code> |
| 21 | <code>'TARGETED: START' &#124; Tee-Object -FilePath $log -Append</code> |
| 22 | <code>Invoke-Logged 'node' @('--test', 'tests/preparation-tab-choice.test.js', 'tests/preparation-tab-focus.test.js', 'tests/diagnostic-export.test.js', 'tests/extension-delivery-review.test.js', 'tests/flexible-tab-recovery.test.js', 'tests/preparation-stale-tab-integration.test.js', 'tests/preparation-api.test.js', 'tests/public/workflow-runtime.test.js')</code> |
| 23 | <code>'TARGETED: PASS' &#124; Tee-Object -FilePath $log -Append</code> |
| 24 | <code>if ($FullRegression) { Invoke-Logged 'npm.cmd' @('run', 'check'); 'FULL_REGRESSION: PASS' &#124; Tee-Object -FilePath $log -Append }</code> |
| 25 | <code>else { 'FULL_REGRESSION: NOT_RUN (use -FullRegression)' &#124; Tee-Object -FilePath $log -Append }</code> |
| 26 | <code>if (-not $ChromePath) {</code> |
| 27 | <code>foreach ($candidate in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")) {</code> |
| 28 | <code>if (Test-Path $candidate) { $ChromePath = $candidate; break }</code> |
| 31 | <code>if ($ChromePath -and (Test-Path $ChromePath)) {</code> |
| 32 | <code>$env:CHROME_PATH = $ChromePath</code> |
| 33 | <code>Invoke-Logged 'node' @('scripts/preparation-tab-ux-browser.mjs')</code> |
| 34 | <code>} else { throw 'Chrome executable not found. Supply -ChromePath; browser verification has not passed.' }</code> |
| 35 | <code>'PASS: targeted contracts and local browser fixture. Installed extension and real ChatGPT flow NOT VERIFIED.' &#124; Tee-Object -FilePath $log -Append</code> |
| 36 | <code>} catch {</code> |
| 37 | <code>"FAIL: $($_.Exception.Message)" &#124; Tee-Object -FilePath $log -Append</code> |
| 38 | <code>exit 1</code> |

## 5.4.6 scripts/run-windows-direct-reload.ps1

| 행 | 입력 · 분기 · 외부 명령 · 결과 |
|---|---|
| 2 | <code>&#91;CmdletBinding()&#93;</code> |
| 3 | <code>param(&#91;switch&#93;$Manual, &#91;switch&#93;$NoOpen)</code> |
| 4 | <code>$ErrorActionPreference = 'Stop'</code> |
| 7 | <code>if (Test-Path Variable:PSNativeCommandUseErrorActionPreference) { $PSNativeCommandUseErrorActionPreference = $false }</code> |
| 8 | <code>$previousRunId = $env:BRIDGE_VERIFICATION_RUN_ID</code> |
| 9 | <code>$runId = &#91;guid&#93;::NewGuid().ToString('N')</code> |
| 10 | <code>$env:BRIDGE_VERIFICATION_RUN_ID = $runId</code> |
| 11 | <code>$exitCode = 2</code> |
| 12 | <code>try {</code> |
| 13 | <code>$root = (git rev-parse --show-toplevel 2&gt;$null)</code> |
| 14 | <code>if ($LASTEXITCODE -ne 0 -or -not $root) { throw 'Run from the app-web-agent-bridge checkout.' }</code> |
| 15 | <code>$root = $root.Trim()</code> |
| 16 | <code>$entry = Join-Path $root 'scripts/windows-diagnostics.mjs'</code> |
| 17 | <code>if (-not (Test-Path -LiteralPath $entry)) { throw 'Wrong checkout: diagnostics entry not found.' }</code> |
| 18 | <code>$dir = Join-Path $root '.agent-controller'</code> |
| 19 | <code>if ($env:BRIDGE_VERIFICATION_OUTPUT) { $dir = &#91;IO.Path&#93;::GetFullPath($env:BRIDGE_VERIFICATION_OUTPUT) }</code> |
| 20 | <code>$arguments = @($entry)</code> |
| 21 | <code>if ($Manual) { $arguments += '--manual' }</code> |
| 22 | <code>$invokedAtMs = &#91;DateTimeOffset&#93;::UtcNow.ToUnixTimeMilliseconds()</code> |
| 23 | <code>&amp; node @arguments</code> |
| 24 | <code>$exitCode = $LASTEXITCODE</code> |
| 25 | <code>$receipt = Join-Path $dir 'latest-windows-diagnostics.json'</code> |
| 26 | <code>$log = Join-Path $dir 'latest-windows-diagnostics.log'</code> |
| 27 | <code>if (-not (Test-Path -LiteralPath $receipt)) { throw 'This run did not create a diagnostics result.' }</code> |
| 28 | <code>$result = Get-Content -LiteralPath $receipt -Raw &#124; ConvertFrom-Json</code> |
| 29 | <code>if ($result.verificationRunId -ne $runId -or $result.scope -ne 'windows-diagnostics/regression+ack+minimal-reload' -or</code> |
| 30 | <code>$result.terminal -ne $true -or $result.exitCode -ne $exitCode) { throw 'Current run receipt identity/scope/termination mismatch.' }</code> |
| 31 | <code>if (-not $result.startedAt -or -not $result.finishedAt -or -not $result.generatedAt) { throw 'Current result generation metadata missing.' }</code> |
| 32 | <code>$startedMs = (&#91;DateTimeOffset&#93;$result.startedAt).ToUnixTimeMilliseconds()</code> |
| 33 | <code>$finishedMs = (&#91;DateTimeOffset&#93;$result.finishedAt).ToUnixTimeMilliseconds()</code> |
| 34 | <code>$generatedMs = (&#91;DateTimeOffset&#93;$result.generatedAt).ToUnixTimeMilliseconds()</code> |
| 35 | <code>if ($startedMs -lt $invokedAtMs -or $finishedMs -lt $startedMs -or $generatedMs -lt $finishedMs) { throw 'Current result timestamps are invalid.' }</code> |
| 36 | <code>$result.stages &#124; Select-Object name,status,startedAt,finishedAt &#124; Format-Table</code> |
| 37 | <code>Write-Host "Run: $runId &#124; Native bridge function: $($result.bridgeFunction)"</code> |
| 38 | <code>Write-Host "Next: $($result.nextAction)"</code> |
| 39 | <code>Write-Host "Log: $log"</code> |
| 40 | <code>Write-Host "Result: $receipt"</code> |
| 41 | <code>if (-not $NoOpen) {</code> |
| 42 | <code>if (Test-Path -LiteralPath $log) { &amp; notepad.exe $log }</code> |
| 43 | <code>&amp; notepad.exe $receipt</code> |
| 45 | <code>} catch {</code> |
| 46 | <code>Write-Error -ErrorAction Continue $_</code> |
| 47 | <code>$exitCode = 2</code> |
| 48 | <code>} finally {</code> |
| 49 | <code>if ($null -eq $previousRunId) { Remove-Item Env:BRIDGE_VERIFICATION_RUN_ID -ErrorAction SilentlyContinue }</code> |
| 50 | <code>else { $env:BRIDGE_VERIFICATION_RUN_ID = $previousRunId }</code> |
| 52 | <code>exit $exitCode</code> |
