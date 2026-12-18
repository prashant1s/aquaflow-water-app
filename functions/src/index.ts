import { createHmac, timingSafeEqual } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { defineSecret } from "firebase-functions/params";
import Razorpay from "razorpay";

initializeApp();
const db = getFirestore();
const region = "asia-south1";

const razorpayKeyId = defineSecret("RAZORPAY_KEY_ID");
const razorpayKeySecret = defineSecret("RAZORPAY_KEY_SECRET");
const razorpayWebhookSecret = defineSecret("RAZORPAY_WEBHOOK_SECRET");

const priceRules: Record<string, { base: number; step: number; count: number }> = {
  pur: { base: 7999, step: 1150, count: 10 },
  dis: { base: 6499, step: 720, count: 8 },
  pum: { base: 2199, step: 390, count: 8 },
  fil: { base: 449, step: 175, count: 10 },
  spa: { base: 299, step: 210, count: 8 },
  acc: { base: 249, step: 160, count: 8 },
};

type CheckoutItem = { productId: string; quantity: number };

function verifiedPrice(productId: string, dealer: boolean) {
  const match = /^([a-z]{3})-(\d+)$/.exec(productId);
  if (!match) throw new HttpsError("invalid-argument", `Unknown product ${productId}.`);
  const rule = priceRules[match[1]];
  const index = Number(match[2]);
  if (!rule || index < 1 || index > rule.count) {
    throw new HttpsError("invalid-argument", `Unknown product ${productId}.`);
  }
  const retail = rule.base + (index - 1) * rule.step;
  const multiplier = dealer ? (match[1] === "acc" ? 0.76 : 0.72) : 1;
  return Math.round(retail * multiplier);
}

function validateItems(value: unknown): CheckoutItem[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 12) {
    throw new HttpsError("invalid-argument", "A cart with 1-12 product lines is required.");
  }
  return value.map((item) => {
    const productId = typeof item?.productId === "string" ? item.productId : "";
    const quantity = Number(item?.quantity);
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new HttpsError("invalid-argument", "Invalid cart product or quantity.");
    }
    return { productId, quantity };
  });
}

export const createRazorpayOrder = onCall(
  { region, secrets: [razorpayKeyId, razorpayKeySecret] },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Sign in before checkout.");
    const items = validateItems(request.data?.items);
    const profile = await db.collection("users").doc(request.auth.uid).get();
    const role = profile.data()?.role;
    if (!profile.exists || !["customer","dealer"].includes(role) || request.data?.role !== role) {
      throw new HttpsError("permission-denied","Your role has changed. Sign in again.");
    }
    if (!/^rzp_test_[a-zA-Z0-9]+$/.test(razorpayKeyId.value())) {
      throw new HttpsError("failed-precondition", "A Razorpay test key is required.");
    }
    const dealer = role === "dealer";
    if (dealer && items.some(item=>item.quantity % 5 !== 0)) throw new HttpsError("invalid-argument","Use packs of five.");
    const address = String(request.data.address || "").trim();
    if (!address || address.length > 180) throw new HttpsError("invalid-argument","Check the delivery address.");
    const point = request.data.pin;
    const pin = point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat)<=90 && Math.abs(point.lng)<=180
      ? {lat:point.lat,lng:point.lng} : null;
    const rupees = items.reduce(
      (sum, item) => sum + verifiedPrice(item.productId, dealer) * item.quantity,
      0,
    );
    const amount = rupees * 100;
    if (amount < 100 || amount > 50000000) {
      throw new HttpsError("invalid-argument", "Order amount is outside the supported range.");
    }

    const razorpay = new Razorpay({
      key_id: razorpayKeyId.value(),
      key_secret: razorpayKeySecret.value(),
    });
    const receipt = `aq_${Date.now()}_${request.auth.uid.slice(0, 8)}`;
    const order = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt,
      notes: { uid: request.auth.uid, channel: dealer ? "dealer" : "customer" },
    });

    await db.collection("paymentIntents").doc(order.id).set({
      uid: request.auth.uid,
      items,
      customer: profile.data()?.name,
      address, pin,
      dealer,
      amount,
      currency: "INR",
      status: "created",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      razorpayOrderId: order.id,
      amount,
      currency: "INR" as const,
      keyId: razorpayKeyId.value(),
      receipt,
    };
  },
);

