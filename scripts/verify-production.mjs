import { PrismaClient } from "../src/generated/prisma/index.js";

const prisma = new PrismaClient();

function parseBaseUrl() {
  const arg = process.argv.find((a) => a.startsWith("--base-url="));
  const raw =
    arg?.split("=")[1] ||
    process.env.VERIFY_BASE_URL ||
    process.env.APP_PUBLIC_URL ||
    "http://127.0.0.1:3000";
  return raw.replace(/\/+$/, "");
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Verification failed: ${message}`);
  }
}

async function timedFetch(url, options = {}) {
  const start = performance.now();
  const res = await fetch(url, { redirect: "manual", ...options });
  const elapsedMs = Math.round(performance.now() - start);
  const text = await res.text();
  return { res, text, elapsedMs };
}

async function verifyDatabaseIndexesAndRls() {
  const tables = await prisma.$queryRawUnsafe(`
    SELECT tablename, rowsecurity
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);

  assert(tables.length >= 18, `Expected >= 18 tables, found ${tables.length}`);
  const disabledRls = tables.filter((t) => !t.rowsecurity);
  assert(
    disabledRls.length === 0,
    `RLS disabled on: ${disabledRls.map((t) => t.tablename).join(", ")}`
  );

  const policyRows = await prisma.$queryRawUnsafe(`
    SELECT count(*)::int AS cnt
    FROM pg_policies
    WHERE schemaname = 'public'
  `);
  assert(
    policyRows[0]?.cnt === 0,
    `Expected 0 Data API policies for full anon/authenticated lockdown, found ${policyRows[0]?.cnt}`
  );

  const indexRows = await prisma.$queryRawUnsafe(`
    SELECT indexname
    FROM pg_indexes
    WHERE schemaname = 'public'
  `);
  const indexSet = new Set(indexRows.map((r) => r.indexname));
  const requiredIndexes = [
    "BarcodeToken_status_ordinal_idx",
    "Bag_qualityApproved_packedDate_idx",
    "Bag_expiryDate_idx",
    "Bag_stockSource_createdAt_idx",
    "Bag_publicImageId_idx",
    "Bag_createdById_idx",
    "PoRevision_poId_idx",
    "DispatchPlan_poId_idx",
    "CustomerReturn_dispatchBatchId_idx",
    "CustomerReturn_status_idx",
    "ScanLog_scannedAt_idx",
    "ScanLog_barcodeNo_scannedAt_idx",
    "LoginAttempt_resetAt_idx",
  ];
  const missingIndexes = requiredIndexes.filter((name) => !indexSet.has(name));
  assert(
    missingIndexes.length === 0,
    `Missing Postgres indexes: ${missingIndexes.join(", ")}`
  );

  console.log(
    `[PASS] Database: ${tables.length} public tables with RLS=true (0 public Data API policies), all ${requiredIndexes.length} new indexes present.`
  );
}

async function verifyDistributedRateLimiter(baseUrl) {
  const syntheticEmail = `rate-limit-verify-${Date.now()}@example.com`;
  try {
    for (let i = 1; i <= 10; i++) {
      const { res } = await timedFetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: syntheticEmail,
          password: "wrong-password-check",
        }),
      });
      assert(
        res.status === 401,
        `Attempt ${i} expected 401, got ${res.status}`
      );
    }

    const row = await prisma.loginAttempt.findFirst({
      where: { rateKey: { endsWith: `:${syntheticEmail}` } },
    });
    assert(
      row && row.count === 10,
      `Expected LoginAttempt count=10 in Postgres, got ${row?.count}`
    );

    const { res: blockedRes } = await timedFetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: syntheticEmail,
        password: "wrong-password-check",
      }),
    });
    assert(
      blockedRes.status === 429,
      `Attempt 11 expected HTTP 429 from Postgres rate limiter, got ${blockedRes.status}`
    );

    console.log(
      `[PASS] Distributed Login Rate Limiter: 10 failed attempts recorded in Postgres -> 11th rejected with HTTP 429.`
    );
  } finally {
    await prisma.loginAttempt.deleteMany({
      where: { rateKey: { endsWith: `:${syntheticEmail}` } },
    });
  }
}

async function signInAsAdmin(baseUrl) {
  const email = process.env.SEED_ADMIN_EMAIL?.trim();
  const password = process.env.SEED_ADMIN_PASSWORD;
  assert(
    email && password,
    "SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set in .env"
  );

  const { res, text, elapsedMs } = await timedFetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert(
    res.status === 200,
    `Admin login failed (${res.status}): ${text}`
  );

  const setCookie = res.headers.get("set-cookie");
  assert(setCookie, "Missing session Set-Cookie on login response");
  const cookiePair = setCookie.split(";")[0];
  console.log(`[PASS] Admin login succeeded (${elapsedMs} ms).`);
  return cookiePair;
}

