"use client";

import { useEffect, useRef, useState } from "react";
import { Check, MapPin, PackageCheck, ShieldCheck, X } from "lucide-react";
import { Geolocation } from "@capacitor/geolocation";
import type { Map as LeafletMap, CircleMarker } from "leaflet";
import { money } from "@/lib/catalog";
import type { Coordinates } from "@/lib/firebase/records";
import type { Member } from "@/lib/firebase/auth";
import { messageFor } from "./account";

export const razorpayReady = /^rzp_test_[a-zA-Z0-9]{8,}$/.test(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "");
const chennai = { lat: 13.0224, lng: 80.2231 };

function DeliveryMap({pin, onChange}: {pin: Coordinates | null; onChange: (value:Coordinates | null)=>void}) {
  const canvas = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  useEffect(()=>{
    let closed = false;
    void import("leaflet").then(L=>{
      if (closed || !canvas.current) return;
      const view = L.map(canvas.current,{scrollWheelZoom:false}).setView(pin || chennai,14);
      map.current = view;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(view).on("tileerror",()=>setMessage("Map tiles are unavailable. You can enter your address below."));
      marker.current = L.circleMarker(pin || chennai, {radius:10, weight:3, color:"white",fillColor:"#086bcc",fillOpacity:1});
      if (pin) marker.current.addTo(view);
      view.on("click",e=>onChange({lat:+e.latlng.lat.toFixed(6),lng:+e.latlng.lng.toFixed(6)}));
      window.setTimeout(()=>{ if(!closed) view.invalidateSize(); },200);
    }).catch(()=>setMessage("Map unavailable. Enter your address below."));
    return ()=>{closed=true;map.current?.remove();map.current=null;marker.current=null;};
  },[]);
  useEffect(()=>{
    if (!pin) { marker.current?.remove(); return; }
    if (!map.current) return;
    marker.current?.setLatLng(pin).addTo(map.current);
    map.current.panTo(pin);
  },[pin]);
  return <>
    <div className="address-map" ref={canvas} aria-label="Tap the map to set a delivery pin"/>
    <div className="map-tools"><button disabled={locating} type="button" onClick={async()=>{
      setLocating(true);
      try {
        const {coords} = await Geolocation.getCurrentPosition({enableHighAccuracy:true,timeout:10000});
        onChange({lat:+coords.latitude.toFixed(6),lng:+coords.longitude.toFixed(6)});
        setMessage("");
      } catch { setMessage("Location unavailable. Tap the map or type your address."); }
      finally {setLocating(false);}
    }}><MapPin size={15}/>{locating ? "Locating…" : "Use current location"}</button>
      {pin ? <button type="button" onClick={()=>onChange(null)}>Clear pin</button> : <small>Tap to place pin</small>}
    </div>
    {message && <p role="status" className="map-caption">{message}</p>}
    {pin && <p className="map-caption">Delivery pin · {pin.lat}, {pin.lng}</p>}
  </>;
}

type Props = {
  member: Member | null; orderId: string; total: number; itemCount: number; step: number; setStep:(step:number)=>void;
  placeOrder:(address:string,pin:Coordinates|null,online:boolean)=>Promise<void>; close:()=>void;
};

export function CheckoutModal({member, orderId, step, total, itemCount, setStep, placeOrder, close}: Props) {
  const [address,setAddress] = useState(member ? member.address : "14, Jones Road, Saidapet, Chennai 600015");
  const [pin,setPin] = useState<Coordinates|null>(null);
  const [paying,setPaying] = useState(false);
  const [error,setError] = useState("");
  const [online,setOnline] = useState(!!member && razorpayReady);
  const pay = async ()=>{
    if(paying) return;
    setError(""); setPaying(true);
    try {await placeOrder(address.trim(),pin,online);}
    catch(e){setError(messageFor(e));}
    finally{setPaying(false);}
  };
  return <div className="modal-overlay" onMouseDown={()=>!paying && close()}>
    <div className="checkout-modal" role="dialog" aria-label="Checkout" onMouseDown={e=>e.stopPropagation()}>
      {step!==3 && <><button aria-label="Close checkout" className="modal-close" onClick={close} disabled={paying}><X/></button>
        <div className="checkout-progress"><span className="active"><i>1</i> Delivery</span><em/><span className={step>=2?"active":""}><i>2</i> Payment</span><em/><span><i>3</i> Done</span></div></>}
      {step===1 && <form className="checkout-body account-form" onSubmit={e=>{e.preventDefault(); if(address.trim())setStep(2);}}>
        <h2>Where should we deliver?</h2>
        <DeliveryMap pin={pin} onChange={setPin}/>
        <label>Delivery address<input value={address} required onChange={e=>setAddress(e.target.value)} maxLength={180} autoComplete="street-address" placeholder="House number, street, city and PIN code" /></label>
        <button className="primary-button wide" disabled={!address.trim()}>Continue to payment</button>
      </form>}
      {step===2 && <div className="checkout-body">
        <span className="modal-category">{itemCount} items · Free delivery</span><h2>Review your order</h2>
        <button className="account-link" disabled={paying} onClick={()=>setStep(1)}><MapPin size={16}/>{address} · Edit</button>
        {member && <div className="address-options">
          {razorpayReady && <button className={online?"active":""} onClick={()=>setOnline(true)} disabled={paying}><span><ShieldCheck/></span><div><strong>Razorpay test mode</strong><p>Use test payment details only</p></div><i>{online && <Check/>}</i></button>}
          <button className={!online?"active":""} onClick={()=>setOnline(false)} disabled={paying}><span><PackageCheck/></span><div><strong>Pay on delivery</strong><p>Pay when your order arrives</p></div><i>{!online && <Check/>}</i></button>
        </div>}
        <div className="payment-summary"><div><span>Order total</span><strong>{money(total)}</strong></div></div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="primary-button wide pay-button" disabled={paying} onClick={pay}>{paying ? "Processing…" : online ? "Pay " + money(total) + " in test mode" : member ? "Place order" : "Place demo order"}</button>
        {!member && <p className="test-note">Offline demo · No payment or delivery</p>}
      </div>}
      {step===3 && <div className="success-body"><div className="success-rings"><span><Check/></span></div><span className="modal-category">{online ? "Test payment verified" : member ? "Pay on delivery" : "Offline demo"}</span>
        <h2>Order confirmed</h2><div className="success-order"><span><PackageCheck/></span><div><small>Order ID</small><strong>{orderId}</strong></div></div>
        <button className="primary-button wide" onClick={close}>Track your order</button></div>}
    </div>
  </div>;
}
