import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type DocumentData } from "firebase/firestore";
import { products } from "../catalog";
import { getFirebaseClient } from "./client";
import type { Member } from "./auth";

export const statusFlow = ["New", "Confirmed", "Packed", "Out for delivery", "Delivered"] as const;
export type CartItem = { productId: string; quantity: number };
export type Coordinates = { lat: number; lng: number };
export type Order = {
  id: string; customer: string; kind: "Retail" | "Dealer"; items: number; total: number;
  status: typeof statusFlow[number]; placedAt: string; address: string; payment: string;
  lines?: CartItem[]; pin?: Coordinates | null;
};
export type Dealer = {
  id: string; name: string; city: string; phone: string;
  status: "Pending" | "Approved" | "Rejected"; volume?: string;
};
export type ServiceTicket = {
  id: string; customer: string; device: string; issue: string; slot: string;
  status: "Scheduled" | "In progress" | "Completed";
};

function database() {
  const client = getFirebaseClient();
  if (!client) throw new Error("Firebase is unavailable.");
  return client.db;
}

function asOrder(id: string, data: DocumentData): Order {
  const dealer = data.kind === "Dealer";
  const lines: CartItem[] = Array.isArray(data.items) ? data.items : [];
  const total = lines.reduce((sum, line) => {
    const p = products.find(item => item.id === line.productId);
    return p ? sum + line.quantity * (dealer ? p.dealerPrice : p.price) : sum;
  }, 0);
  return {
    id, customer: data.customer || "Customer", kind: dealer ? "Dealer" : "Retail",
    lines, items: lines.reduce((sum, line) => sum + line.quantity, 0),
    total: data.amount != null ? data.amount / 100 : total,
    status: data.status, address: data.address, pin: data.pin,
    payment: data.razorpayPaymentId ? "Razorpay test · " + data.paymentStatus : "Pay on delivery",
    placedAt: data.createdAt?.toDate().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) || "Just now",
  };
}

export function watchWorkspace(member: Member, orders: (value: Order[]) => void, tickets: (value: ServiceTicket[]) => void, dealers: (value: Dealer[]) => void, fail: (error: Error) => void) {
  const db = database();
  function subscribe<T>(name: string, map: (id: string, data: DocumentData) => T, next: (value: T[]) => void) {
    const source = collection(db, name);
    const scoped = member.role === "admin" ? source : query(source, where("userId", "==", member.uid));
    return onSnapshot(scoped, snapshot => {
      const rows = [...snapshot.docs].sort((a,b) => (b.data().createdAt?.toMillis() ?? Infinity) - (a.data().createdAt?.toMillis() ?? Infinity));
      next(rows.map(r => map(r.id, r.data())));
    }, fail);
  }
  const stops = [
    subscribe("orders", asOrder, orders),
    subscribe("serviceTickets", (id, d) => ({ ...d, id }) as ServiceTicket, tickets),
  ];
  if (member.role === "admin") stops.push(subscribe("dealers", (id,d) => ({ ...d, id }) as Dealer, dealers));
  return () => stops.forEach(stop => stop());
}

export async function orderOnDelivery(member: Member, items: CartItem[], address: string, pin: Coordinates | null) {
  const db = database();
  const id = "AQ-" + doc(collection(db,"orders")).id.slice(0,12);
  await setDoc(doc(db, "orders", id), {
    userId: member.uid, customer: member.name, items, address, pin, status: "New",
    kind: member.role === "dealer" ? "Dealer" : "Retail",
    paymentStatus: "due", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return id;
}

export async function reviewDealer(id: string, status: "Rejected" | "Approved") {
  const db = database();
  const batch = writeBatch(db);
  batch.update(doc(db, "dealers", id), { status, updatedAt: serverTimestamp() });
  batch.update(doc(db, "users", id), { role: status === "Approved" ? "dealer" : "customer", dealerStatus: status, updatedAt: serverTimestamp() });
  await batch.commit();
}

export async function bookService(member: Member, ticket: ServiceTicket) {
  const db = database();
  const id = "SV-" + doc(collection(db, "serviceTickets")).id.slice(0,10);
  await setDoc(doc(db,"serviceTickets", id), {
    userId: member.uid, customer: member.name, device: ticket.device, issue: ticket.issue, slot: ticket.slot,
    status: "Scheduled", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}

export function moveRecord(name: "orders" | "serviceTickets", id: string, status: string) {
  return updateDoc(doc(database(), name, id), { status, updatedAt: serverTimestamp() });
}