async function verifyDashboardAndDrilldowns(baseUrl, cookie) {
  const headers = { Cookie: cookie };

  const dashApi = await timedFetch(`${baseUrl}/api/dashboard`, { headers });
  assert(dashApi.res.status === 200, `/api/dashboard status ${dashApi.res.status}`);
  const snapshot = JSON.parse(dashApi.text);

  assert(
    typeof snapshot.pendingLabQcCount === "number",
    "Missing pendingLabQcCount in /api/dashboard"
  );
  assert(
    typeof snapshot.pendingDispatchQcCount === "number",
    "Missing pendingDispatchQcCount in /api/dashboard"
  );
  assert(
    snapshot.scanAnalytics &&
      typeof snapshot.scanAnalytics.totalScans === "number" &&
      Array.isArray(snapshot.scanAnalytics.topBags) &&
      Array.isArray(snapshot.scanAnalytics.recentScans),
    "Missing scanAnalytics fields in /api/dashboard"
  );

  console.log(
    `[PASS] /api/dashboard (${dashApi.elapsedMs} ms): totalScans=${snapshot.scanAnalytics.totalScans}, pendingLabQc=${snapshot.pendingLabQcCount}, pendingDispatchQc=${snapshot.pendingDispatchQcCount}.`
  );

  const routes = [
    ["/dashboard", "QR Scan Analytics"],
    ["/stock?bucket=SAFE", "Live Inventory"],
    ["/stock?bucket=WARNING", "Live Inventory"],
    ["/stock?bucket=DEAD%20WARNING", "Live Inventory"],
    ["/logs", "Scan Activity Logs"],
    ["/quality", "Scan Bag for Lab QC"],
    ["/dispatch", "Truck Dispatch"],
  ];

  const openPo = Array.isArray(snapshot.poSupplyRows)
    ? snapshot.poSupplyRows.find(
        (po) => po.status !== "Completed" && po.status !== "Cancelled"
      )
    : null;
  if (openPo) {
    routes.push([
      `/dispatch?poId=${encodeURIComponent(openPo.id)}`,
      "Assemble Truck Loading Batch",
    ]);
  }

  for (const [route, marker] of routes) {
    const page = await timedFetch(`${baseUrl}${route}`, { headers });
    assert(
      page.res.status === 200,
      `${route} returned HTTP ${page.res.status}`
    );
    assert(
      page.text.includes(marker),
      `${route} HTML (len=${page.text.length}) did not include expected marker "${marker}"`
    );
    console.log(
      `[PASS] GET ${route} (${page.elapsedMs} ms, ${page.text.length} bytes) -> 200 OK`
    );
  }
}

async function verifyScanSpecifiedLabQcFlow(baseUrl, cookie) {
  const headers = {
    Cookie: cookie,
    "Content-Type": "application/json",
  };
  const testBarcode = "Z9999";
  const testQrToken = `verify-labqc-${Date.now()}`;
  const today = new Date().toISOString().slice(0, 10);

  // Defensive cleanup before starting
  await prisma.scanLog.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.bag.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.barcodeToken.deleteMany({ where: { barcodeNo: testBarcode } });

  try {
    await prisma.barcodeToken.create({
      data: {
        barcodeNo: testBarcode,
        ordinal: 359974,
        qrToken: testQrToken,
        status: "UNUSED",
      },
    });

    // 1. Pack temporary test bag onto Z9999
    const packRes = await timedFetch(`${baseUrl}/api/packing`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        common: {
          packedDate: today,
          shift: "A",
          kiln: "Kiln 1",
          screen: "Kiln 1 Screen",
          size: "K1 Size 1",
          silo: "Silo 1",
          location: "Quicklime Storage Area",
          packedBy: "QC E2E Script",
          remarks: "Temporary Lab QC verification bag",
        },
        rows: [{ barcodeNo: testBarcode, qty: 1.0 }],
      }),
    });
    assert(
      packRes.res.status === 200 || packRes.res.status === 201,
      `Pack Z9999 failed (${packRes.res.status}): ${packRes.text}`
    );

    // 2. Scan code via /api/scan/resolve (simulating Lab QC scan)
    const scanRes = await timedFetch(`${baseUrl}/api/scan/resolve`, {
      method: "POST",
      headers,
      body: JSON.stringify({ rawCode: testBarcode }),
    });
    assert(
      scanRes.res.status === 200,
      `Scan Z9999 failed (${scanRes.res.status}): ${scanRes.text}`
    );
    const scanData = JSON.parse(scanRes.text);
    const bagId = scanData.bag?.id;
    assert(bagId, "Scan resolve did not return bag.id");

    // 3. Rejecting without remarks should fail 400
    const badRejectRes = await timedFetch(`${baseUrl}/api/quality`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        decision: "reject",
        bagId,
        qcDate: today,
        qcBy: "Lab E2E Chemist",
        qcRemarks: "",
      }),
    });
    assert(
      badRejectRes.res.status === 400,
      `Reject without remarks expected 400, got ${badRejectRes.res.status}`
    );

    // 4. Reject Z9999 while updating its net weight & remarks
    const rejectRes = await timedFetch(`${baseUrl}/api/quality`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        decision: "reject",
        bagId,
        qty: 1.075,
        location: "Warehouse Storage Area",
        bagRemarks: "Adjusted during Lab QC",
        qcDate: today,
        qcBy: "Lab E2E Chemist",
        qcPurity: 82.4,
        qcRemarks: "CaO below spec (<85%)",
      }),
    });
    assert(
      rejectRes.res.status === 200,
      `Reject Z9999 failed (${rejectRes.res.status}): ${rejectRes.text}`
    );

    // Confirm Z9999 is held in rejectedBags and qualityApproved=false
    const qAfterReject = await timedFetch(`${baseUrl}/api/quality`, { headers });
    const qJson1 = JSON.parse(qAfterReject.text);
    const foundRej = qJson1.rejectedBags?.find((b) => b.barcodeNo === testBarcode);
    assert(
      foundRej && Math.abs(foundRej.qty - 1.075) < 0.001,
      `Rejected bag Z9999 not found in rejectedBags or qty not updated (${foundRej?.qty})`
    );

    // 5. Re-inspect and Approve Z9999
    const approveRes = await timedFetch(`${baseUrl}/api/quality`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        decision: "approve",
        bagId,
        qty: 1.075,
        location: "Warehouse Storage Area",
        qcDate: today,
        qcBy: "Lab E2E Chemist",
        qcPurity: 94.3,
        quality: "High Purity",
        qcRemarks: "Re-tested sample cleared",
      }),
    });
    assert(
      approveRes.res.status === 200,
      `Approve Z9999 failed (${approveRes.res.status}): ${approveRes.text}`
    );

    const bagAfterApprove = await prisma.bag.findUnique({ where: { id: bagId } });
    assert(
      bagAfterApprove &&
        bagAfterApprove.qualityApproved === true &&
        bagAfterApprove.quality === "High Purity" &&
        bagAfterApprove.qcPurity === 94.3,
      "Bag Z9999 did not transition cleanly from QC Rejected -> Approved"
    );

    console.log(
      "[PASS] Scan-to-Lab-QC E2E: pack -> scan resolve -> bag reject + edit weight -> re-inspect approve -> cleanup verified."
    );
  } finally {
    await prisma.scanLog.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.bag.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.barcodeToken.deleteMany({ where: { barcodeNo: testBarcode } });
  }
}

