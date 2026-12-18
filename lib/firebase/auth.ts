import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { doc, serverTimestamp, writeBatch, onSnapshot, updateDoc } from "firebase/firestore";
import { getFirebaseClient } from "./client";

export type AppRole = "customer" | "dealer" | "admin";

function requireFirebase() {
  const firebase = getFirebaseClient();
  if (!firebase) throw new Error("Firebase is not configured yet.");
  return firebase;
}

export type Member = { uid: string; name: string; role: AppRole; email: string; phone: string; address: string; dealerStatus?: "Pending" | "Approved" | "Rejected" };

export function watchMember(user: User, next: (value: Member | null) => void, fail: (error: Error) => void) {
  return onSnapshot(doc(requireFirebase().db, "users", user.uid), snapshot => {
    const p = snapshot.data();
    if (!p) return next(null);
    next({ uid: user.uid, name: p.name, role: p.role, email: user.email || "", phone: p.phone || "", address: p.address || "", dealerStatus: p.dealerStatus });
  }, fail);
}

export function saveProfile(uid: string, name: string, phone: string, address: string) {
  return updateDoc(doc(requireFirebase().db, "users", uid), { name, phone, address, updatedAt: serverTimestamp() });
}

export async function registerCustomer(name: string, email: string, password: string, phone: string, city?: string) {
  const { auth, db } = requireFirebase();
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  const uid = credential.user.uid;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "users", uid), {
      name: name.trim(), email: credential.user.email, phone, address: "",
      role: "customer", ...(city ? { dealerStatus: "Pending" } : {}),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    if (city) batch.set(doc(db, "dealers", uid), {
      userId: uid, name: name.trim(), phone, city, status: "Pending",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    await credential.user.delete().catch(() => signOut(auth));
    throw error;
  }
  await updateProfile(credential.user, { displayName: name.trim() }).catch(() => undefined);
  return credential.user;
}

export async function signInUser(email: string, password: string) {
  const { auth } = requireFirebase();
  return (await signInWithEmailAndPassword(auth, email, password)).user;
}

export async function signOutUser() {
  const { auth } = requireFirebase();
  await signOut(auth);
}

export function subscribeToUser(callback: (user: User | null) => void) {
  const firebase = getFirebaseClient();
  if (!firebase) {
    callback(null);
    return () => undefined;
  }
  return onAuthStateChanged(firebase.auth, callback);
}
