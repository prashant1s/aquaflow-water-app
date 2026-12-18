# AquaFlow configuration and verification

## Sign-in and data

1. In Firebase, enable Email/Password authentication and create Firestore. Register a Web app. Copy the six public identifiers listed in `.env.example` to `.env.local`. Add the Android app with package name `com.aquaflow.mobile`. Keep its downloaded `google-services.json` in `android/app/` on the build computer only.
2. Run `firebase login` and `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. The app scopes read queries by user ID and sorts them on the client. No additional indexes are required for these queries.
3. Create your own customer login. A trusted project owner must confirm its UID in Firebase Authentication and update just the `role` field on the matching `users/{uid}` document to `admin` in the console. Avoid assigning privileges based on a display name. Keep the administrator password private.
4. Open `/admin` in a separate browser profile. An applicant can create an account under Dealer. Approval changes both the application and user record in a single write batch. Each dealer quantity must be a multiple of five. Orders support up to 12 distinct lines of 100 units each.
5. Build with `npm run build`. Vercel serves the static `out/` directory with clean URLs. For a new Vercel import use the Other preset with the included `vercel.json`. Configure the same public Web identifiers before the build. Rebuild the web and Android apps after changing public environment values.

## Local verification

Install Firebase CLI, Java 21+, Python Playwright and Chromium. In separate terminals from the project root, run the emulators and the development server. PowerShell example follows.

```powershell
firebase emulators:start --only "auth,firestore" --project demo-aquaflow
```

```powershell
$env:NEXT_PUBLIC_USE_EMULATORS="true"
$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID="demo-aquaflow"
$env:NEXT_PUBLIC_FIREBASE_API_KEY="demo-only"
$env:NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="demo-aquaflow.firebaseapp.com"
$env:NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="demo-aquaflow.appspot.com"
$env:NEXT_PUBLIC_FIREBASE_APP_ID="1:123:web:abc"
$env:NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="123"
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3107
```

In a third terminal run `node scripts/test-firestore.mjs` and `python scripts/test-workspaces.py`. The tests create disposable emulator accounts. They check ownership, rejected role escalation, unpaid-only order creation, cart limits, the delivery pin, status updates, service visits and dealer approval. The browser test uses a mobile viewport and blocks remote requests. It cannot verify real map tiles, a bank payment or receipt delivery. Do not export emulator settings in release builds.

## Optional server integrations

The core Auth and Firestore flow uses the Firebase Spark plan. [Deploying Firebase Functions](https://firebase.google.com/docs/functions/get-started) requires Blaze billing. Review the plan and provider costs before deploying optional services. No private key belongs in a public environment variable.

Install server dependencies with `npm --prefix functions ci`, then run `npm run firebase:build`.

### Test payments

Set the public Razorpay test key ID in `.env.local` as `NEXT_PUBLIC_RAZORPAY_KEY_ID`. Set these secrets in the target Firebase project with the Firebase CLI.

```powershell
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase deploy --only "functions:createRazorpayOrder,functions:verifyRazorpayPayment,functions:razorpayWebhook"
```

Use test mode and auto-capture in Razorpay. Register the deployed webhook URL using the same webhook secret. Verify that the test payment is captured and that the order ID appears under `orders`. The server calculates prices, checks the HMAC signature, matches amount and currency, and rejects live keys. If the browser closes after payment, reconcile the payment intent before retrying. The webhook records payment status and the checkout callback creates the verified order.

### Push, email and SMS

Deploy only the channels you have configured. For Android, deploy `firebase deploy --only "functions:orderAlerts,functions:serviceAlerts"`. Sign in on the installed APK, open Notifications and choose **Enable device alerts**. Confirm a device record exists for that user. Change an order status from the admin session and check delivery on the device.

For a controlled test of receipts, set the `ORDER_ALERTS_JSON` secret using `firebase functions:secrets:set ORDER_ALERTS_JSON`. Use a JSON object containing `testUid` and only the following channel fields for recipients who consented to testing. Delivery is limited to that one account.

- [EmailJS](https://www.emailjs.com/docs/rest-api/send/) uses `email`, `emailService`, `template`, `publicKey` and `privateKey`. Enable server requests and map template variables `to_email`, `order_id` and `message`.
- [TextBee](https://github.com/textbee/textbee) uses `textbeeKey`, `phone` in international format and optionally `deviceId`. A paired gateway phone and SMS allowance are required.

Deploy `firebase deploy --only functions:orderReceipts`. Place a test order and verify actual receipts on the designated devices. In-app status updates work independently of these channels.

## Recording checklist

Use an installed APK, a separate signed-in admin browser and the matching Firestore project. Show one continuous order creation with the same ID on all three. Leave the admin and Firestore views visible for at least five seconds each. Demonstrate only configured services and distinguish pay on delivery from a verified test payment. Show the n8n schedule and execution history separately from a manual run. Keep passwords, tokens, unrelated users and project secrets out of the recording.
