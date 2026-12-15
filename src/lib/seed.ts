import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { ensureBuiltInAsset } from "@/lib/storage";
import { generateQrToken } from "@/lib/codes";
import {
  barcodeFromOrdinal,
  DEFAULT_MASTER_LISTS,
  makeFinalLot,
  makeOpeningGroupNo,
  makeOpeningStockLot,
  makePackingBatchNo,
  makePackingLot,
} from "@/lib/quicklime";

const SAMPLE_ASSETS: Array<{
  id: string;
  label: string;
  storageKey: string;
  svg: string;
}> = [
  {
    id: "sample-brand-showcase",
    label: "EasternBulk Quicklime Showcase",
    storageKey: "sample-brand-showcase.svg",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <defs>
    <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#17365d"/>
      <stop offset="55%" stop-color="#2f75b5"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="800" height="1000" rx="44" fill="url(#bg1)"/>
  <circle cx="400" cy="310" r="140" fill="#ffffff" fill-opacity="0.1" stroke="#93c5fd" stroke-width="10"/>
  <polygon points="400,205 495,380 305,380" fill="none" stroke="#ffffff" stroke-width="16" stroke-linejoin="round"/>
  <text x="400" y="545" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="62" font-weight="900" letter-spacing="4">QUICKLIME</text>
  <text x="400" y="605" text-anchor="middle" fill="#bfdbfe" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" letter-spacing="3">LIME PRODUCTS PRIVATE LIMITED</text>
  <rect x="170" y="690" width="460" height="82" rx="18" fill="#ffffff" fill-opacity="0.15" stroke="#ffffff" stroke-opacity="0.35"/>
  <text x="400" y="741" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="800" letter-spacing="2">EASTERNBULK CERTIFIED</text>
  <text x="400" y="885" text-anchor="middle" fill="#cbd5e1" font-family="Segoe UI, Arial, sans-serif" font-size="22">Verified Industrial Quicklime Bag</text>
</svg>`,
  },
  {
    id: "sample-authenticity-seal",
    label: "Quality & Purity Verified Seal",
    storageKey: "sample-authenticity-seal.svg",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#064e3b"/>
      <stop offset="55%" stop-color="#065f46"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="800" height="1000" rx="44" fill="url(#bg2)"/>
  <circle cx="400" cy="350" r="150" fill="#10b981" fill-opacity="0.18" stroke="#34d399" stroke-width="10"/>
  <path d="M332 355 L378 402 L475 305" fill="none" stroke="#6ee7b7" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="400" y="610" text-anchor="middle" fill="#ecfdf5" font-family="Segoe UI, Arial, sans-serif" font-size="48" font-weight="800">QC Verified Bag</text>
  <text x="400" y="670" text-anchor="middle" fill="#a7f3d0" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="600">Laboratory Tested Quicklime</text>
  <rect x="190" y="750" width="420" height="68" rx="34" fill="#10b981" fill-opacity="0.24" stroke="#34d399" stroke-width="2"/>
  <text x="400" y="794" text-anchor="middle" fill="#d1fae5" font-family="Segoe UI, Arial, sans-serif" font-size="23" font-weight="700">GENUINE PLANT ORIGIN</text>
</svg>`,
  },
  {
    id: "sample-campaign-card",
    label: "Handling & Storage Advisory",
    storageKey: "sample-campaign-card.svg",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <defs>
    <linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#17365d"/>
    </linearGradient>
  </defs>
  <rect width="800" height="1000" rx="44" fill="url(#bg3)"/>
  <rect x="100" y="180" width="600" height="640" rx="28" fill="#ffffff" fill-opacity="0.08" stroke="#60a5fa" stroke-opacity="0.4" stroke-width="3"/>
  <text x="400" y="305" text-anchor="middle" fill="#f8fafc" font-family="Segoe UI, Arial, sans-serif" font-size="46" font-weight="800">QUICKLIME HANDLING</text>
  <text x="400" y="420" text-anchor="middle" fill="#bfdbfe" font-family="Segoe UI, Arial, sans-serif" font-size="28">Keep Sealed in Dry Storage</text>
  <text x="400" y="490" text-anchor="middle" fill="#bfdbfe" font-family="Segoe UI, Arial, sans-serif" font-size="28">Avoid Moisture Exposure</text>
  <text x="400" y="560" text-anchor="middle" fill="#bfdbfe" font-family="Segoe UI, Arial, sans-serif" font-size="28">Use PPE During Unloading</text>
  <text x="400" y="715" text-anchor="middle" fill="#e2e8f0" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700">THANK YOU FOR CHOOSING OUR PRODUCT</text>
</svg>`,
  },
];

let seedPromise: Promise<void> | null = null;

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function daysAheadIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function maybeSeedOperationalStarter(
  allowDemoData: boolean
): Promise<void> {
  if (!allowDemoData) return;
  const [bagCount, adminUser] = await Promise.all([
    prisma.bag.count(),
    prisma.user.findFirst({
      where: { role: "admin" },
      select: { id: true },
    }),
  ]);
  if (bagCount === 0 && adminUser) {
    await seedOperationalStarter(adminUser.id);
  }
}

async function runSeed(): Promise<void> {
  const allowDemoData =
    process.env.NODE_ENV !== "production" ||
    process.env.SEED_DEMO_DATA === "true";
  const allowDemoUsers =
    process.env.NODE_ENV !== "production" ||
    process.env.ENABLE_DEMO_LOGIN === "true";

  // Fast path on serverless cold starts when DB and built-in assets are already seeded:
  // skips Supabase Storage uploads and sequential upsert round-trips.
  const [existingMaster, existingBuiltInImages, existingUsers] =
    await Promise.all([
      prisma.masterConfig.findUnique({
        where: { id: "default" },
        select: { id: true },
      }),
      prisma.publicImage.count({ where: { isBuiltIn: true } }),
      prisma.user.count(),
    ]);

  if (
    existingMaster &&
    existingBuiltInImages >= SAMPLE_ASSETS.length &&
    existingUsers > 0
  ) {
    await maybeSeedOperationalStarter(allowDemoData);
    return;
  }

  await Promise.all([
    ...SAMPLE_ASSETS.map(async (asset) => {
      await ensureBuiltInAsset(asset.storageKey, asset.svg);
      await prisma.publicImage.upsert({
        where: { storageKey: asset.storageKey },
        update: {},
        create: {
          id: asset.id,
          label: asset.label,
          storageKey: asset.storageKey,
          mimeType: "image/svg+xml",
          isBuiltIn: true,
        },
      });
    }),
    prisma.masterConfig.upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        kilns: JSON.stringify(DEFAULT_MASTER_LISTS.kilns),
        screens: JSON.stringify(DEFAULT_MASTER_LISTS.screens),
        sizes: JSON.stringify(DEFAULT_MASTER_LISTS.sizes),
        silos: JSON.stringify(DEFAULT_MASTER_LISTS.silos),
        shifts: JSON.stringify(DEFAULT_MASTER_LISTS.shifts),
        qualities: JSON.stringify(DEFAULT_MASTER_LISTS.qualities),
        locations: JSON.stringify(DEFAULT_MASTER_LISTS.locations),
        shelfLife: DEFAULT_MASTER_LISTS.shelfLife,
        w1: DEFAULT_MASTER_LISTS.w1,
        w2: DEFAULT_MASTER_LISTS.w2,
        dead: DEFAULT_MASTER_LISTS.dead,
        defaultPublicViewMode: "customer_card",
        defaultPublicImageId: "sample-brand-showcase",
      },
    }),
  ]);

  if (existingUsers > 0) {
    await maybeSeedOperationalStarter(allowDemoData);
    return;
  }

  const envAdminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const envAdminPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  const envAdminName = process.env.SEED_ADMIN_NAME?.trim() || "Plant Admin";

  if (envAdminEmail && envAdminPassword && envAdminPassword.length >= 8) {
    const adminHash = await bcrypt.hash(envAdminPassword, 12);
    const admin = await prisma.user.upsert({
      where: { email: envAdminEmail },
      update: {},
      create: {
        email: envAdminEmail,
        name: envAdminName,
        passwordHash: adminHash,
        role: "admin",
      },
    });

    const envStaffEmail = process.env.SEED_STAFF_EMAIL?.trim().toLowerCase();
    const envStaffPassword = process.env.SEED_STAFF_PASSWORD?.trim();
    if (envStaffEmail && envStaffPassword && envStaffPassword.length >= 8) {
      const staffHash = await bcrypt.hash(envStaffPassword, 12);
      await prisma.user.upsert({
        where: { email: envStaffEmail },
        update: {},
        create: {
          email: envStaffEmail,
          name: process.env.SEED_STAFF_NAME?.trim() || "Plant Staff",
          passwordHash: staffHash,
          role: "staff",
        },
      });
    }

    if (allowDemoData) {
      await seedOperationalStarter(admin.id);
    }
    return;
  }

  if (!allowDemoUsers) {
    // Production mode without SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD:
    // never create default weak demo credentials.
    return;
  }

  const adminHash = await bcrypt.hash("Admin123!", 10);
  const staffHash = await bcrypt.hash("Staff123!", 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@dualscan.local" },
    update: {},
    create: {
      email: "admin@dualscan.local",
      name: "Admin Operator",
      passwordHash: adminHash,
      role: "admin",
    },
  });

  await prisma.user.upsert({
    where: { email: "staff@dualscan.local" },
    update: {},
    create: {
      email: "staff@dualscan.local",
      name: "Plant Staff",
      passwordHash: staffHash,
      role: "staff",
    },
  });

  if (allowDemoData) {
    await seedOperationalStarter(admin.id);
  }
}

async function seedOperationalStarter(adminId: string): Promise<void> {
  const p1 = await prisma.teamMember.upsert({
    where: { team_name: { team: "packing", name: "Rajesh Kumar" } },
    update: {},
    create: {
      team: "packing",
      employeeId: "PK-101",
      name: "Rajesh Kumar",
      designation: "Packing Supervisor",
      active: true,
    },
  });
  await prisma.teamMember.upsert({
    where: { team_name: { team: "packing", name: "Suresh Yadav" } },
    update: {},
    create: {
      team: "packing",
      employeeId: "PK-102",
      name: "Suresh Yadav",
      designation: "Loader Operator",
      active: true,
    },
  });
  const qc1 = await prisma.teamMember.upsert({
    where: { team_name: { team: "quality", name: "Dr. Anita Verma" } },
    update: {},
    create: {
      team: "quality",
      employeeId: "QC-201",
      name: "Dr. Anita Verma",
      designation: "Lead Quality Controller",
      active: true,
    },
  });
  await prisma.teamMember.upsert({
    where: { team_name: { team: "quality", name: "M. Patel" } },
    update: {},
    create: {
      team: "quality",
      employeeId: "QC-202",
      name: "M. Patel",
      designation: "Lab Analyst",
      active: true,
    },
  });

  await prisma.masterConfig.update({
    where: { id: "default" },
    data: {
      defaultPackingPersonId: p1.id,
      defaultQualityControllerId: qc1.id,
    },
  });

  const transporter = await prisma.transporter.create({
    data: {
      code: "TR-01",
      name: "Shree Balaji Logistics",
      contact: "Vikram Singh",
      mobile: "+91 98200 11223",
      gst: "27AABCS1234F1Z5",
      vendorId: "VEND-401",
      active: true,
    },
  });

  const customer = await prisma.customer.upsert({
    where: { name: "Apex Steel & Alloys Ltd" },
    update: {},
    create: {
      code: "CUST-01",
      name: "Apex Steel & Alloys Ltd",
      destination: "Pune Plant II",
      contact: "R. Deshmukh",
      phone: "+91 98111 44556",
      active: true,
    },
  });

  const today = daysAgoIso(0);
  const twoDaysAgo = daysAgoIso(2);
  const expiredDate = daysAgoIso(49);

  const po = await prisma.purchaseOrder.create({
    data: {
      customerId: customer.id,
      poNumber: "PO-2026-104",
      poDate: daysAgoIso(7),
      poReceivedDate: daysAgoIso(6),
      poApprovedDate: daysAgoIso(5),
      size: "K1 Size 1",
      quality: "High Purity",
      qty: 10.0,
      originalQty: 10.0,
      dueDate: daysAheadIso(10),
      destination: "Pune Plant II",
      marketing: "A. Mehta",
      remarks: "Primary furnace grade quicklime supply",
      status: "Open",
    },
  });

  await prisma.dispatchPlan.create({
    data: {
      date: today,
      poId: po.id,
      poNumber: po.poNumber,
      customer: customer.name,
      size: "K1 Size 1",
      quality: "High Purity",
      qty: 3.0,
      destination: po.destination,
      remarks: "Scheduled morning truck",
    },
  });

  // Pre-generate 20 serial barcodes (00001..00020)
  const tokens: Array<{ barcodeNo: string; ordinal: number; qrToken: string }> =
    [];
  for (let i = 1; i <= 20; i++) {
    const barcodeNo = barcodeFromOrdinal(i);
    const qrToken =
      i === 1
        ? "k9Xm2pLq8vR4nT7w"
        : i === 2
          ? "m4Np9wRt2yK6vB3q"
          : generateQrToken();
    const rec = await prisma.barcodeToken.upsert({
      where: { barcodeNo },
      update: {},
      create: {
        barcodeNo,
        ordinal: i,
        qrToken,
        status: i <= 8 ? "USED" : "UNUSED",
        usedAt: i <= 8 ? new Date() : null,
      },
    });
    tokens.push(rec);
  }

  // Batch 1 (5 bags, 00001..00005, High Purity)
  const batch1No = makePackingBatchNo(
    { packedDate: today, kiln: "Kiln 1", shift: "A" },
    1
  );
  const batch1PackingLot = makePackingLot(
    {
      kiln: "Kiln 1",
      size: "K1 Size 1",
      silo: "Silo 1",
      packedDate: today,
      shift: "A",
    },
    1
  );
  const batch1FinalLot = makeFinalLot({
    kiln: "Kiln 1",
    quality: "High Purity",
    size: "K1 Size 1",
    silo: "Silo 1",
    packedDate: today,
    shift: "A",
  });

  const dispatchedBags = [];
  for (let i = 0; i < 5; i++) {
    const t = tokens[i];
    const qty = i === 0 ? 1.02 : i === 1 ? 0.995 : 1.005;
    const bag = await prisma.bag.upsert({
      where: { barcodeNo: t.barcodeNo },
      update: {},
      create: {
        barcodeNo: t.barcodeNo,
        qrToken: t.qrToken,
        stockSource: "NORMAL",
        batchId: "SEED-BATCH-1",
        batchNo: batch1No,
        packedDate: today,
        manufacturingDate: today,
        shift: "A",
        kiln: "Kiln 1",
        screen: "Kiln 1 Screen",
        size: "K1 Size 1",
        silo: "Silo 1",
        qty,
        location: "Quicklime Storage Area",
        originalLocation: "Quicklime Storage Area",
        packedBy: p1.name,
        packingLot: batch1PackingLot,
        lot: batch1FinalLot,
        quality: "High Purity",
        qualityApproved: true,
        qcPurity: 94.2,
        qcBy: qc1.name,
        qcDate: today,
        qcRemarks: "CaO purity well above 92% spec",
        publicViewMode: i === 1 ? "image_only" : "customer_card",
        publicImageId: "sample-brand-showcase",
        createdById: adminId,
      },
    });
    if (i < 3) dispatchedBags.push(bag);
  }

  // Approved Truck Dispatch using 00001..00003
  const packingTotal = dispatchedBags.reduce((a, b) => a + b.qty, 0);
  const wb = Number((packingTotal + 0.015).toFixed(3));
  const diff = Number((wb - packingTotal).toFixed(3));
  await prisma.dispatchBatch.create({
    data: {
      truckBatchId: "TRUCK-SEED-01",
      dispatchDate: today,
      transporterId: transporter.id,
      transporterName: transporter.name,
      vehicle: "MH12TR4092",
      invoice: "INV-2026-081",
      poId: po.id,
      poNumber: po.poNumber,
      customer: customer.name,
      destination: po.destination,
      poRequiredSize: "K1 Size 1",
      quality: "High Purity",
      plannedPrimaryBags: 3,
      loadingShift: "A",
      loadedBy: p1.name,
      weighbridgeWeight: wb,
      packingTotalQty: packingTotal,
      weightDifference: diff,
      weightVariancePct: (diff / packingTotal) * 100,
      qcStatus: "Approved",
      dispatchQcDate: today,
      dispatchQcBy: qc1.name,
      dispatchQcRemarks: "Clean dry covered truck verified at gate",
      items: {
        create: dispatchedBags.map((b) => ({
          bagId: b.id,
          barcodeNo: b.barcodeNo,
          lot: b.lot,
          qty: b.qty,
          size: b.size,
          quality: b.quality,
          packedDate: b.packedDate,
          location: b.location,
        })),
      },
    },
  });

  // Batch 2 (2 bags, 00006..00007, Pending QC)
  const batch2No = makePackingBatchNo(
    { packedDate: twoDaysAgo, kiln: "Kiln 2", shift: "B" },
    1
  );
  const batch2PackingLot = makePackingLot(
    {
      kiln: "Kiln 2",
      size: "K2 Size 1",
      silo: "Silo 3",
      packedDate: twoDaysAgo,
      shift: "B",
    },
    1
  );
  for (let i = 5; i < 7; i++) {
    const t = tokens[i];
    await prisma.bag.upsert({
      where: { barcodeNo: t.barcodeNo },
      update: {},
      create: {
        barcodeNo: t.barcodeNo,
        qrToken: t.qrToken,
        stockSource: "NORMAL",
        batchId: "SEED-BATCH-2",
        batchNo: batch2No,
        packedDate: twoDaysAgo,
        manufacturingDate: twoDaysAgo,
        shift: "B",
        kiln: "Kiln 2",
        screen: "Kiln 2 Screen",
        size: "K2 Size 1",
        silo: "Silo 3",
        qty: 1.0,
        location: "Warehouse Storage Area",
        originalLocation: "Warehouse Storage Area",
        packedBy: p1.name,
        packingLot: batch2PackingLot,
        lot: batch2PackingLot,
        quality: "Pending QC",
        qualityApproved: false,
        publicViewMode: "customer_card",
        publicImageId: "sample-authenticity-seal",
        createdById: adminId,
      },
    });
  }

  // Opening Stock expired bag (00008) for shelf-life demonstration
  const t8 = tokens[7];
  const osLot = makeOpeningStockLot(
    {
      kiln: "Kiln 1",
      quality: "Low Purity",
      size: "K1 Size 2",
      packedDate: expiredDate,
    },
    1
  );
  await prisma.bag.upsert({
    where: { barcodeNo: t8.barcodeNo },
    update: {},
    create: {
      barcodeNo: t8.barcodeNo,
      qrToken: t8.qrToken,
      stockSource: "OPENING_STOCK",
      openingGroupId: "OS-GROUP-SEED",
      openingGroupSequence: 1,
      openingGroupNo: makeOpeningGroupNo(daysAgoIso(10), 1),
      openingStockAsOf: daysAgoIso(10),
      weightBasis: "ACTUAL_INDIVIDUAL",
      batchId: "OS-GROUP-SEED",
      batchNo: makeOpeningGroupNo(daysAgoIso(10), 1),
      packedDate: expiredDate,
      manufacturingDate: expiredDate,
      shift: "OS",
      kiln: "Kiln 1",
      screen: "Kiln 1 Screen",
      size: "K1 Size 2",
      silo: "Silo 2",
      qty: 0.98,
      location: "Warehouse Storage Area",
      originalLocation: "Warehouse Storage Area",
      packedBy: "Opening Stock Migration",
      packingLot: osLot,
      lot: osLot,
      quality: "Low Purity",
      qualityApproved: true,
      qcPurity: 86.4,
      qcBy: qc1.name,
      qcDate: expiredDate,
      qcRemarks: "Opening stock migration — older batch",
      publicViewMode: "customer_card",
      publicImageId: "sample-campaign-card",
      createdById: adminId,
    },
  });
}

/**
 * Ensures Quicklime starter masters, users, barcodes, and sample records exist.
 */
export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}
