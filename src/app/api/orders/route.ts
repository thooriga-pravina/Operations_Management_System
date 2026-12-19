import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DISPATCH_READ_ROLES, DISPATCH_WRITE_ROLES } from "@/lib/roles";
import { computePoSupplyRows } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(DISPATCH_READ_ROLES, "view Customer POs");
  if ("response" in guard) return guard.response;

  const [customers, purchaseOrders] = await Promise.all([
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    computePoSupplyRows(),
  ]);

  return NextResponse.json({ customers, purchaseOrders });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "create or revise Customer POs"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    action?:
      | "createCustomer"
      | "createPO"
      | "requestPOEdit"
      | "approvePOEdit"
      | "rejectPOEdit";
    code?: string;
    name?: string;
    destination?: string;
    contact?: string;
    phone?: string;
    gst?: string;
    customerId?: string;
    poNumber?: string;
    poDate?: string;
    poReceivedDate?: string;
    poApprovedDate?: string;
    size?: string;
    quality?: string;
    qty?: number | string;
    dueDate?: string;
    marketing?: string;
    remarks?: string;
    poId?: string;
    revisionId?: string;
    revDate?: string;
    reason?: string;
    reviewReason?: string;
  };

  if (body.action === "createCustomer") {
    const name = body.name?.trim() ?? "";
    if (!name) {
      return NextResponse.json(
        { error: "Customer Name is required." },
        { status: 400 }
      );
    }
    const existing = await prisma.customer.findUnique({ where: { name } });
    if (existing) {
      return NextResponse.json(
        { error: "Customer already exists." },
        { status: 409 }
      );
    }
    const customer = await prisma.customer.create({
      data: {
        code: body.code?.trim() ?? "",
        name,
        destination: body.destination?.trim() ?? "",
        contact: body.contact?.trim() ?? "",
        phone: body.phone?.trim() ?? "",
        gst: body.gst?.trim() ?? "",
      },
    });
    return NextResponse.json({ customer }, { status: 201 });
  }

  if (body.action === "createPO") {
    const customerId = body.customerId?.trim() ?? "";
    const poNumber = body.poNumber?.trim() ?? "";
    const poDate = body.poDate?.trim() ?? "";
    const poReceivedDate = body.poReceivedDate?.trim() ?? "";
    const poApprovedDate = body.poApprovedDate?.trim() ?? "";
    const size = body.size?.trim() ?? "";
    const quality = body.quality?.trim() ?? "";
    const qty = Number(body.qty);

    if (
      !customerId ||
      !poNumber ||
      !poDate ||
      !poReceivedDate ||
      !poApprovedDate ||
      !size ||
      !quality ||
      !(qty > 0)
    ) {
      return NextResponse.json(
        {
          error:
            "Customer, PO Number, PO Date, Received Date, Approved Date, Size, Quality, and Qty (>0) are required.",
        },
        { status: 400 }
      );
    }
    if (poReceivedDate < poDate) {
      return NextResponse.json(
        { error: "PO Received Date cannot be earlier than PO Date." },
        { status: 400 }
      );
    }
    if (poApprovedDate < poReceivedDate) {
      return NextResponse.json(
        { error: "PO Approved Date cannot be earlier than PO Received Date." },
        { status: 400 }
      );
    }

    const dup = await prisma.purchaseOrder.findUnique({
      where: { customerId_poNumber: { customerId, poNumber } },
    });
    if (dup) {
      return NextResponse.json(
        { error: "This PO number already exists for the selected customer." },
        { status: 409 }
      );
    }

    const po = await prisma.purchaseOrder.create({
      data: {
        customerId,
        poNumber,
        poDate,
        poReceivedDate,
        poApprovedDate,
        size,
        quality,
        qty,
        originalQty: qty,
        dueDate: body.dueDate?.trim() ?? "",
        destination: body.destination?.trim() ?? "",
        marketing: body.marketing?.trim() ?? "",
        remarks: body.remarks?.trim() ?? "",
        status: "Open",
      },
    });
    return NextResponse.json({ po }, { status: 201 });
  }

  if (body.action === "requestPOEdit") {
    const poId = body.poId?.trim() ?? "";
    const newSize = body.size?.trim() ?? "";
    const newQty = Number(body.qty);
    const revDate = body.revDate?.trim() ?? "";
    const newDue = body.dueDate?.trim() ?? "";
    const reason = body.reason?.trim() ?? "";

    if (!poId || !newSize || !(newQty > 0) || !revDate || !reason) {
      return NextResponse.json(
        {
          error:
            "Select a PO and enter revised size, quantity, date, and reason.",
        },
        { status: 400 }
      );
    }

    const rows = await computePoSupplyRows();
    const target = rows.find((r) => r.id === poId);
    if (!target) {
      return NextResponse.json({ error: "PO not found." }, { status: 404 });
    }
    if (newQty + 0.0005 < target.approved) {
      return NextResponse.json(
        {
          error: `Revised PO qty cannot be less than already approved supply (${target.approved.toFixed(3)} MT).`,
        },
        { status: 400 }
      );
    }

    await prisma.poRevision.create({
      data: {
        poId: target.id,
        revisionNo: target.revCount + 1,
        date: revDate,
        previousSize: target.size,
        newSize,
        previousQty: target.qty,
        newQty,
        previousDue: target.dueDate,
        newDue: newDue || target.dueDate,
        reason,
        status: "Pending",
        requestedBy: guard.user.name,
      },
    });

    return NextResponse.json({ ok: true, status: "Pending" });
  }

  if (body.action === "approvePOEdit" || body.action === "rejectPOEdit") {
    if (guard.user.role !== "admin") {
      return NextResponse.json(
        { error: "Only Plant Admin can approve or reject PO edits." },
        { status: 403 }
      );
    }

    const revisionId = body.revisionId?.trim() ?? "";
    const reviewReason = body.reviewReason?.trim() ?? "";
    if (!revisionId) {
      return NextResponse.json(
        { error: "PO edit request id is required." },
        { status: 400 }
      );
    }
    if (body.action === "rejectPOEdit" && !reviewReason) {
      return NextResponse.json(
        { error: "Enter a rejection reason." },
        { status: 400 }
      );
    }

    const revision = await prisma.poRevision.findUnique({
      where: { id: revisionId },
      include: { po: true },
    });
    if (!revision || revision.status !== "Pending") {
      return NextResponse.json(
        { error: "Pending PO edit request not found." },
        { status: 404 }
      );
    }

    if (body.action === "rejectPOEdit") {
      await prisma.poRevision.update({
        where: { id: revision.id },
        data: {
          status: "Rejected",
          reviewedBy: guard.user.name,
          reviewedAt: new Date().toISOString().slice(0, 10),
          reviewReason,
        },
      });
      return NextResponse.json({ ok: true, status: "Rejected" });
    }

    await prisma.$transaction([
      prisma.poRevision.update({
        where: { id: revision.id },
        data: {
          status: "Approved",
          reviewedBy: guard.user.name,
          reviewedAt: new Date().toISOString().slice(0, 10),
          reviewReason,
        },
      }),
      prisma.purchaseOrder.update({
        where: { id: revision.poId },
        data: {
          size: revision.newSize,
          qty: revision.newQty,
          dueDate: revision.newDue || revision.previousDue,
          status: "Open",
        },
      }),
    ]);

    return NextResponse.json({ ok: true, status: "Approved" });
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "modify Customer POs or customers"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    action?: "toggleCustomer" | "setPOStatus";
    id?: string;
    status?: string;
  };

  if (body.action === "toggleCustomer" && body.id) {
    const c = await prisma.customer.findUnique({ where: { id: body.id } });
    if (c) {
      await prisma.customer.update({
        where: { id: c.id },
        data: { active: !c.active },
      });
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setPOStatus" && body.id && body.status) {
    await prisma.purchaseOrder.update({
      where: { id: body.id },
      data: { status: body.status },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid update." }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "delete customers"
  );
  if ("response" in guard) return guard.response;

  const customerId = request.nextUrl.searchParams.get("customerId")?.trim();
  if (!customerId) {
    return NextResponse.json(
      { error: "customerId is required." },
      { status: 400 }
    );
  }
  const poCount = await prisma.purchaseOrder.count({ where: { customerId } });
  if (poCount > 0) {
    return NextResponse.json(
      {
        error:
          "Customer is linked to POs and cannot be deleted. Deactivate it instead.",
      },
      { status: 400 }
    );
  }
  await prisma.customer.delete({ where: { id: customerId } });
  return NextResponse.json({ ok: true });
}
