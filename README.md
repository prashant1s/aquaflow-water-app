# AquaFlow

A water care store for Android and the web, built with Next.js, TypeScript, Capacitor and Firebase. The public [store](https://aquaflow-prashant1s.vercel.app/) and [admin sign-in](https://aquaflow-prashant1s.vercel.app/admin) run on Vercel.

## Try it

Open **Explore offline demo** to preview customer, dealer and admin screens. On mobile, open the menu to change the demo role. The demo uses local sample records. Signed-in users have separate Firestore workspaces and cannot switch roles.

- **Customers** can browse 52 products, inspect photos, search, save contact details, pin a delivery location, order, track fulfilment and schedule a visit.
- **Dealers** apply under the Dealer tab. Approval updates their Firestore role. Wholesale pricing saves 24–28% per unit and items are sold in packs of five.
- **Admins** review orders, update delivery status, approve or reject dealers and move visits from scheduled to complete. Use a separate browser profile to watch orders arrive while a customer shops.
- **Automation** selects a Google Sheets row, creates a Gemini caption and Pollinations image, uploads the file to Buffer, checks Instagram delivery and writes the result back. See [workflow setup](automation/README.md). The supplied schedule starts disabled.

Signed-in pay-on-delivery orders are unpaid and contain product IDs and quantities. The UI derives their value from the catalog. Razorpay test payments require the optional backend. The app does not simulate an online payment. Email, SMS and native push delivery also require provider and server setup.

## Development

Use Node.js 24.12 or newer for the web workspace, a current Android SDK with API 36 and JDK 21 for Android. Use the Node version specified in `functions/package.json` for the optional Functions workspace.

```sh
npm ci
npm run automation:init
npm run dev
```

Open http://localhost:3000. Fill in the Firebase Web identifiers from your project in the ignored `.env.local` file to use real accounts. Check [configuration and testing](docs/production-setup.md) before enabling live services.

```sh
npm run lint
npm run build
npm --prefix functions ci
npm run firebase:check
npm run firebase:build
```

## Android

The Android project is in `android/`. Add the Firebase Android configuration for `com.aquaflow.mobile` to `android/app/google-services.json`. Configure your Android SDK path in `android/local.properties` or set `ANDROID_HOME`. Use `npm run android:apk` on Windows to build the installable debug APK at `release/AquaFlow-debug.apk`. On macOS or Linux run `npm run android:sync`, then `./gradlew assembleDebug` inside `android/`. Android 7 (API 24) or later is required.

## Structure

| Folder | Purpose |
| --- | --- |
| `app/` | Store and admin routes, static export, styling |
| `components/` | Sign-in, workspace views, profile, map and checkout |
| `lib/` | Catalog, Firebase subscriptions, payments and device registration |
| `functions/` | Server-side test order creation, verification and alert handlers |
| `automation/` | Docker configuration, product CSV and n8n template |
| `scripts/` | Local setup, upload tests and cross-account checks |

The catalog uses mock specifications and locally bundled product photography, including AI-generated images. No customer credentials, signing keys, service account files or automation tokens belong in source control.