export const verifyRazorpayPayment = onCall(
  { region, secrets: [razorpayKeyId, razorpayKeySecret] },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Sign in before verification.");
    const orderId = String(request.data?.razorpayOrderId || "");
    const paymentId = String(request.data?.razorpayPaymentId || "");
    const signature = String(request.data?.razorpaySignature || "");
    if (!/^order_[a-zA-Z0-9]+$/.test(orderId) || !/^pay_[a-zA-Z0-9]+$/.test(paymentId) || !razorpayKeyId.value().startsWith("rzp_test_")) {
      throw new HttpsError("invalid-argument","Invalid test payment.");
    }
    const intentRef = db.collection("paymentIntents").doc(orderId);
    const intent = await intentRef.get();
    if (!intent.exists || intent.data()?.uid !== request.auth.uid) {
      throw new HttpsError("permission-denied", "Payment order does not belong to this user.");
    }

    const expected = createHmac("sha256", razorpayKeySecret.value())
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(signature);
    if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
      throw new HttpsError("permission-denied", "Invalid payment signature.");
    }

    const razorpay = new Razorpay({
      key_id: razorpayKeyId.value(),
      key_secret: razorpayKeySecret.value(),
    });
    const payment = await razorpay.payments.fetch(paymentId);
    if (
      payment.order_id !== orderId ||
      Number(payment.amount) !== Number(intent.data()?.amount) ||
      payment.currency !== "INR" || payment.status !== "captured"
    ) {
      throw new HttpsError("failed-precondition", "Capture pending or amount mismatch. Check the payment before retrying.");
    }

    const publicOrderId = `AQ-${orderId.slice(6)}`;
    await db.runTransaction(async (transaction) => {
      const ref = db.collection("orders").doc(publicOrderId);
      const existing = await transaction.get(ref);
      if (existing.exists) {
        if (existing.data()?.razorpayPaymentId !== paymentId) throw new HttpsError("already-exists", "This order has another payment.");
        return;
      }
      transaction.create(ref, {
        kind: intent.data()?.dealer ? "Dealer" : "Retail",
        customer: intent.data()?.customer,
        address: intent.data()?.address,
        pin: intent.data()?.pin ?? null,
        userId: request.auth!.uid,
        items: intent.data()?.items,
        amount: intent.data()?.amount,
        currency: "INR",
        status: "New",
        paymentStatus: payment.status,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(intentRef, {
        status: payment.status,
        paymentId,
        verifiedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });

    return { orderId: publicOrderId };
  },
);

export const razorpayWebhook = onRequest(
  { region, secrets: [razorpayWebhookSecret] },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).send("Method not allowed");
      return;
    }
    const supplied = request.header("x-razorpay-signature") || "";
    const expected = createHmac("sha256", razorpayWebhookSecret.value())
      .update(request.rawBody)
      .digest("hex");
    const valid = Buffer.byteLength(supplied) === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
    if (!valid) {
      response.status(401).send("Invalid signature");
      return;
    }

    const event = request.body;
    const payment = event?.payload?.payment?.entity;
    if (payment?.order_id && /^order_[a-zA-Z0-9]+$/.test(payment.order_id)) {
      await db.collection("paymentIntents").doc(payment.order_id).set({
        status: payment.status || event.event,
        paymentId: payment.id || null,
        webhookEvent: event.event || null,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    response.status(200).send("ok");
  },
);

async function push(uid: string, title: string, body: string) {
  const devices = await db.collection("users").doc(uid).collection("devices").where("enabled","==",true).limit(20).get();
  if (devices.empty) return;
  const sent = await getMessaging().sendEachForMulticast({
    tokens: devices.docs.map(d => d.data().token), notification:{ title, body },
  });
  await Promise.all(sent.responses.map(async (response,i)=>{
    if (response.error?.code === "messaging/registration-token-not-registered") await devices.docs[i].ref.delete();
  }));
}

export const orderAlerts = onDocumentWritten({region,document:"orders/{id}"},async event=>{
  const value = event.data?.after.data();
  if (!value || value.status === event.data?.before.data()?.status) return;
  await push(value.userId,"AquaFlow order " + event.params.id,"Status · " + value.status);
});

export const serviceAlerts = onDocumentWritten({region,document:"serviceTickets/{id}"},async event=>{
  const value = event.data?.after.data();
  if (!value || value.status === event.data?.before.data()?.status) return;
  await push(value.userId,"AquaFlow service",value.issue + " · " + value.status);
});

// Optional, separately deployed test notification channels. Only deliver to preselected recipients.
const delivery = defineSecret("ORDER_ALERTS_JSON");
export const orderReceipts = onDocumentWritten({region,document:"orders/{id}",secrets:[delivery]},async event=>{
  if (event.data?.before.exists || !event.data?.after.exists) return;
  const settings=JSON.parse(delivery.value());
  const customer=event.data.after.data();
  if (customer?.userId !== settings.testUid) return;
  const id=event.params.id;
  const message="AquaFlow order " + id + " received. Track it in My orders.";
  const jobs:Promise<Response>[]=[];
  if (settings.email && settings.emailService && settings.template && settings.publicKey && settings.privateKey) {
    jobs.push(fetch("https://api.emailjs.com/api/v1.0/email/send",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({service_id:settings.emailService,template_id:settings.template,user_id:settings.publicKey,
        accessToken:settings.privateKey,template_params:{to_email:settings.email,order_id:id,message}})
    }));
  }
  if(settings.textbeeKey && settings.phone){
    jobs.push(fetch("https://api.textbee.dev/api/v1/gateway/send-sms",{
      method:"POST",headers:{"Content-Type":"application/json","x-api-key":settings.textbeeKey},
      body:JSON.stringify({recipients:[settings.phone],message,...(settings.deviceId?{deviceId:settings.deviceId}:{})})
    }));
  }
  const results=await Promise.all(jobs);
  if(results.some(r=>!r.ok)) throw new Error("Order notification failed. Check provider logs.");
});
