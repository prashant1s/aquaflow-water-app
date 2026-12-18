import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { getFunctions, type Functions } from "firebase/functions";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const missingFirebaseKeys = Object.entries(firebaseConfig)
  .filter(([, value]) => !value)
  .map(([key]) => key);

export const isFirebaseConfigured = missingFirebaseKeys.length === 0;

export type FirebaseClient = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
};

let client: FirebaseClient | null = null;

export function getFirebaseClient(): FirebaseClient | null {
  if (!isFirebaseConfigured || typeof window === "undefined") return null;
  if (client) return client;

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  client = {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
    functions: getFunctions(
      app,
      process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION || "asia-south1",
    ),
  };

  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true" && ["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    connectAuthEmulator(client.auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(client.db, "127.0.0.1", 8080);
  }
  return client;
}
