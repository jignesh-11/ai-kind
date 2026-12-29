import crypto from "node:crypto";
import db from "../db.server";

export const loader = () => new Response("Method Not Allowed", { status: 405 });

function verifyWebhookHmac(rawBody, hmacHeader, secret) {
  if (!hmacHeader || !secret) return false;
  const computed = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(hmacHeader, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function eraseShopData(shop) {
  if (!shop) return;
  await db.$transaction([
    db.descriptionHistory.deleteMany({ where: { shop } }),
    db.seoHistory.deleteMany({ where: { shop } }),
    db.altTextHistory.deleteMany({ where: { shop } }),
    db.auditExport.deleteMany({ where: { shop } }),
    db.shopSettings.deleteMany({ where: { shop } }),
    db.usageStat.deleteMany({ where: { shop } }),
    db.session.deleteMany({ where: { shop } }),
  ]);
}

export const action = async ({ request }) => {
  try {
    const topic = request.headers.get("x-shopify-topic") || "unknown";
    const shop = request.headers.get("x-shopify-shop-domain") || "";
    const hmac = request.headers.get("x-shopify-hmac-sha256") || "";
    const secret = process.env.SHOPIFY_API_SECRET || "";

    if (!hmac || !secret) {
      console.warn("[webhook] Missing HMAC header or API secret");
      return new Response("Unauthorized", { status: 401 });
    }

    const buffer = await request.arrayBuffer();
    const rawBody = Buffer.from(buffer);

    if (!verifyWebhookHmac(rawBody, hmac, secret)) {
      console.warn(`[webhook] Invalid HMAC for topic=${topic}`);
      return new Response("Unauthorized", { status: 401 });
    }

    console.log(`[webhook] Valid topic=${topic} shop=${shop}`);

    switch (topic) {
      case "customers/data_request":
        return new Response("No customer data stored", { status: 200 });
      case "customers/redact":
        return new Response("No customer data stored", { status: 200 });
      case "shop/redact":
        await eraseShopData(shop);
        return new Response("Shop data erased", { status: 200 });
      case "app/uninstalled":
        if (shop) {
          await db.session.deleteMany({ where: { shop } });
        }
        return new Response("Uninstalled", { status: 200 });
      default:
        return new Response(null, { status: 200 });
    }
  } catch (error) {
    console.error("[webhook] Processing error:", error?.message || "unknown");
    return new Response(null, { status: 500 });
  }
};
