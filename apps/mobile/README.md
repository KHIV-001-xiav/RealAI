# XiAV Mobile (iOS + Android)

This is the native phone client for XiAV, built with Expo SDK 58, React Native and TypeScript. It shares the existing Supabase Auth users and XiAV business records with the web application.

## Phase 1 screens

- Secure email/password sign-in and account creation.
- Create and switch between private business workspaces.
- Today: product, customer, order and low-stock overview.
- Stock: product catalogue, reorder levels, opening balances and received-stock movements.
- Orders: create and review draft orders using the existing `create_order` database function.
- Customers: create and search customer contacts.
- Storefront: configure and publish the public product catalogue, share the store link, review customer order requests, and accept requests into draft orders or decline them.
- Trade Network: publish a supplier profile and stock-backed supply listings, post buyer requirements, send and compare quotations, and progress trade agreements through supplier acceptance, buyer confirmation, dispatch and receipt confirmation.
- Settings: signed-in account, active workspace and sign-out.
- Voice assistant: native iOS/Android speech recognition, spoken responses, read-only business reports, and prepared product/customer/stock actions that require a separate confirmation.

The app does not collect payments, reserve stock, confirm delivery, send external messages or execute autonomous AI actions. These remain deliberately disabled until their permission, approval and audit workflows are implemented.

## Requirements

- Node.js 22.13 or newer.
- npm.
- Expo CLI (invoked with `npx expo`).
- An Android device/emulator or iOS simulator for local testing.
- An Apple Developer account for App Store/TestFlight distribution; a Google Play Console developer account for Play Store distribution.

## Configure Supabase

1. Copy `.env.example` to `.env` in this folder.
2. Set `EXPO_PUBLIC_SUPABASE_URL` to the XiAV development project URL.
3. Replace the placeholder `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` with the project's publishable key from Supabase Dashboard → Project Settings → API Keys.
4. Never use a Supabase secret key or legacy service-role key in this file. Anything prefixed with `EXPO_PUBLIC_` is bundled into the mobile app.
5. In Supabase Dashboard → Authentication → URL Configuration → Additional Redirect URLs, allow `xiav://auth/callback` for native Google sign-in and email confirmation. Also allow `https://xiav.business/auth/callback` for website Google sign-in.
6. Confirm email confirmation is enabled and the email template's confirmation link preserves the redirect URL.

## AI reasoning service

The mobile voice assistant has built-in quick business commands and can also send broader questions to XiAV's server-side reasoning endpoint. EAS `preview` builds and the CI Android test APK use the `xiav-development` Supabase project and intentionally omit `EXPO_PUBLIC_XIAV_API_URL`, keeping onboarding tests away from production business data and the production AI API. EAS `production` builds use the production Supabase project and the public XiAV API origin `https://realai-khaki.vercel.app`. The local `development` profile continues to use the development Supabase values in `.env`; set `EXPO_PUBLIC_XIAV_API_URL` only when you have a development API origin that is reachable from the phone without interactive browser SSO. The phone sends its current Supabase access token over HTTPS; the server validates it and checks membership in the selected workspace. Never put an AI Gateway key in the mobile app.

All `EXPO_PUBLIC_*` values are bundled into the app. The Supabase publishable key is intended for public clients; never use a Supabase secret/service-role key or an AI Gateway key in the phone app.

The expanded AI assistant is read-only. Its tools can inspect the active business workspace's product, stock, order, customer-name and summary records. Product creation, customer creation, stock receipts, order creation, external messages and payments are not exposed as AI tools; use the separate review-and-confirm workflows for supported changes. If the API origin is not configured, built-in mobile commands continue to work and broader questions explain that the AI connection is unavailable.

## Run the phone app

From this directory:

```bash
npm install
npx expo install --fix
npm run typecheck
npm test
npx expo start
```

Scan the QR code with Expo Go for an early UI check, or create a development build for a closer-to-production native test. Use `npm run android` or `npm run ios` only when the relevant native toolchain is installed.

## Build installable packages

XiAV uses Expo Application Services (EAS) to create Android release builds. The production signing key must be managed remotely by Expo; never commit a keystore, `credentials.json`, signing password or private key to Git.

### One-time EAS project setup

