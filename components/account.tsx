"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Droplet, LogOut, ShieldCheck, X } from "lucide-react";
import { registerCustomer, saveProfile, signInUser, signOutUser, subscribeToUser, watchMember, type AppRole, type Member } from "@/lib/firebase/auth";
import { isFirebaseConfigured } from "@/lib/firebase/client";
import { removeDeviceRegistration } from "@/lib/firebase/push";

export function messageFor(error: unknown) {
  const code = (error as {code?: string})?.code;
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") return "Check your email and password.";
  if (code === "auth/email-already-in-use") return "This email is already registered. Sign in instead.";
  if (code === "auth/operation-not-allowed" || code === "auth/configuration-not-found") return "Email and password sign-in must be enabled in Firebase Authentication.";
  if (code === "permission-denied") return "Access denied. Check your account role and deployed Firestore rules.";
  if (code === "auth/network-request-failed" || code === "unavailable") return "Could not reach Firebase. Check your internet connection.";
  if (code === "auth/too-many-requests") return "Too many attempts. Try again later.";
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function AccountGate({ adminOnly, children }: {
  adminOnly: boolean;
  children: (member: Member | null, leave: () => void) => ReactNode;
}) {
  const [checking, setChecking] = useState(true);
  const [profile, setProfile] = useState<Member | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [demo, setDemo] = useState(false);
  const [portal, setPortal] = useState<AppRole>(adminOnly ? "admin" : "customer");
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let stop = () => {};
    const off = subscribeToUser(user => {
      stop();
      setSignedIn(!!user);
      setChecking(false);
      setProfile(null);
      setMissing(false);
      if (!user) return;
      setDemo(false);
      stop = watchMember(user, value => {
        setProfile(value);
        setMissing(!value);
      }, e => setError(messageFor(e)));
    });
    return () => { off(); stop(); };
  }, []);

  async function leave() {
    setError("");
    if (demo) return setDemo(false);
    try {
      await removeDeviceRegistration();
      await signOutUser();
    } catch (e) { setError(messageFor(e)); }
  }

  if (demo && !signedIn) return children(null, leave);
  const wrongRole = profile && (adminOnly || portal !== "customer") && portal !== profile.role;
  if (profile && !wrongRole && !busy) return children(profile, leave);

  return <main className="access-page">
    <div className="access-card">
      <div className="access-brand"><span className="brand-mark"><Droplet fill="currentColor" /></span>AquaFlow</div>
      {checking || (signedIn && !profile && !error && !missing) ? <p>Opening your workspace…</p> :
      signedIn && !busy ? <>
        <h1>{wrongRole && portal === "dealer" && profile?.dealerStatus === "Pending" ? "Awaiting approval" : "Account access"}</h1>
        <p>{error || (missing ? "This account has no Firestore profile. Contact your administrator." : profile?.dealerStatus === "Rejected" && portal === "dealer" ? "Your dealer application was declined. Contact the store for assistance." : portal === "dealer" && profile?.dealerStatus === "Pending" ? "Your application is with the store. This page will open your wholesale catalog when approved." : "This account does not have access to this workspace.")}</p>
        <button className="outline-button" onClick={leave}>Sign out</button>
      </> : <>
        <h1>{signup ? portal === "dealer" ? "Apply as a dealer" : "Create your account" : adminOnly ? "Admin sign in" : "Welcome back"}</h1>
        <p>{portal === "dealer" ? "Wholesale pricing is available to approved businesses." : portal === "admin" ? "Manage orders, service visits and dealer applications." : "Shop water care, track orders and book service."}</p>
        {!adminOnly && <div className="access-tabs">{(["customer","dealer","admin"] as const).map(value => <button key={value} className={portal === value ? "selected" : ""} onClick={() => {setPortal(value); setSignup(false); setError("");}}>{value}</button>)}</div>}
        {isFirebaseConfigured ? <form className="account-form" onSubmit={async e => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const field = (key: string) => String(fields.get(key) || "").trim();
          setBusy(true);
          setError("");
          try {
            const password = String(fields.get("password"));
            if (signup) {
              if (!field("name") || (portal === "dealer" && !field("city"))) throw new Error("Fill in your name and business location.");
              await registerCustomer(field("name"), field("email"), password, field("phone"), portal === "dealer" ? field("city") : undefined);
            } else await signInUser(field("email"), password);
          } catch (err) {setError(messageFor(err));}
          finally {setBusy(false);}
        }}>
          {signup && <><label>{portal === "dealer" ? "Business name" : "Full name"}<input name="name" required maxLength={80} autoComplete="name" /></label>
          <label>Mobile number<input name="phone" type="tel" required pattern="[+]?[0-9 ]{10,18}" autoComplete="tel" placeholder="+91 98765 43210" /></label>
          {portal === "dealer" && <label>City<input name="city" required maxLength={60} /></label>}</>}
          <label>Email<input type="email" name="email" autoComplete="email" required /></label>
          <label>Password<input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={6} required /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button wide" disabled={busy}>{busy ? "Please wait…" : signup ? portal === "dealer" ? "Submit application" : "Create account" : "Sign in"}</button>
        </form> : <p>Firebase is not configured for this build.</p>}
        {portal !== "admin" && isFirebaseConfigured && <button className="account-link" onClick={() => {setSignup(!signup);setError("");}}>{signup ? "Already registered? Sign in" : portal === "dealer" ? "Apply for a dealer account" : "Create an account"}</button>}
        {!adminOnly && <button className="outline-button wide" disabled={busy} onClick={() => setDemo(true)}>Explore offline demo</button>}
      </>}
    </div>
  </main>;
}

export function ProfileDialog({ member, close, leave }: { member: Member | null; close: () => void; leave: () => void }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return <div className="modal-overlay" onMouseDown={close}><section role="dialog" aria-label="Profile" className="service-modal" onMouseDown={e=>e.stopPropagation()}>
    <button aria-label="Close profile" className="modal-close" onClick={close}><X /></button>
    <span className="soft-icon"><ShieldCheck /></span><h2>{member ? "Your profile" : "Offline demo"}</h2>
    <p>{member ? member.email : "Demo activity stays on this device. Sign in for synced orders and visits."}</p>
    {member && <form className="account-form" onSubmit={async e=>{
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      setSaving(true);
      try {
        const name = String(form.get("name")).trim();
        if (!name) throw new Error("Enter your name.");
        await saveProfile(member.uid, name, String(form.get("phone")).trim(), String(form.get("address")).trim());
        close();
      } catch(e){setError(messageFor(e));} finally {setSaving(false);}
    }}>
      <label>Name<input name="name" defaultValue={member.name} required maxLength={80} /></label>
      <label>Mobile number<input type="tel" name="phone" pattern="[+]?[0-9 ]{10,18}" defaultValue={member.phone} /></label>
      <label>Delivery address<input name="address" defaultValue={member.address} maxLength={180} /></label>
      {error && <div role="alert" className="form-error">{error}</div>}
      <button disabled={saving} className="primary-button wide">Save changes</button>
    </form>}
    <button className="account-link" onClick={leave}><LogOut size={15}/>{member ? "Sign out" : "Exit demo and sign in"}</button>
  </section></div>;
}
