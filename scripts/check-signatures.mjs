// Lists the signature status of every .exe and .dll in the build and the installer itself.
// Smart App Control blocks any unsigned one, so all must say "Valid".
// Run: npm run check-signatures

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
if (!fs.existsSync(dist)) {
  console.error("No dist folder. Build first with npm run dist or npm run dist:signed.");
  process.exit(1);
}

const ps = `
$files = @(Get-ChildItem -Path '${dist.replace(/'/g, "''")}' -Recurse -Include *.exe,*.dll | Where-Object { $_.Name -notlike '*__uninstaller*' })
foreach ($f in $files) {
  $s = Get-AuthenticodeSignature $f.FullName
  $who = if ($s.SignerCertificate) { ($s.SignerCertificate.Subject -split ',')[0] -replace '^CN=','' } else { '' }
  '{0}|{1}|{2}' -f $s.Status, $f.FullName.Substring(${dist.length + 1}), $who
}`;
const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8" });
if (r.status !== 0) {
  console.error(r.stderr || "Could not read signatures.");
  process.exit(1);
}

const rows = r.stdout.trim().split(/\r?\n/).filter(Boolean).map((l) => l.split("|"));
let bad = 0;
console.log("\nSignature check");
for (const [status, file, who] of rows) {
  if (status !== "Valid") bad++;
  console.log(`  ${status === "Valid" ? "ok      " : status.padEnd(8)} ${file}${who ? `  (${who})` : ""}`);
}
console.log(bad ? `\n${bad} file(s) not validly signed. Smart App Control will block the app.\n` : "\nEverything is signed.\n");
process.exit(bad ? 1 : 0);
