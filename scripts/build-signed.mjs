// Builds the Windows installer and signs every .exe and .dll with Azure Artifact Signing.
// Settings come from .env.signing (see .env.signing.example and SIGNING.md).
// Run: npm run dist:signed

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const REQUIRED = {
  AZURE_TENANT_ID: "Directory (tenant) ID of your app registration",
  AZURE_CLIENT_ID: "Application (client) ID of your app registration",
  AZURE_CLIENT_SECRET: "Client secret value of your app registration",
  SARGE_SIGN_ENDPOINT: "Artifact Signing endpoint for your account's region, e.g. https://eus.codesigning.azure.net/",
  SARGE_SIGN_ACCOUNT: "Artifact Signing account name",
  SARGE_SIGN_PROFILE: "Certificate profile name",
  SARGE_SIGN_PUBLISHER: "Publisher name exactly as on the certificate (your verified legal name)",
};

const missing = Object.entries(REQUIRED).filter(([k]) => !process.env[k]?.trim());
if (missing.length) {
  console.error("\nCan't sign yet. Add these to .env.signing:\n");
  for (const [k, why] of missing) console.error(`  ${k.padEnd(22)} ${why}`);
  console.error("\nSee SIGNING.md for where each value comes from.\n");
  process.exit(1);
}

const env = (k) => process.env[k].trim();
const args = [
  path.join(root, "node_modules", "electron-builder", "cli.js"),
  "--win", "nsis",
  `-c.win.azureSignOptions.endpoint=${env("SARGE_SIGN_ENDPOINT")}`,
  `-c.win.azureSignOptions.codeSigningAccountName=${env("SARGE_SIGN_ACCOUNT")}`,
  `-c.win.azureSignOptions.certificateProfileName=${env("SARGE_SIGN_PROFILE")}`,
  `-c.win.azureSignOptions.publisherName=${env("SARGE_SIGN_PUBLISHER")}`,
];

console.log("Building and signing Sarge...");
const build = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
if (build.status !== 0) {
  console.error("\nBuild or signing failed. The error above usually names the setting that's wrong.");
  process.exit(build.status ?? 1);
}

// Smart App Control needs every binary signed. Check them all.
const check = spawnSync(process.execPath, [path.join(root, "scripts", "check-signatures.mjs")], { cwd: root, stdio: "inherit" });
process.exit(check.status ?? 1);