Run these commands from this folder (`apps/mobile`) on a computer with Node.js 22.13 or newer:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
```

Sign in to the Expo account that should own XiAV and create/link the `xiav-mobile` EAS project when prompted. EAS writes the real `owner` and `extra.eas.projectId` values into `app.json`. Commit those generated values to GitHub; do not make up a project ID or copy one from another Expo project.

### First permanently signed Android APK

Run:

```bash
npx eas-cli@latest build --platform android --profile production-apk
```

When EAS asks about Android credentials and no keystore exists yet, choose **Generate a new keystore**. EAS stores and manages that signing key remotely for the project. Keep the project and its credentials; do not delete or regenerate the keystore after distributing an app signed with it.

For later installable APK updates, run the same command again. They will use the same remotely managed signing identity, while the remote Android version code is incremented automatically. The earlier GitHub Actions sideload APK used a temporary test key, so it must be uninstalled once before installing the first EAS-signed APK. Later EAS-signed APKs can update that EAS-signed installation normally.

### Store build

For a Google Play release, create an Android App Bundle:

```bash
npx eas-cli@latest build --platform android --profile production
```

The `production` profile remains the store-oriented build; `production-apk` is for controlled direct installation and testing. Both use the same Expo-managed Android signing credentials.

For non-production development testing, use the `preview` profile. It intentionally points to XiAV's development Supabase project, not production.

The iOS bundle identifier and Android package name are currently `com.xiav.app`. Confirm that this identifier is available and matches the final publisher/account before public store distribution.

## Before public store submission

- Test registration, email confirmation, sign-in, sign-out and session restoration on physical iOS and Android devices.
- Add secure in-app account deletion, including server-side identity deletion and a documented retention policy for business records and audit obligations.
- Complete privacy policy, support contact, data-safety/privacy labels, screenshots, age rating and store listing.
- Review permissions and remove any that are not needed.
- Exercise workspace isolation with two separate accounts and verify that one business cannot read or modify another business's records.
- Check app icons and splash screens at final device resolutions.
- Provision the Apple and Google developer accounts and their signing credentials.
- Google sign-in is available on Android and the web using Supabase OAuth and the `xiav://auth/callback` app link. Add both `xiav://auth/callback` and `https://xiav.business/auth/callback` to the Production Supabase Auth redirect allowlist. For iOS distribution, review Apple's current sign-in rules and add Sign in with Apple where required.

## Current boundary

The native client source has been added to the `mobile/phase-1-native-client` branch of the existing XiAV repository. It still needs dependency installation, type-check/build verification and device testing before it should be treated as a release candidate.

## Voice assistant

The Today screen contains XiAV's voice-first assistant. The microphone starts only after a direct user tap and requests microphone/speech permissions. The app uses the native iOS and Android speech-recognition services through `expo-speech-recognition`; the transcript is then interpreted by the mobile command handler. XiAV does not persist a voice recording in this flow. Speech services may have their own network/on-device processing behaviour, depending on the handset and system configuration.

Use a custom Expo development build or production build for this feature; Expo Go does not include the third-party native speech module. The app configuration installs the plugin and declares the microphone/speech permission messages. Regenerate native projects only when intentionally doing native prebuild work.

When the phone speech service returns a final transcript, XiAV now prepares the matching read-only response or opens the relevant review form automatically. The user does not have to tap “Run request” after speaking. Product, customer and stock changes still require the user to inspect and confirm the form; no database write is triggered directly by the speech-recognition event.

The mobile command handler currently supports operational summaries (stock, low stock, individual product quantity, orders/sales, customers and business overview), plus preparing a product form, customer form or stock receipt.

For product entry, XiAV can parse structured details from natural speech, including the product name, quantity and unit, selling price, cost price, category, SKU, reorder level and opening stock when those details are spoken clearly. For example: “Add 100 bunches of matooke at UGX 40,000.” XiAV generates an editable SKU when one is not supplied. The parsed details are placed into the product form for the owner to review; nothing is saved until the user confirms.

Product and opening stock are saved together through the existing permission-checked `create_product_with_opening_stock` database function. This keeps both records in one database transaction: either both are saved or neither is saved. A missing selling price must be entered in the form before saving.

This is structured command parsing, not yet an open-ended LLM conversation or an autonomous AI worker. Customer and stock-receipt changes also remain subject to review and confirmation.
