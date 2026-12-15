import { spawn } from "node:child_process";
import path from "node:path";

// The secret travels only through stdin, never argv, HTTP or diagnostic output.
const copy = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$key = [Console]::In.ReadToEnd()
if (!$key) { exit 1 }
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($key))
$data = New-Object System.Windows.Forms.DataObject
$data.SetText($text, [System.Windows.Forms.TextDataFormat]::UnicodeText)
foreach ($format in 'CanIncludeInClipboardHistory','CanUploadToCloudClipboard') {
  $data.SetData($format, $false, [IO.MemoryStream]::new([byte[]]::new(4)))
}
[System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 5, 100)
`;

/** @param {string} secret */
export async function copyExtensionSecret(secret) {
  if (process.platform !== "win32") throw new Error("WINDOWS_REQUIRED");
  const exe = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  await new Promise((resolve, reject) => {
    const child = spawn(exe, ["-NoProfile", "-NonInteractive", "-STA", "-Command", copy], {
      windowsHide:true, stdio:["pipe", "ignore", "ignore"], timeout:10000,
      env:{ SystemRoot:process.env.SystemRoot, TEMP:process.env.TEMP, TMP:process.env.TMP },
    });
    child.once("error", reject);
    child.stdin.once("error", reject);
    child.once("close", code => code === 0 ? resolve(undefined) : reject(new Error("CLIPBOARD_WRITE_FAILED")));
    child.stdin.end(Buffer.from(secret, "utf8").toString("base64"));
  });
}
