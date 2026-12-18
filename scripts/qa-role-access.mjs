import { PrismaClient } from "../src/generated/prisma/index.js";

const baseUrl = process.env.QA_BASE_URL || "http://localhost:3000";
const prisma = new PrismaClient();
const createdEmails = [];

function cookieFrom(response) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  return cookies.map((value) => value.split(";", 1)[0]).join("; ");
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
  return { status: response.status, text, json };
}

function check(name, condition, details = "") {
  if (!condition) throw new Error(`${name}: ${details}`);
  console.log(`PASS ${name}`);
}

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  check("Admin credentials configured", Boolean(adminEmail && adminPassword));

  const adminLogin = await login(adminEmail, adminPassword);
  check("Admin login", adminLogin.status === 200 && Boolean(adminLogin.cookie), JSON.stringify(adminLogin.body));
  const adminCookie = adminLogin.cookie;

  const roles = ["packing", "qc", "dispatch", "management", "staff"];
  const sessions = {};
  const password = "QaPass123!";

  for (const role of roles) {
    const email = `qa-${role}-${Date.now()}@example.com`;
    createdEmails.push(email);
    const create = await request("/api/users", adminCookie, {
      method: "POST",
      body: JSON.stringify({ name: `QA ${role}`, email, password, role }),
    });
    check(`Create ${role} account`, create.status === 201, JSON.stringify(create.json));
    const session = await login(email, password);
    check(`${role} login`, session.status === 200 && Boolean(session.cookie), JSON.stringify(session.body));
    sessions[role] = { ...session, email, id: create.json.user.id };
  }

  const routeCases = [
    ["packing", "/packing", true],
    ["packing", "/quality", false],
    ["packing", "/settings", false],
    ["qc", "/quality", true],
    ["qc", "/packing", false],
    ["qc", "/settings", false],
    ["dispatch", "/dispatch", true],
    ["dispatch", "/packing", false],
    ["dispatch", "/settings", false],
    ["management", "/dashboard", true],
    ["management", "/packing", false],
    ["management", "/settings", false],
    ["staff", "/packing", true],
    ["staff", "/quality", true],
    ["staff", "/dispatch", true],
    ["staff", "/settings", false],
  ];

  for (const [role, path, allowed] of routeCases) {
    const result = await request(path, sessions[role].cookie);
    const restricted = result.text.includes("Access Restricted") || result.text.includes("Restricted Area");
    check(`${role} route ${path}`, result.status === 200 && (allowed ? !restricted : restricted), `status=${result.status} restricted=${restricted}`);
  }

  const adminUsers = await request("/api/users", adminCookie);
  check("Admin users API", adminUsers.status === 200 && Array.isArray(adminUsers.json?.users), JSON.stringify(adminUsers.json));

  for (const role of roles) {
    const forbidden = await request("/api/users", sessions[role].cookie);
    check(`${role} users API forbidden`, forbidden.status === 403, `status=${forbidden.status}`);
  }

  const apiCases = [
    ["packing", "/api/packing", true],
    ["qc", "/api/packing", false],
    ["dispatch", "/api/packing", false],
    ["management", "/api/packing", false],
    ["staff", "/api/packing", true],
    ["packing", "/api/quality", false],
    ["qc", "/api/quality", true],
    ["dispatch", "/api/quality", false],
    ["management", "/api/quality", false],
    ["staff", "/api/quality", true],
    ["packing", "/api/dispatch", false],
    ["qc", "/api/dispatch", false],
    ["dispatch", "/api/dispatch", true],
    ["management", "/api/dispatch", false],
    ["staff", "/api/dispatch", true],
    ["packing", "/api/orders", false],
    ["qc", "/api/orders", false],
    ["dispatch", "/api/orders", true],
    ["management", "/api/orders", true],
    ["staff", "/api/orders", true],
    ["packing", "/api/stock", true],
    ["qc", "/api/stock", false],
    ["dispatch", "/api/stock", true],
    ["management", "/api/stock", true],
    ["staff", "/api/stock", true],
  ];

  for (const [role, path, allowed] of apiCases) {
    const result = await request(path, sessions[role].cookie);
    check(`${role} API ${path}`, allowed ? result.status === 200 : result.status === 403, `status=${result.status}`);
  }

  const unauthMaster = await request("/api/master");
  check("Unauthenticated master API", unauthMaster.status === 401, `status=${unauthMaster.status}`);

  const adminMaster = await request("/api/master", adminCookie);
  check("Admin master API", adminMaster.status === 200, `status=${adminMaster.status}`);
  for (const role of roles) {
    const forbidden = await request("/api/master", sessions[role].cookie);
    check(`${role} master API forbidden`, forbidden.status === 403, `status=${forbidden.status}`);
  }

  const target = sessions.packing;
  const duplicate = await request("/api/users", adminCookie, {
    method: "POST",
    body: JSON.stringify({ name: "Duplicate", email: target.email, password, role: "packing" }),
  });
  check("Duplicate email rejected", duplicate.status === 409, `status=${duplicate.status}`);

  const invalidRole = await request("/api/users", adminCookie, {
    method: "POST",
    body: JSON.stringify({ name: "Invalid", email: `qa-invalid-${Date.now()}@example.com`, password, role: "owner" }),
  });
  check("Invalid role rejected", invalidRole.status === 400, `status=${invalidRole.status}`);

  const disable = await request("/api/users", adminCookie, {
    method: "PATCH",
    body: JSON.stringify({ id: target.id, active: false }),
  });
  check("Disable account", disable.status === 200 && disable.json?.user?.active === false, JSON.stringify(disable.json));

  const disabledLogin = await login(target.email, password);
  check("Disabled login blocked", disabledLogin.status === 403, `status=${disabledLogin.status}`);

  const enable = await request("/api/users", adminCookie, {
    method: "PATCH",
    body: JSON.stringify({ id: target.id, active: true }),
  });
  check("Re-enable account", enable.status === 200 && enable.json?.user?.active === true, JSON.stringify(enable.json));

  const reset = await request("/api/users", adminCookie, {
    method: "PATCH",
    body: JSON.stringify({ id: target.id, password: "QaReset123!" }),
  });
  check("Password reset", reset.status === 200, JSON.stringify(reset.json));
  const resetLogin = await login(target.email, "QaReset123!");
  check("Reset password login", resetLogin.status === 200, `status=${resetLogin.status}`);

  const roleUpdate = await request("/api/users", adminCookie, {
    method: "PATCH",
    body: JSON.stringify({ id: target.id, role: "qc" }),
  });
  check("Role update", roleUpdate.status === 200 && roleUpdate.json?.user?.role === "qc", JSON.stringify(roleUpdate.json));

  const cleanup = await request(`/api/users?id=${target.id}`, adminCookie, { method: "DELETE" });
  check("Delete temporary account", cleanup.status === 200, JSON.stringify(cleanup.json));
  createdEmails.splice(createdEmails.indexOf(target.email), 1);

  console.log("QA SUMMARY: all checks passed");
}

try {
  await main();
} catch (error) {
  console.error("QA FAILED", error.message);
  process.exitCode = 1;
} finally {
  for (const email of createdEmails) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      await prisma.user.delete({ where: { id: user.id } }).catch(() => null);
    }
  }
  await prisma.$disconnect();
}