async function verifyScanLogsDrilldownAndCalendars(baseUrl, cookie) {
  const authHeaders = {
    Cookie: cookie,
    "Content-Type": "application/json",
  };
  const testBarcode = "Z9998";
  const testQrToken = `verify-logs-${Date.now()}`;
  const packedDate = "2026-11-18";

  await prisma.scanLog.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.bag.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.barcodeToken.deleteMany({ where: { barcodeNo: testBarcode } });

  try {
    // 1. Ensure /api/logs rejects unauthenticated requests
    const unauthRes = await timedFetch(`${baseUrl}/api/logs`);
    assert(
      unauthRes.res.status === 401,
      `Unauthenticated GET /api/logs expected 401, got ${unauthRes.res.status}`
    );

    // 2. Pack temporary test bag onto Z9998 with distinct packedDate
    await prisma.barcodeToken.create({
      data: {
        barcodeNo: testBarcode,
        ordinal: 359973,
        qrToken: testQrToken,
        status: "UNUSED",
      },
    });

    const packRes = await timedFetch(`${baseUrl}/api/packing`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        common: {
          packedDate,
          shift: "A",
          kiln: "Kiln 1",
          screen: "Kiln 1 Screen",
          size: "K1 Size 1",
          silo: "Silo 1",
          location: "Quicklime Storage Area",
          packedBy: "Logs E2E Script",
          remarks: "Temporary scan logs verification bag",
        },
        rows: [{ barcodeNo: testBarcode, qty: 1.0 }],
      }),
    });
    assert(
      packRes.res.status === 200 || packRes.res.status === 201,
      `Pack Z9998 failed (${packRes.res.status}): ${packRes.text}`
    );

    // 3. Trigger public QR scan with iPhone UA + Vercel geo headers + staff trace
    const publicScanRes = await timedFetch(`${baseUrl}/q/${testQrToken}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
        "x-vercel-ip-city": "Chennai",
        "x-vercel-ip-country-region": "TN",
        "x-vercel-ip-country": "IN",
      },
    });
    assert(
      publicScanRes.res.status === 200,
      `Public scan /q/${testQrToken} expected 200, got ${publicScanRes.res.status}`
    );

    const staffScanRes = await timedFetch(`${baseUrl}/api/scan/resolve`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ rawCode: testBarcode }),
    });
    assert(
      staffScanRes.res.status === 200,
      `Staff scan resolve Z9998 expected 200, got ${staffScanRes.res.status}`
    );

    // 4. Verify /api/logs?bag=Z9998 drilldown + device/geo capture
    const bagLogsRes = await timedFetch(
      `${baseUrl}/api/logs?bag=${encodeURIComponent(testBarcode)}&tzOffset=330`,
      { headers: authHeaders }
    );
    assert(
      bagLogsRes.res.status === 200,
      `GET /api/logs?bag=Z9998 failed (${bagLogsRes.res.status})`
    );
    const bagLogsJson = JSON.parse(bagLogsRes.text);
    assert(
      bagLogsJson.bagContext?.barcodeNo === testBarcode &&
        bagLogsJson.bagContext?.totalAllTime === 2 &&
        bagLogsJson.bagContext?.publicAllTime === 1 &&
        bagLogsJson.bagContext?.staffAllTime === 1,
      `Unexpected bagContext counts for Z9998: ${JSON.stringify(bagLogsJson.bagContext)}`
    );
    const pubRow = bagLogsJson.logs?.find((l) => l.viewerRole === "public");
    assert(
      pubRow &&
        pubRow.userAgent.includes("iPhone") &&
        typeof pubRow.geoCountry === "string",
      "Public ScanLog row did not preserve iPhone UA or geoCountry string"
    );

    // 5. Verify Packed Date + Today Scan Date + Negative date filters
    const packedLogsRes = await timedFetch(
      `${baseUrl}/api/logs?packedDate=${packedDate}&scanPreset=today&tzOffset=330`,
      { headers: authHeaders }
    );
    assert(
      packedLogsRes.res.status === 200,
      `GET /api/logs packedDate+today failed (${packedLogsRes.res.status})`
    );
    const packedJson = JSON.parse(packedLogsRes.text);
    assert(
      packedJson.summary?.totalScans >= 2 &&
        packedJson.logs?.some((l) => l.barcodeNo === testBarcode) &&
        packedJson.summary?.todayTotal >= 2,
      `Expected >=2 scans for packedDate=${packedDate} scanned today, got ${packedJson.summary?.totalScans}`
    );

    const emptyDateRes = await timedFetch(
      `${baseUrl}/api/logs?bag=${testBarcode}&scanPreset=date&scanDate=2025-01-01&tzOffset=330`,
      { headers: authHeaders }
    );
    assert(
      emptyDateRes.res.status === 200,
      `GET /api/logs emptyDate expected 200, got ${emptyDateRes.res.status}: ${emptyDateRes.text}`
    );
    const emptyDateJson = JSON.parse(emptyDateRes.text);
    assert(
      emptyDateJson.logs?.length === 0 && emptyDateJson.summary?.totalScans === 0,
      `Expected 0 logs on scanDate=2025-01-01, got ${emptyDateJson.logs?.length}`
    );

    // 5b. Verify multi-day Scan Date Range & multi-day Packed Date Range
    const istToday = new Date(Date.now() + 330 * 60_000)
      .toISOString()
      .slice(0, 10);
    const istYesterday = new Date(Date.now() + 330 * 60_000 - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const rangeLogsRes = await timedFetch(
      `${baseUrl}/api/logs?bag=${testBarcode}&scanPreset=range&scanFrom=${istYesterday}&scanTo=${istToday}&packedFrom=2026-11-15&packedTo=2026-11-20&tzOffset=330`,
      { headers: authHeaders }
    );
    assert(
      rangeLogsRes.res.status === 200,
      `Multi-day scan/packed range expected 200, got ${rangeLogsRes.res.status}: ${rangeLogsRes.text}`
    );
    const rangeJson = JSON.parse(rangeLogsRes.text);
    assert(
      rangeJson.logs?.length === 2 &&
        rangeJson.appliedFilters?.scanPreset === "range" &&
        rangeJson.appliedFilters?.packedFrom === "2026-11-15" &&
        rangeJson.appliedFilters?.packedTo === "2026-11-20",
      `Multi-day scan/packed range failed: ${rangeLogsRes.text}`
    );

    // 6. Verify SSR /logs?bag=Z9998 drilldown HTML renders cleanly
    const pageRes = await timedFetch(
      `${baseUrl}/logs?bag=${encodeURIComponent(testBarcode)}`,
      { headers: authHeaders }
    );
    assert(
      pageRes.res.status === 200 && pageRes.text.includes(`Bag ${testBarcode}`),
      `GET /logs?bag=${testBarcode} failed SSR drilldown check (${pageRes.res.status})`
    );

    console.log(
      `[PASS] Scan Logs Drilldown & Multi-Day Calendars: bag=${testBarcode} drilldown, readable iPhone UA, geo capture (${pubRow.geoCity || "local"}/${pubRow.geoCountry || "-"}), today, packedDate & multi-day range filters verified.`
    );
  } finally {
    await prisma.scanLog.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.bag.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.barcodeToken.deleteMany({ where: { barcodeNo: testBarcode } });
  }
}

async function loginUserForTest(baseUrl, email, password) {
  const { res, text } = await timedFetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { res, text };
}

async function verifyDepartmentRolesAndPermissions(baseUrl, adminCookie) {
  const adminHeaders = {
    Cookie: adminCookie,
    "Content-Type": "application/json",
  };
  const suffix = Date.now();
  const testPassword = "DeptRoleCheck#2026";
  const deptSpecs = [
    { role: "packing", name: "Verify Packing", email: `verify-pack-${suffix}@example.com`, expectedHome: "/packing" },
    { role: "qc", name: "Verify Lab QC", email: `verify-qc-${suffix}@example.com`, expectedHome: "/quality" },
    { role: "dispatch", name: "Verify Dispatch", email: `verify-dispatch-${suffix}@example.com`, expectedHome: "/dispatch" },
    { role: "management", name: "Verify Management", email: `verify-mgmt-${suffix}@example.com`, expectedHome: "/dashboard" },
  ];
  const createdIds = [];

  try {
    // 1. Admin creates 4 temporary department accounts + verify validation
    const badPwd = await timedFetch(`${baseUrl}/api/users`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "Short Pwd",
        email: `bad-pwd-${suffix}@example.com`,
        password: "123",
        role: "packing",
      }),
    });
    assert(
      badPwd.res.status === 400,
      `Short password expected 400, got ${badPwd.res.status}`
    );

    const cookiesByRole = {};
    for (const spec of deptSpecs) {
      const createRes = await timedFetch(`${baseUrl}/api/users`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          name: spec.name,
          email: spec.email,
          password: testPassword,
          role: spec.role,
        }),
      });
      assert(
        createRes.res.status === 201,
        `Create ${spec.role} user failed (${createRes.res.status}): ${createRes.text}`
      );
      const created = JSON.parse(createRes.text);
      createdIds.push(created.user.id);

      const login = await loginUserForTest(baseUrl, spec.email, testPassword);
      assert(
        login.res.status === 200,
        `Login as ${spec.role} failed (${login.res.status}): ${login.text}`
      );
      const loginJson = JSON.parse(login.text);
      assert(
        loginJson.user?.role === spec.role && loginJson.homePath === spec.expectedHome,
        `Expected ${spec.role} -> ${spec.expectedHome}, got role=${loginJson.user?.role}, homePath=${loginJson.homePath}`
      );
      const cookiePair = login.res.headers.get("set-cookie")?.split(";")[0];
      assert(cookiePair, `Missing cookie for ${spec.role}`);
      cookiesByRole[spec.role] = { cookie: cookiePair, id: created.user.id };
    }

    // Helper for API role matrix checks
    const expectStatus = async (roleKey, method, path, expectedStatus, body) => {
      const { res, text } = await timedFetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Cookie: cookiesByRole[roleKey].cookie,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert(
        res.status === expectedStatus,
        `Role=${roleKey} ${method} ${path} expected ${expectedStatus}, got ${res.status}: ${text}`
      );
      return text;
    };

    const expectPageMarker = async (roleKey, path, marker) => {
      const { res, text } = await timedFetch(`${baseUrl}${path}`, {
        headers: { Cookie: cookiesByRole[roleKey].cookie },
      });
      assert(
        res.status === 200 && text.includes(marker),
        `Role=${roleKey} GET ${path} expected marker "${marker}" (status=${res.status})`
      );
      return text;
    };

    const expectPageLacksMarker = async (roleKey, path, marker) => {
      const { res, text } = await timedFetch(`${baseUrl}${path}`, {
        headers: { Cookie: cookiesByRole[roleKey].cookie },
      });
      assert(
        res.status === 200 && !text.includes(marker),
        `Role=${roleKey} GET ${path} should NOT contain "${marker}"`
      );
    };

    // 2. Packing role: allowed on packing/barcodes/stock, blocked 403 on QC/dispatch/admin
    await expectStatus("packing", "GET", "/api/packing", 200);
    await expectStatus("packing", "GET", "/api/barcodes", 200);
    await expectStatus("packing", "POST", "/api/quality", 403, { decision: "approve" });
    await expectStatus("packing", "POST", "/api/dispatch-qc", 403, { decision: "Approved" });
    await expectStatus("packing", "POST", "/api/dispatch", 403, {});
    await expectStatus("packing", "GET", "/api/users", 403);
    await expectStatus("packing", "PATCH", "/api/master", 403, { shelfLife: 50 });
    await expectStatus("packing", "PATCH", "/api/master", 403, {
      defaultPublicViewMode: "IMAGE_ONLY",
    });
    await expectPageMarker("packing", "/quality", "Department Access Restricted");
    await expectPageMarker("packing", "/settings", "Department Access Restricted");
    await expectPageLacksMarker("packing", "/packing", "Full ERP");

    // 3. QA Checking (qc) role: allowed ONLY on quality, dispatch-qc, scanner; blocked 403 on dashboard/stock/lots/logs/returns/packing/barcodes/orders/dispatch/transfers/settings
    await expectStatus("qc", "GET", "/api/quality", 200);
    await expectStatus("qc", "GET", "/api/dispatch-qc", 200);
    await expectStatus("qc", "GET", "/api/dashboard", 403);
    await expectStatus("qc", "GET", "/api/stock", 403);
    await expectStatus("qc", "PATCH", "/api/stock", 403, {});
    await expectStatus("qc", "GET", "/api/lots", 403);
    await expectStatus("qc", "GET", "/api/logs", 403);
    await expectStatus("qc", "GET", "/api/returns", 403);
    await expectStatus("qc", "POST", "/api/returns", 403, {});
    await expectStatus("qc", "POST", "/api/packing", 403, {});
    await expectStatus("qc", "POST", "/api/barcodes", 403, { count: 1 });
    await expectStatus("qc", "POST", "/api/dispatch", 403, {});
    await expectStatus("qc", "POST", "/api/orders", 403, {});
    await expectStatus("qc", "POST", "/api/transfers", 403, {});
    await expectStatus("qc", "GET", "/api/users", 403);
    await expectPageMarker("qc", "/quality", "QA Checking Mode");
    await expectPageLacksMarker("qc", "/quality", "Full ERP");
    await expectPageMarker("qc", "/dashboard", "Department Access Restricted");
    await expectPageMarker("qc", "/stock", "Department Access Restricted");
    await expectPageMarker("qc", "/lots", "Department Access Restricted");
    await expectPageMarker("qc", "/logs", "Department Access Restricted");
    await expectPageMarker("qc", "/returns", "Department Access Restricted");
    await expectPageMarker("qc", "/packing", "Department Access Restricted");
    await expectPageMarker("qc", "/settings", "Department Access Restricted");

    // 4. Dispatch role: allowed on dispatch/orders/invoices, blocked 403 on Lab QC, Gate QC, packing, users
    await expectStatus("dispatch", "GET", "/api/orders", 200);
    await expectStatus("dispatch", "GET", "/api/invoices", 200);
    await expectStatus("dispatch", "GET", "/api/dispatch", 200);
    await expectStatus("dispatch", "POST", "/api/quality", 403, {});
    await expectStatus("dispatch", "POST", "/api/dispatch-qc", 403, {});
    await expectStatus("dispatch", "POST", "/api/packing", 403, {});
    await expectStatus("dispatch", "GET", "/api/users", 403);
    await expectPageMarker("dispatch", "/dispatch-qc", "Department Access Restricted");
    await expectPageLacksMarker("dispatch", "/dispatch", "Full ERP");

    // 5. Management role: read-only on dashboard/orders/invoices/stock/logs, blocked 403 on ALL writes
    await expectStatus("management", "GET", "/api/dashboard", 200);
    await expectStatus("management", "GET", "/api/orders", 200);
    await expectStatus("management", "GET", "/api/invoices", 200);
    await expectStatus("management", "GET", "/api/logs", 200);
    await expectStatus("management", "POST", "/api/orders", 403, {});
    await expectStatus("management", "POST", "/api/packing", 403, {});
    await expectStatus("management", "POST", "/api/quality", 403, {});
    await expectStatus("management", "POST", "/api/dispatch", 403, {});
    await expectStatus("management", "PATCH", "/api/stock", 403, {});
    await expectStatus("management", "POST", "/api/transfers", 403, {});
    await expectPageMarker("management", "/orders", "Read-Only Management View");
    await expectPageMarker("management", "/settings", "Department Access Restricted");
    await expectPageLacksMarker("management", "/invoices", "Full ERP");

    // 5b. Full Multi-Role Factory Flow Order: Packing -> QA Scan & Edit/Approve -> Dispatch Truck -> QA Gate Release -> Management Invoice Trace
    const flowBarcode = "Z9995";
    const flowQrToken = "E2E-FLOW-9995";
    const flowCustName = "E2E Flow Customer";
    const flowPoNo = "E2E-FLOW-PO";
    const flowVehicle = "E2EFLOW1";
    const flowInvoice = "INV-E2E-FLOW";

    const cleanupFlow = async () => {
      await prisma.scanLog.deleteMany({ where: { barcodeNo: flowBarcode } });
      await prisma.dispatchItem.deleteMany({ where: { barcodeNo: flowBarcode } });
      await prisma.dispatchBatch.deleteMany({
        where: { vehicle: flowVehicle, invoice: flowInvoice },
      });
      await prisma.purchaseOrder.deleteMany({ where: { poNumber: flowPoNo } });
      await prisma.customer.deleteMany({ where: { name: flowCustName } });
      await prisma.stockTransfer.deleteMany({ where: { barcodeNo: flowBarcode } });
      await prisma.bag.deleteMany({ where: { barcodeNo: flowBarcode } });
      await prisma.barcodeToken.deleteMany({ where: { barcodeNo: flowBarcode } });
    };

    await cleanupFlow();
    try {
      await prisma.barcodeToken.create({
        data: {
          ordinal: 9995,
          barcodeNo: flowBarcode,
          qrToken: flowQrToken,
          status: "UNUSED",
        },
      });
      const today = new Date().toISOString().slice(0, 10);
      const packExp = addUtcDaysYmd(today, 14);
      const qaExp = addUtcDaysYmd(today, 45);

      // Step 1: Packing Dept packs bag onto Z9995
      await expectStatus("packing", "POST", "/api/packing", 201, {
        common: {
          packedDate: today,
          expiryDate: packExp,
          shift: "A",
          kiln: "Kiln 1",
          screen: "Kiln 1 Screen",
          size: "K1 Size 1",
          silo: "Silo 1",
          location: "Quicklime Storage Area",
          packedBy: "Packing Dept E2E",
          remarks: "Factory flow packing test",
        },
        rows: [{ barcodeNo: flowBarcode, qty: 0.95 }],
      });

      // Step 2a: QA Checking scans Z9995, edits product values (qty + expiry + bay) with save_only
      const scanText = await expectStatus("qc", "POST", "/api/scan/resolve", 200, {
        rawCode: flowBarcode,
      });
      const scannedBagId = JSON.parse(scanText).bag?.id;
      assert(scannedBagId, "Expected resolved bag ID for Z9995");

      await expectStatus("qc", "POST", "/api/quality", 200, {
        decision: "save_only",
        bagId: scannedBagId,
        qty: 0.985,
        size: "K1 Size 1",
        location: "Warehouse Storage Area",
        kiln: "Kiln 1",
        silo: "Silo 1",
        expiryDate: qaExp,
        bagRemarks: "Adjusted weight & expiry at QA station",
      });

      const bagAfterEdit = await prisma.bag.findUnique({
        where: { id: scannedBagId },
      });
      assert(
        bagAfterEdit &&
          Math.abs(bagAfterEdit.qty - 0.985) < 0.0001 &&
          bagAfterEdit.expiryDate === qaExp &&
          bagAfterEdit.location === "Warehouse Storage Area" &&
          !bagAfterEdit.qualityApproved,
        `QA save_only mismatch: ${JSON.stringify(bagAfterEdit)}`
      );

      // Step 2b: QA Checking approves bag Z9995 with CaO 94.2%
      await expectStatus("qc", "POST", "/api/quality", 200, {
        decision: "approve",
        bagId: scannedBagId,
        qty: 0.985,
        size: "K1 Size 1",
        location: "Warehouse Storage Area",
        kiln: "Kiln 1",
        silo: "Silo 1",
        expiryDate: qaExp,
        bagRemarks: "Adjusted weight & expiry at QA station",
        qcDate: today,
        qcBy: "Dr. Anita Verma",
        qcPurity: 94.2,
        quality: "High Purity",
        qcRemarks: "Factory flow QA approved",
      });

      // Step 3: Dispatch creates Customer + PO and loads QA-approved bag onto Truck
      const custText = await expectStatus("dispatch", "POST", "/api/orders", 201, {
        action: "createCustomer",
        name: flowCustName,
        destination: "E2E Plant Yard",
      });
      const flowCustomerId = JSON.parse(custText).customer?.id;
      assert(flowCustomerId, "Expected temp flow customer ID");

      const poText = await expectStatus("dispatch", "POST", "/api/orders", 201, {
        action: "createPO",
        customerId: flowCustomerId,
        poNumber: flowPoNo,
        poDate: today,
        poReceivedDate: today,
        poApprovedDate: today,
        size: "K1 Size 1",
        quality: "High Purity",
        qty: 1.0,
        dueDate: qaExp,
      });
      const flowPoId = JSON.parse(poText).po?.id;
      assert(flowPoId, "Expected temp flow PO ID");

      const transporter = await prisma.transporter.findFirst({
        where: { active: true },
      });
      assert(transporter, "No active transporter found for flow test");

      const truckText = await expectStatus("dispatch", "POST", "/api/dispatch", 201, {
        dispatchDate: today,
        transporterId: transporter.id,
        vehicle: flowVehicle,
        invoice: flowInvoice,
        poId: flowPoId,
        size: "K1 Size 1",
        quality: "High Purity",
        primaryBags: 1,
        loadingShift: "A",
        loadedBy: "Dispatch Dept E2E",
        weighbridgeWeight: 0.99,
        bagIds: [scannedBagId],
      });
      const flowBatch = JSON.parse(truckText).batch;
      assert(
        flowBatch?.id && flowBatch.qcStatus === "Pending",
        `Expected Pending Gate QC truck batch, got ${JSON.stringify(flowBatch)}`
      );

      // Step 4: QA Checking releases truck at Gate Dispatch QC
      await expectStatus("qc", "POST", "/api/dispatch-qc", 200, {
        batchId: flowBatch.id,
        decision: "Approved",
        qcDate: today,
        qcBy: "Dr. Anita Verma",
        remarks: "Gate released E2E",
      });
      const releasedBatch = await prisma.dispatchBatch.findUnique({
        where: { id: flowBatch.id },
      });
      assert(
        releasedBatch?.qcStatus === "Approved",
        `Expected Gate QC Approved, got ${releasedBatch?.qcStatus}`
      );

      // Step 5: Management views delivered invoice in read-only ledger
      const invText = await expectStatus(
        "management",
        "GET",
        `/api/invoices?q=${encodeURIComponent(flowInvoice)}`,
        200
      );
      const invJson = JSON.parse(invText);
      const matchedInv = invJson.invoices?.find(
        (x) => x.invoice === flowInvoice
      );
      assert(
        matchedInv &&
          matchedInv.status === "Approved" &&
          matchedInv.bagRows?.some((r) => r.barcodeNo === flowBarcode),
        `Management invoice lookup missing ${flowInvoice}: ${invText}`
      );

      console.log(
        "[PASS] Factory Flow Order E2E (Packing -> QA Scan/Edit/Approve -> Dispatch Truck -> QA Gate Release -> Management Invoice) verified."
      );
    } finally {
      await cleanupFlow();
    }

    // 6. Disabling user immediately revokes existing session cookie and blocks new login
    const disableRes = await timedFetch(`${baseUrl}/api/users`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({
        id: cookiesByRole.packing.id,
        active: false,
      }),
    });
    assert(
      disableRes.res.status === 200,
      `Disable user expected 200, got ${disableRes.res.status}`
    );
    await expectStatus("packing", "GET", "/api/packing", 401);
    const blockedLogin = await loginUserForTest(
      baseUrl,
      deptSpecs[0].email,
      testPassword
    );
    assert(
      blockedLogin.res.status === 403,
      `Disabled user login expected 403, got ${blockedLogin.res.status}`
    );

    // 7. Delete test accounts via Admin API
    for (const id of createdIds) {
      const delRes = await timedFetch(
        `${baseUrl}/api/users?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: adminHeaders,
        }
      );
      assert(
        delRes.res.status === 200,
        `Delete test user ${id} expected 200, got ${delRes.res.status}`
      );
    }

    console.log(
      "[PASS] Department Roles (Packing, Lab QC, Dispatch, Management): route access, 403 boundaries, Gate QC separation, read-only Management, and instant session revocation verified."
    );
  } finally {
    await prisma.loginAttempt.deleteMany({
      where: {
        OR: deptSpecs.map((s) => ({ rateKey: { endsWith: `:${s.email}` } })),
      },
    });
    if (createdIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdIds } },
      });
    }
  }
}

function addUtcDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

async function verifyCustomExpiryAndSettingsQrMove(baseUrl, cookie) {
  const headers = { Cookie: cookie };
  const testBarcode = "Z9997";
  const testQrToken = "E2E-EXPIRY-9997";

  const [settingsRes, barcodesRes] = await Promise.all([
    timedFetch(`${baseUrl}/settings`, { headers }),
    timedFetch(`${baseUrl}/barcodes`, { headers }),
  ]);
  assert(
    settingsRes.res.status === 200,
    `/settings returned ${settingsRes.res.status}`
  );
  assert(
    settingsRes.text.includes("Plant Setup") &&
      settingsRes.text.includes("Public QR Defaults"),
    "/settings missing Plant Setup or Public QR Defaults tabs"
  );
  assert(
    !settingsRes.text.includes("45-Day Shelf Rules") &&
      !settingsRes.text.includes("Shelf Life (Days)"),
    "/settings still contains removed 45-Day Shelf Rules UI"
  );
  assert(
    barcodesRes.res.status === 200,
    `/barcodes returned ${barcodesRes.res.status}`
  );
  assert(
    !barcodesRes.text.includes("What Customers See When Scanning a QR Code") &&
      !barcodesRes.text.includes("Global Public QR Default"),
    "/barcodes still renders global Customer QR builder"
  );

  // Confirm /api/master accepts Customer QR settings cleanly for admin (idempotent round-trip)
  const master = await prisma.masterConfig.findUnique({
    where: { id: "default" },
  });
  assert(Boolean(master), "Default MasterConfig row not found");
  const masterSave = await timedFetch(`${baseUrl}/api/master`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      defaultPublicViewMode: master.defaultPublicViewMode,
      defaultPublicImageId: master.defaultPublicImageId,
      defaultPublicRedirectUrl: master.defaultPublicRedirectUrl,
      publicBrandTitle: master.publicBrandTitle,
      publicFooterNote: master.publicFooterNote,
      publicVisibleFields: master.publicVisibleFields,
      applyToAllBags: false,
    }),
  });
  assert(
    masterSave.res.status === 200,
    `Admin PATCH /api/master QR round-trip failed (${masterSave.res.status}): ${masterSave.text}`
  );

  await prisma.stockTransfer.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.scanLog.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.bag.deleteMany({ where: { barcodeNo: testBarcode } });
  await prisma.barcodeToken.deleteMany({ where: { barcodeNo: testBarcode } });

  try {
    await prisma.barcodeToken.create({
      data: {
        ordinal: 9997,
        barcodeNo: testBarcode,
        qrToken: testQrToken,
        status: "UNUSED",
      },
    });

    const today = new Date().toISOString().slice(0, 10);
    const initialExpiry = addUtcDaysYmd(today, 12);
    const updatedExpiry = addUtcDaysYmd(today, 60);

    const packRes = await timedFetch(`${baseUrl}/api/packing`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        common: {
          packedDate: today,
          expiryDate: initialExpiry,
          shift: "A",
          kiln: "Kiln 1",
          screen: "Kiln 1 Screen",
          size: "K1 Size 1",
          silo: "Silo 1",
          location: "Quicklime Storage Area",
          packedBy: "Expiry E2E Script",
          remarks: "Custom expiry E2E test",
        },
        rows: [{ barcodeNo: testBarcode, qty: 1.0 }],
      }),
    });
    assert(
      packRes.res.status === 201,
      `Pack Z9997 with custom expiryDate failed (${packRes.res.status}): ${packRes.text}`
    );

    const bag = await prisma.bag.findUnique({ where: { barcodeNo: testBarcode } });
    assert(
      bag && bag.expiryDate === initialExpiry,
      `Bag Z9997 expiryDate mismatch in DB: expected ${initialExpiry}, got ${bag?.expiryDate}`
    );

    const stockRes1 = await timedFetch(
      `${baseUrl}/api/stock?q=${encodeURIComponent(testBarcode)}`,
      { headers }
    );
    assert(stockRes1.res.status === 200, `GET /api/stock failed (${stockRes1.res.status})`);
    const stockJson1 = JSON.parse(stockRes1.text);
    const row1 = stockJson1.bags?.find((b) => b.barcodeNo === testBarcode);
    assert(
      row1 &&
        row1.expiryDate === initialExpiry &&
        row1.shelf?.endDate === initialExpiry &&
        row1.shelf?.days === 12,
      `GET /api/stock custom expiry mismatch: ${JSON.stringify(row1)}`
    );

    const badPatch = await timedFetch(`${baseUrl}/api/stock`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ bagIds: [bag.id], expiryDate: "invalid-date" }),
    });
    assert(
      badPatch.res.status === 400,
      `Expected 400 for invalid expiryDate on PATCH /api/stock, got ${badPatch.res.status}`
    );

    const patchRes = await timedFetch(`${baseUrl}/api/stock`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        bagIds: [bag.id],
        expiryDate: updatedExpiry,
        location: "Warehouse Storage Area",
        remarks: "Extended in E2E test",
      }),
    });
    assert(
      patchRes.res.status === 200,
      `PATCH /api/stock failed (${patchRes.res.status}): ${patchRes.text}`
    );

    const stockRes2 = await timedFetch(
      `${baseUrl}/api/stock?q=${encodeURIComponent(testBarcode)}`,
      { headers }
    );
    const stockJson2 = JSON.parse(stockRes2.text);
    const row2 = stockJson2.bags?.find((b) => b.barcodeNo === testBarcode);
    assert(
      row2 &&
        row2.expiryDate === updatedExpiry &&
        row2.shelf?.endDate === updatedExpiry &&
        row2.shelf?.days === 60 &&
        row2.shelf?.text === "SAFE" &&
        row2.location === "Warehouse Storage Area",
      `Updated stock row mismatch: ${JSON.stringify(row2)}`
    );
    console.log(
      `[OK] Custom Expiry & Settings QR Move verified (${initialExpiry} -> ${updatedExpiry})`
    );
  } finally {
    await prisma.stockTransfer.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.scanLog.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.bag.deleteMany({ where: { barcodeNo: testBarcode } });
    await prisma.barcodeToken.deleteMany({ where: { barcodeNo: testBarcode } });
  }
}

async function main() {
  const baseUrl = parseBaseUrl();
  console.log(`Running LimeTrace verification against: ${baseUrl}`);
  await verifyDatabaseIndexesAndRls();
  await verifyDistributedRateLimiter(baseUrl);
  const cookie = await signInAsAdmin(baseUrl);
  await verifyDashboardAndDrilldowns(baseUrl, cookie);
  await verifyScanSpecifiedLabQcFlow(baseUrl, cookie);
  await verifyScanLogsDrilldownAndCalendars(baseUrl, cookie);
  await verifyCustomExpiryAndSettingsQrMove(baseUrl, cookie);
  await verifyDepartmentRolesAndPermissions(baseUrl, cookie);
  console.log("All database, RLS, security, roles, Scan-to-QC, Scan Logs, custom expiry, and app checks passed.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
