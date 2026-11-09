# Signing the Sarge installer

Windows Smart App Control blocks every unsigned program. To let Sarge install and run, every .exe and .dll in it has to be signed with a certificate Windows trusts. Sarge uses **Azure Artifact Signing** (Microsoft renamed it from Trusted Signing, and older pages still use that name).

The code side is done. These steps are the parts only you can do, because they need your identity and a payment method.

## Before you start

- **Who can sign:** individual developers in the US or Canada. Your Azure billing account must be type *Individual*, and its legal name and address must match the government ID you verify with.
- **What users see:** the publisher name on the certificate is your verified legal name, so Windows will show "Verified publisher: (your legal name)". If someone else (a parent, or later a company) owns the account, their name shows instead.
- **Age:** Azure paid accounts need an adult account holder. If you're under 18, a parent or guardian has to own the account, and their name becomes the publisher.
- **Cost:** about $9.99 a month (Basic, 5,000 signatures). Billing starts when you create the signing account, not when you first sign. Free and trial Azure subscriptions don't work. You need pay-as-you-go.

## Steps

### 1. Azure account
1. Sign up at azure.microsoft.com with a **pay-as-you-go** subscription.
2. Choose the **Individual** account type. Use your legal name and home address exactly as on your ID.

### 2. Create the signing account
1. In the Azure portal, search **Artifact Signing** and choose **Create**.
2. Pick your subscription, make a resource group (e.g. `sarge`), and give the account a name (e.g. `sarge-signing`). Write it down: that's `SARGE_SIGN_ACCOUNT`.
3. Region: **East US** is fine. Pricing tier: **Basic**.
4. After it's created, open it and copy the **Account URI** from the overview page. That's `SARGE_SIGN_ENDPOINT` (for East US it's `https://eus.codesigning.azure.net/`).

If the portal says the resource provider isn't registered, go to *Subscriptions > your subscription > Resource providers*, find **Microsoft.CodeSigning**, and click **Register**.

### 3. Verify your identity
1. On the signing account, open **Access control (IAM)** and give yourself the **Identity Verifier** role for Artifact Signing.
2. Open **Identity validations > New identity > Public > Individual**.
3. Follow the prompts. You'll verify with a government ID. Approval can take a few days.

### 4. Create the certificate profile
1. Once your identity shows **Completed**, open **Certificate profiles > Create > Public Trust**.
2. Name it (e.g. `sarge-public`). That's `SARGE_SIGN_PROFILE`.
3. Select your verified identity.
4. The name on the certificate is your verified legal name. That exact text is `SARGE_SIGN_PUBLISHER`.

### 5. Give the build permission to sign
1. In the portal, open **Microsoft Entra ID > App registrations > New registration**. Name it `sarge-build` and register it.
2. On its overview page, copy **Directory (tenant) ID** (`AZURE_TENANT_ID`) and **Application (client) ID** (`AZURE_CLIENT_ID`).
3. Open **Certificates & secrets > New client secret**. Copy the secret **Value** right away, because it's shown only once (`AZURE_CLIENT_SECRET`).
4. Back on your signing account, open **Access control (IAM) > Add role assignment**. Choose the **Certificate Profile Signer** role for Artifact Signing and assign it to `sarge-build`.

### 6. Build the signed installer
1. In the `sarge` folder, copy `.env.signing.example` to `.env.signing` and fill in all seven values.
2. Run:

```bash
npm run dist:signed
```

The first run installs Microsoft's signing module for PowerShell, which takes a minute. When it finishes, it checks every .exe and .dll and prints `Everything is signed.` The installer is `dist/Sarge-Setup-0.1.0.exe`.

## If something goes wrong

- **The script lists missing settings:** fill them in `.env.signing`.
- **Authentication or 403 errors:** the app registration doesn't have the Certificate Profile Signer role yet, or the secret was copied wrong. Role changes can take a few minutes to apply.
- **Publisher name mismatch:** `SARGE_SIGN_PUBLISHER` must match the certificate exactly, including capitals and accents.
- **Still blocked after signing:** run `npm run check-signatures`. Every file must say `ok`. If they all do and Windows still blocks it, Smart App Control also weighs reputation for brand-new publishers. Tell me what Windows shows and we'll look at it.

## Keep it safe

- Never commit `.env.signing`. It's already in `.gitignore`.
- If the client secret leaks, delete it in the app registration and make a new one.
- Client secrets expire (you pick when, up to 2 years). Put a reminder in your calendar.
