import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isApprovedQc, monthEndDate } from "@/lib/quicklime";
import { DISPATCH_READ_ROLES, DISPATCH_WRITE_ROLES } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(DISPATCH_READ_ROLES, "view Dispatch Plan");
  if ("response" in guard) return guard.response;

  const today = new Date().toISOString().slice(0, 10);
  const mode =
    request.nextUrl.searchParams.get("mode") === "month" ? "month" : "day";
  const selectedDay = request.nextUrl.searchParams.get("day") || today;
  const selectedMonth =
    request.nextUrl.searchParams.get("month") || today.slice(0, 7);

  const from = mode === "day" ? selectedDay : `${selectedMonth}-01`;
  const to = mode === "day" ? selectedDay : monthEndDate(selectedMonth);

  const [plans, approvedBatches, openPOs] = await Promise.all([
    prisma.dispatchPlan.findMany({
      where: { date: { gte: from, lte: to } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.dispatchBatch.findMany({
      where: { dispatchDate: { gte: from, lte: to } },
      include: { items: true },
    }),
    prisma.purchaseOrder.findMany({
      where: { status: { notIn: ["Cancelled", "Closed"] } },
      include: { customer: true },
      orderBy: { poDate: "desc" },
    }),
  ]);

  const approvedOnly = approvedBatches.filter((b) => isApprovedQc(b.qcStatus));

  const rows = plans.map((plan) => {
    const actual = approvedOnly
      .filter(
        (b) =>
          b.dispatchDate === plan.date &&
          b.poId === plan.poId &&
          b.quality === plan.quality
      )
      .reduce(
        (sum, b) =>
          sum +
          b.items
            .filter((it) => it.size === plan.size)
            .reduce((s, it) => s + it.qty, 0),
        0
      );

    const balance = Math.max(0, plan.qty - actual);
    const achievement = plan.qty > 0 ? (actual / plan.qty) * 100 : 0;
    let status = "PENDING";
    if (actual + 1e-9 >= plan.qty) status = "COMPLETED";
    else if (plan.date < today)
      status = actual <= 0 ? "NOT DISPATCHED" : "SHORT DISPATCHED";
    else if (actual > 0) status = "PARTIALLY DISPATCHED";

    return {
      ...plan,
      actual,
      balance: actual + 1e-9 >= plan.qty ? 0 : balance,
      achievement,
      status,
    };
  });

  return NextResponse.json({
    mode,
    from,
    to,
    rows,
    openPOs: openPOs.map((p) => ({
      id: p.id,
      poNumber: p.poNumber,
      customerName: p.customer.name,
      size: p.size,
      quality: p.quality,
      destination: p.destination || p.customer.destination,
    })),
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "create dispatch plans"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    date?: string;
    poId?: string;
    customer?: string;
    size?: string;
    quality?: string;
    qty?: number | string;
    destination?: string;
    remarks?: string;
  };

  const date = body.date?.trim() ?? "";
  const poId = body.poId?.trim() ?? "";
  const qty = Number(body.qty);

  if (!date || !poId || !(qty > 0)) {
    return NextResponse.json(
      { error: "Plan date, Customer PO, and planned quantity are required." },
      { status: 400 }
    );
  }

  const po = await prisma.purchaseOrder.findUnique({
    where: { id: poId },
    include: { customer: true },
  });
  if (!po) {
    return NextResponse.json({ error: "PO not found." }, { status: 404 });
  }

  const plan = await prisma.dispatchPlan.create({
    data: {
      date,
      poId: po.id,
      poNumber: po.poNumber,
      customer: body.customer?.trim() || po.customer.name,
      size: body.size?.trim() || po.size,
      quality: body.quality?.trim() || po.quality,
      qty,
      destination: body.destination?.trim() ?? po.destination,
      remarks: body.remarks?.trim() ?? "",
    },
  });

  return NextResponse.json({ plan }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "update dispatch plans"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    id?: string;
    missReason?: string;
    missReasonRemarks?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  const updated = await prisma.dispatchPlan.update({
    where: { id: body.id },
    data: {
      ...(typeof body.missReason === "string"
        ? {
            missReason: body.missReason,
            missReasonRemarks:
              body.missReason === "Other"
                ? body.missReasonRemarks ?? ""
                : "",
          }
        : {}),
      ...(typeof body.missReasonRemarks === "string" &&
      body.missReason === undefined
        ? { missReasonRemarks: body.missReasonRemarks.trim() }
        : {}),
    },
  });

  return NextResponse.json({ plan: updated });
}

export async function DELETE(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "delete dispatch plans"
  );
  if ("response" in guard) return guard.response;

  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }
  await prisma.dispatchPlan.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
