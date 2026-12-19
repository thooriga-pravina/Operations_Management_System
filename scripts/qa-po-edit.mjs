import { PrismaClient } from "../src/generated/prisma/index.js";

const baseUrl = process.env.QA_BASE_URL || "http://localhost:3000";
const prisma = new PrismaClient();
const suffix = Date.now();
const dispatchEmail = `qa-po-dispatch-${suffix}@example.com`;
const customerName = `QA PO Customer ${suffix}`;
const poNumber = `QA-PO-${suffix}`;
let dispatchUserId = null;
let customerId = null;
let poId = null;

function cookieFrom(response) {
  return (response.headers.getSetCookie?.() ?? [])
    .map((value) => value.split(";", 1)[0])
    .join("; ");
}

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return {
    status: response.status,
    cookie: cookieFrom(response),
    body: await response.json(),
  };
}

async function request(path, cookie, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...(options.headers ?? {}),
    },
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: response.status, json };
}

function check(name, condition, detail = "") {
  if (!condition) throw new Error(`${name}: ${detail}`);
  console.log(`PASS ${name}`);
}

async function main() {
  const adminLogin = await login(
    process.env.SEED_ADMIN_EMAIL,
    process.env.SEED_ADMIN_PASSWORD
  );
  check("Admin login", adminLogin.status === 200 && Boolean(adminLogin.cookie));

  const createDispatch = await request("/api/users", adminLogin.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: "QA PO Dispatch",
      email: dispatchEmail,
      password: "QaPoPass123!",
      role: "dispatch",
    }),
  });
  check("Create dispatch account", createDispatch.status === 201, JSON.stringify(createDispatch.json));
  dispatchUserId = createDispatch.json.user.id;

  const dispatchLogin = await login(dispatchEmail, "QaPoPass123!");
  check("Dispatch login", dispatchLogin.status === 200 && Boolean(dispatchLogin.cookie));

  const createCustomer = await request("/api/orders", dispatchLogin.cookie, {
    method: "POST",
    body: JSON.stringify({
      action: "createCustomer",
      code: `QA-${suffix}`,
      name: customerName,
      destination: "QA Destination",
      contact: "QA Contact",
      phone: "9999999999",
      gst: "",
    }),
  });
  check("Create customer", createCustomer.status === 201, JSON.stringify(createCustomer.json));
  customerId = createCustomer.json.customer.id;

  const master = await request("/api/master", adminLogin.cookie);
  check("Read master", master.status === 200, `status=${master.status}`);
  const size = master.json.master.sizes[0];
  const quality = master.json.master.qualities[0];

  const createPO = await request("/api/orders", dispatchLogin.cookie, {
    method: "POST",
    body: JSON.stringify({
      action: "createPO",
      customerId,
      poNumber,
      poDate: "2026-12-19",
      poReceivedDate: "2026-12-19",
      poApprovedDate: "2026-12-19",
      size,
      quality,
      qty: 10,
      dueDate: "2026-12-24",
      destination: "QA Destination",
      marketing: "QA",
      remarks: "QA PO edit test",
    }),
  });
  check("Create PO", createPO.status === 201, JSON.stringify(createPO.json));
  poId = createPO.json.po.id;

  const requestEdit = await request("/api/orders", dispatchLogin.cookie, {
    method: "POST",
    body: JSON.stringify({
      action: "requestPOEdit",
      poId,
      size,
      qty: 12,
      revDate: "2026-12-19",
      dueDate: "2026-12-26",
      reason: "QA edit request",
    }),
  });
  check("Dispatch submits edit request", requestEdit.status === 200 && requestEdit.json.status === "Pending", JSON.stringify(requestEdit.json));

  const pending = await prisma.poRevision.findFirst({
    where: { poId, status: "Pending" },
    orderBy: { createdAt: "desc" },
  });
  check("Pending edit stored", Boolean(pending), "Pending revision not found");

  const unchanged = await prisma.purchaseOrder.findUnique({ where: { id: poId } });
  check("PO unchanged while pending", unchanged?.qty === 10 && unchanged?.dueDate === "2026-12-24", JSON.stringify(unchanged));

  const dispatchApprove = await request("/api/orders", dispatchLogin.cookie, {
    method: "POST",
    body: JSON.stringify({ action: "approvePOEdit", revisionId: pending.id }),
  });
  check("Dispatch cannot approve", dispatchApprove.status === 403, `status=${dispatchApprove.status}`);

  const approve = await request("/api/orders", adminLogin.cookie, {
    method: "POST",
    body: JSON.stringify({ action: "approvePOEdit", revisionId: pending.id }),
  });
  check("Admin approves edit", approve.status === 200 && approve.json.status === "Approved", JSON.stringify(approve.json));

  const approvedPO = await prisma.purchaseOrder.findUnique({ where: { id: poId } });
  check("Approved edit applied", approvedPO?.qty === 12 && approvedPO?.dueDate === "2026-12-26", JSON.stringify(approvedPO));

  const requestReject = await request("/api/orders", dispatchLogin.cookie, {
    method: "POST",
    body: JSON.stringify({
      action: "requestPOEdit",
      poId,
      size,
      qty: 15,
      revDate: "2026-12-19",
      dueDate: "2026-12-28",
      reason: "QA reject request",
    }),
  });
  check("Second edit request", requestReject.status === 200, JSON.stringify(requestReject.json));

  const rejectedPending = await prisma.poRevision.findFirst({
    where: { poId, status: "Pending" },
    orderBy: { createdAt: "desc" },
  });
  check("Rejected candidate stored", Boolean(rejectedPending));

  const reject = await request("/api/orders", adminLogin.cookie, {
    method: "POST",
    body: JSON.stringify({
      action: "rejectPOEdit",
      revisionId: rejectedPending.id,
      reviewReason: "QA rejection",
    }),
  });
  check("Admin rejects edit", reject.status === 200 && reject.json.status === "Rejected", JSON.stringify(reject.json));

  const rejectedPO = await prisma.purchaseOrder.findUnique({ where: { id: poId } });
  check("Rejected edit not applied", rejectedPO?.qty === 12 && rejectedPO?.dueDate === "2026-12-26", JSON.stringify(rejectedPO));

  console.log("PO EDIT QA SUMMARY: all checks passed");
}

try {
  await main();
} catch (error) {
  console.error("PO EDIT QA FAILED", error.message);
  process.exitCode = 1;
} finally {
  if (poId) await prisma.purchaseOrder.delete({ where: { id: poId } }).catch(() => null);
  if (customerId) await prisma.customer.delete({ where: { id: customerId } }).catch(() => null);
  if (dispatchUserId) await prisma.user.delete({ where: { id: dispatchUserId } }).catch(() => null);
  await prisma.$disconnect();
}
