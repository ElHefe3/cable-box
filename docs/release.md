# Releasing the Android app

A pushed tag such as `v0.1.0` runs `.github/workflows/release.yml` on a GitHub-hosted runner. It builds a release APK for arm64 phones, signs it when the signing secrets exist, and attaches it to a GitHub Release with a SHA-256 file. Without the secrets it still builds and uploads an **unsigned** APK as a workflow artifact, which cannot be installed but proves the pipeline works. Run it by hand with **Actions, release, Run workflow**.

Release builds block plain HTTP. The server address must be HTTPS before a release build can talk to it. Debug builds allow HTTP for development.

## One-time setup (owner)

The signing key is the identity of the app. Keep it out of the repository and back it up: losing it means a new package identity.

1. Create the key on your own computer (any JDK):

   ```powershell
   keytool -genkeypair -v -keystore cables-release.keystore -alias cables -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Encode it for GitHub and add four repository secrets (Settings, Secrets and variables, Actions):

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("cables-release.keystore"))
   ```

   | Secret | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | the base64 text from the command above |
   | `ANDROID_KEYSTORE_PASSWORD` | the store password you chose |
   | `ANDROID_KEY_ALIAS` | `cables` |
   | `ANDROID_KEY_PASSWORD` | the key password you chose |

3. Note the certificate fingerprint for Google registration (ADR 0002 section 7, ticket `decl-blr.75`):

   ```powershell
   keytool -list -v -keystore cables-release.keystore -alias cables
   ```

## Making a release

```powershell
git tag v0.1.0
git push origin v0.1.0
```

Check the build in the Actions tab, then install the APK from the Release page. For installs on your own phone, `adb install` needs no verification from Google.
