/**
 * Razorpay's own payment window (UPI, cards, netbanking). The page only opens it and hands the ids it returns to the
 * store, which checks Razorpay's signature: paid is never decided here.
 */

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

type Returned = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

type RazorpayInstance = { open: () => void; on: (event: "payment.failed", fn: (r: { error?: { description?: string } }) => void) => void };
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

let loading: Promise<RazorpayConstructor> | null = null;

/** Loads Razorpay's script once. A failed load can be tried again. */
function loadRazorpay(): Promise<RazorpayConstructor> {
  const ready = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => {
      const r = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
      if (r) resolve(r);
      else reject(new Error("Razorpay did not load"));
    };
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("Razorpay did not load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** What the window ended in: paid (with the ids to check), closed by the shopper, or failed with Razorpay's words. */
export type WindowEnd = { kind: "returned"; ids: Returned } | { kind: "closed" } | { kind: "failed"; reason: string } | { kind: "no_window" };

export async function openRazorpay(o: {
  keyId: string;
  orderId: string;
  amountPaise: number;
  brand: string;
  orderNumber: string;
  name?: string;
  email?: string;
  phone?: string;
}): Promise<WindowEnd> {
  let Razorpay: RazorpayConstructor;
  try {
    Razorpay = await loadRazorpay();
  } catch {
    return { kind: "no_window" };
  }
  return new Promise<WindowEnd>((resolve) => {
    let failed = "";
    const rz = new Razorpay({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amountPaise,
      currency: "INR",
      name: o.brand,
      description: `Order ${o.orderNumber}`,
      prefill: { name: o.name ?? "", email: o.email ?? "", contact: o.phone ?? "" },
      theme: { color: "#000000" },
      handler: (r: Returned) => resolve({ kind: "returned", ids: r }),
      // Razorpay lets the shopper try again inside the window after a failure; closing it then ends with that reason.
      modal: { ondismiss: () => resolve(failed ? { kind: "failed", reason: failed } : { kind: "closed" }), confirm_close: true },
    });
    rz.on("payment.failed", (r) => {
      failed = r.error?.description || "The payment did not go through.";
    });
    rz.open();
  });
}
