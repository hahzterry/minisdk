import {createHash} from "node:crypto";
export const PLATFORM_PERCENT=10;
export function quote(payoutCents){
 if(!Number.isSafeInteger(payoutCents)||payoutCents<0||payoutCents>100000000)throw Error("Enter a valid USD reward amount (up to $1,000,000).");
 const feeCents=Math.round(payoutCents*PLATFORM_PERCENT/100);
 return {payoutCents,feeCents,creatorCents:payoutCents-feeCents,rate:PLATFORM_PERCENT};
}
export async function createCheckout({stripeKey,publicAppUrl,channel,reference,payoutCents,confirmed},fetcher=fetch){
 if(!stripeKey)throw Error("Stripe checkout is not configured on the connector.");
 if(confirmed!==true)throw Error("Confirm that the amount is your actual eligible cash reward.");
 if(typeof reference!=="string"||!/^[-A-Za-z0-9_.]{3,64}$/.test(reference))throw Error("Enter a unique settlement reference (3–64 letters, numbers, hyphens, dots or underscores).");
 const q=quote(payoutCents);
 if(q.feeCents<50)throw Error("The fee must be at least $0.50 to use USD Checkout; roll smaller fees into a later settlement.");
 const base=new URL(publicAppUrl);
 if(base.protocol!=="https:"||base.username||base.password)throw Error("Configure a secure PUBLIC_APP_URL.");
 const success=new URL(base);success.searchParams.set("settlement","returned");success.hash="studio";
 const cancel=new URL(base);cancel.hash="studio";
 const body=new URLSearchParams({mode:"payment","line_items[0][quantity]":"1","line_items[0][price_data][currency]":"usd","line_items[0][price_data][unit_amount]":String(q.feeCents),"line_items[0][price_data][product_data][name]":"LiveMini.games 10% platform service fee",success_url:success.href,cancel_url:cancel.href,"metadata[channel]":channel,"metadata[settlement_reference]":reference,"metadata[creator_reported_reward_cents]":String(q.payoutCents),"metadata[platform_fee_cents]":String(q.feeCents)});
 const idem=createHash("sha256").update(JSON.stringify(["livemini",channel,reference])).digest("hex");
 const res=await fetcher("https://api.stripe.com/v1/checkout/sessions",{method:"POST",headers:{Authorization:"Bearer "+stripeKey,"Content-Type":"application/x-www-form-urlencoded","Idempotency-Key":idem},body,signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error("Stripe could not create this settlement. Check the reference and your Stripe dashboard before retrying.");
 const data=await res.json();const url=new URL(data.url);
 if(url.protocol!=="https:"||url.hostname!=="checkout.stripe.com")throw Error("Stripe returned an unexpected Checkout URL.");
 return {url:url.href,feeCents:q.feeCents,testMode:stripeKey.startsWith("sk_test_")};
}
