import { httpsCallable } from "firebase/functions";
import { getFirebaseClient } from "./client";

type CheckoutItem = { productId: string; quantity: number };
type CreateOrderResponse = {
  razorpayOrderId: string;
  amount: number;
  currency: "INR";
  keyId: string;
  receipt: string;
};
type VerifyPaymentInput = {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
};

type RazorpayResult = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpayResult) => void;
  modal: { ondismiss: () => void };
  theme: { color: string };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

async function loadRazorpayCheckout() {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Razorpay Checkout."));
    document.head.appendChild(script);
  });
}

export async function startRazorpayCheckout(items: CheckoutItem[], role: "customer" | "dealer", address: string, pin: { lat: number; lng: number } | null, expectedTotal: number) {
  const firebase = getFirebaseClient();
  if (!firebase) throw new Error("Firebase is not configured yet.");
  if (!firebase.auth.currentUser) throw new Error("Sign in before starting a payment.");

  const createOrder = httpsCallable<{ items: CheckoutItem[]; role: string; address: string; pin: typeof pin }, CreateOrderResponse>(
    firebase.functions,
    "createRazorpayOrder",
  );
  const verifyPayment = httpsCallable<VerifyPaymentInput, { orderId: string }>(
    firebase.functions,
    "verifyRazorpayPayment",
  );

  const { data: order } = await createOrder({ items, role, address, pin });
  if (!order.keyId.startsWith("rzp_test_") || order.keyId !== process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || order.amount !== expectedTotal * 100) {
    throw new Error("Test key or order amount mismatch. No payment started.");
  }
  await loadRazorpayCheckout();

  return new Promise<string>((resolve, reject) => {
    if (!window.Razorpay) return reject(new Error("Razorpay Checkout is unavailable."));
    const checkout = new window.Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      name: "AquaFlow",
      description: `${items.length} product line${items.length === 1 ? "" : "s"}`,
      order_id: order.razorpayOrderId,
      theme: { color: "#0b6bcb" },
      modal: { ondismiss: () => reject(new Error("Payment cancelled.")) },
      handler: async (response) => {
        try {
          const result = await verifyPayment({
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });
          resolve(result.data.orderId);
        } catch (error) {
          reject(error);
        }
      },
    });
    checkout.open();
  });
}
