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

async function main() {
  const baseUrl = parseBaseUrl();
  console.log(`Running LimeTrace verification against: ${baseUrl}`);
  await verifyDatabaseIndexesAndRls();
  await verifyDistributedRateLimiter(baseUrl);
  const cookie = await signInAsAdmin(baseUrl);
  await verifyDashboardAndDrilldowns(baseUrl, cookie);
  await verifyScanSpecifiedLabQcFlow(baseUrl, cookie);
  await verifyScanLogsDrilldownAndCalendars(baseUrl, cookie);
  console.log("All database, RLS, security, Scan-to-QC, Scan Logs, and app checks passed.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
