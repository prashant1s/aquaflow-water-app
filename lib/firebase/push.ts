import { Capacitor } from "@capacitor/core";
import { PushNotifications, type Token } from "@capacitor/push-notifications";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirebaseClient } from "./client";

export type PushRegistration = {
  token: string;
  platform: "android" | "ios";
};

export async function removeDeviceRegistration() {
  const client = getFirebaseClient();
  const key = localStorage.getItem("aquaflow-device-id");
  if (key && client?.auth.currentUser) {
    await deleteDoc(doc(client.db, "users", client.auth.currentUser.uid, "devices", key));
    localStorage.removeItem("aquaflow-device-id");
    await PushNotifications.unregister().catch(() => undefined);
  }
}

async function saveDeviceToken(token: string, platform: "android" | "ios") {
  const firebase = getFirebaseClient();
  const user = firebase?.auth.currentUser;
  if (!firebase || !user) return;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const deviceId = Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
  await setDoc(doc(firebase.db, "users", user.uid, "devices", deviceId), {
    token,
    platform,
    enabled: true,
    updatedAt: serverTimestamp(),
  }, { merge: true });
  localStorage.setItem("aquaflow-device-id", deviceId);
}

export async function enableNativePushNotifications(): Promise<PushRegistration> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("Device alerts are available in the installed Android app.");
  }

  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === "prompt") {
    permission = await PushNotifications.requestPermissions();
  }
  if (permission.receive !== "granted") {
    throw new Error("Notification permission was not granted.");
  }

  return new Promise<PushRegistration>(async (resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error("Push registration timed out. Check google-services.json and Firebase Cloud Messaging."));
    }, 15000);

    const registration = await PushNotifications.addListener("registration", (token: Token) => {
      window.clearTimeout(timeout);
      void registration.remove();
      void registrationError.remove();
      const platform = Capacitor.getPlatform() === "ios" ? "ios" : "android";
      void saveDeviceToken(token.value, platform)
        .then(() => resolve({ token: token.value, platform }))
        .catch(reject);
    });

    const registrationError = await PushNotifications.addListener("registrationError", (error) => {
      window.clearTimeout(timeout);
      void registration.remove();
      void registrationError.remove();
      reject(new Error(error.error || "Push registration failed."));
    });

    await PushNotifications.register();
  });
}

export async function listenForPushNotifications(
  callback: (title: string, body: string) => void,
) {
  if (!Capacitor.isNativePlatform()) return () => undefined;
  const listener = await PushNotifications.addListener("pushNotificationReceived", (notification) => {
    callback(notification.title || "AquaFlow", notification.body || "You have a new update.");
  });
  return () => void listener.remove();
}
