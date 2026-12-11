const express = require("express");
const { randomUUID } = require("crypto");
const { SquareClient, SquareEnvironment } = require("square");
const admin = require("firebase-admin");

admin.initializeApp({
  projectId: process.env.FIREBASE_PROJECT_ID || "gen-lang-client-0693595375",
});

const square = new SquareClient({
  token: process.env.SQUARE_ACCESS_TOKEN,
  environment:
    process.env.SQUARE_ENV === "production"
      ? SquareEnvironment.Production
      : SquareEnvironment.Sandbox,
});

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/create-payment", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!idToken) return res.status(401).json({ error: "Missing auth token" });

    const decoded = await admin.auth().verifyIdToken(idToken);

    const { sourceId, amountCents, idempotencyKey, needId } = req.body || {};
    if (typeof sourceId !== "string" || !sourceId.trim()) {
      return res.status(400).json({ error: "Invalid sourceId" });
    }
    const cents = Number(amountCents);
    if (!Number.isInteger(cents) || cents < 100 || cents > 1000000) {
      return res.status(400).json({ error: "Invalid amountCents" });
    }

    const result = await square.payments.create({
      sourceId: sourceId.trim(),
      idempotencyKey: typeof idempotencyKey === "string" && idempotencyKey ? idempotencyKey : randomUUID(),
      amountMoney: { amount: BigInt(cents), currency: "USD" },
      locationId: process.env.SQUARE_LOCATION_ID,
      autocomplete: true,
      note: `Kindred gift by ${decoded.uid} for ${needId || "need"}`.slice(0, 500),
    });

    res.json({
      paymentId: result.payment.id,
      status: result.payment.status,
      amountCents: Number(result.payment.amountMoney?.amount ?? cents),
    });
  } catch (err) {
    console.error("Square payment error:", err);
    res.status(500).json({ error: err.message || "Payment failed" });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Listening on ${port}`));
