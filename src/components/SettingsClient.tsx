"use client";

import { useState } from "react";
import { Save, Shield, Trash2 } from "lucide-react";
import {
  DEFAULT_PUBLIC_FIELDS,
  type PublicFieldKey,
} from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  ImageGalleryPicker,
  MODE_LABELS,
  ModeChoiceGrid,
  PhoneQrPreview,
  PublicFieldsChecklist,
  type ImageOption,
  type SampleBagPreview,
} from "@/components/PublicQrStudioWidgets";
import {
  TeamRolesTab,
  type TeamUserAccount,
} from "@/components/TeamRolesTab";
import {
  AlertBanner,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

export type { TeamUserAccount };

export function SettingsClient({
  initialMaster,
  initialUsers = [],
  currentUserId = "",
  userRole,
  sampleBag,
  totalBagsCount = 0,
}: {
  initialMaster: MasterSnapshot;
  initialUsers?: TeamUserAccount[];
  currentUserId?: string;
  userRole: string;
  sampleBag?: SampleBagPreview;
  totalBagsCount?: number;
}) {
  const [master, setMaster] = useState<MasterSnapshot>(initialMaster);
  const [tab, setTab] = useState<
    "plant" | "qr" | "users" | "team" | "transporters"
  >("plant");

  const [kilns, setKilns] = useState(initialMaster.kilns.join(", "));
  const [screens, setScreens] = useState(initialMaster.screens.join(", "));
  const [sizes, setSizes] = useState(initialMaster.sizes.join(", "));
  const [silos, setSilos] = useState(initialMaster.silos.join(", "));
  const [shifts, setShifts] = useState(initialMaster.shifts.join(", "));
  const [qualities, setQualities] = useState(initialMaster.qualities.join(", "));
  const [locations, setLocations] = useState(initialMaster.locations.join(", "));

  const [defaultPublicViewMode, setDefaultPublicViewMode] = useState(
    initialMaster.defaultPublicViewMode
  );
  const [defaultPublicImageId, setDefaultPublicImageId] = useState<string | null>(
    initialMaster.defaultPublicImageId ?? null
  );
  const [defaultPublicRedirectUrl, setDefaultPublicRedirectUrl] = useState(
    initialMaster.defaultPublicRedirectUrl
  );
  const [publicBrandTitle, setPublicBrandTitle] = useState(
    initialMaster.publicBrandTitle
  );
  const [publicFooterNote, setPublicFooterNote] = useState(
    initialMaster.publicFooterNote
  );
  const [publicVisibleFields, setPublicVisibleFields] = useState<
    PublicFieldKey[]
  >(initialMaster.publicVisibleFields ?? DEFAULT_PUBLIC_FIELDS);
  const [applyToAllBags, setApplyToAllBags] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingQr, setSavingQr] = useState(false);

  const [ptEmpId, setPtEmpId] = useState("");
  const [ptName, setPtName] = useState("");
  const [ptDesig, setPtDesig] = useState("");
  const [qcEmpId, setQcEmpId] = useState("");
  const [qcName, setQcName] = useState("");
  const [qcDesig, setQcDesig] = useState("");

  const [trCode, setTrCode] = useState("");
  const [trName, setTrName] = useState("");
  const [trContact, setTrContact] = useState("");
  const [trMobile, setTrMobile] = useState("");
  const [trGst, setTrGst] = useState("");

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const splitCsv = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);

  async function savePlantSettings() {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/master", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kilns: splitCsv(kilns),
        screens: splitCsv(screens),
        sizes: splitCsv(sizes),
        silos: splitCsv(silos),
        shifts: splitCsv(shifts),
        qualities: splitCsv(qualities),
        locations: splitCsv(locations),
      }),
    });
    const data = (await res.json()) as {
      master?: MasterSnapshot;
      error?: string;
    };
    if (!res.ok || !data.master) {
      setError(data.error || "Failed to save plant parameters.");
      return;
    }
    setMaster(data.master);
    setNotice("Plant master parameters saved.");
  }

  async function saveQrSettings(applyToAll: boolean) {
    setError(null);
    setNotice(null);
    setSavingQr(true);
    try {
      const res = await fetch("/api/master", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultPublicViewMode,
          defaultPublicImageId: defaultPublicImageId || null,
          defaultPublicRedirectUrl,
          publicBrandTitle,
          publicFooterNote,
          publicVisibleFields,
          applyToAllBags: applyToAll,
        }),
      });
      const data = (await res.json()) as {
        master?: MasterSnapshot;
        error?: string;
      };
      if (!res.ok || !data.master) {
        setError(data.error || "Failed to save customer QR settings.");
        return;
      }
      setMaster(data.master);
      setNotice(
        applyToAll
          ? `Applied "${MODE_LABELS[defaultPublicViewMode] ?? defaultPublicViewMode}" to ALL ${totalBagsCount} bag(s) and saved as company default.`
          : `Saved company QR default (${MODE_LABELS[defaultPublicViewMode] ?? defaultPublicViewMode}) for inherited & future bags.`
      );
    } finally {
      setSavingQr(false);
    }
  }

  async function uploadPublicImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("label", file.name.replace(/\.[^.]+$/, ""));
      const res = await fetch("/api/images", { method: "POST", body: fd });
      const data = (await res.json()) as {
        image?: {
          id: string;
          label: string;
          mimeType: string;
          isBuiltIn: boolean;
        };
        error?: string;
      };
      e.target.value = "";
      if (!res.ok || !data.image) {
        setError(data.error || "Image upload failed.");
        return;
      }
      setMaster((prev) => ({
        ...prev,
        publicImages: [data.image!, ...prev.publicImages],
      }));
      setDefaultPublicImageId(data.image.id);
      setNotice(`Uploaded "${data.image.label}" to Showcase Library.`);
    } finally {
      setUploadingImage(false);
    }
  }

  async function deletePublicImage(img: ImageOption) {
    if (
      !window.confirm(
        `Delete uploaded image "${img.label}" permanently from storage? Any bags using it will fall back to the default showcase image.`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/images/${encodeURIComponent(img.id)}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to delete image.");
      return;
    }
    setMaster((prev) => ({
      ...prev,
      publicImages: prev.publicImages.filter((im) => im.id !== img.id),
    }));
    if (defaultPublicImageId === img.id) {
      setDefaultPublicImageId(null);
    }
    setNotice(`Deleted "${img.label}".`);
  }

  async function postMasterAction(payload: Record<string, unknown>, msg: string) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      master?: MasterSnapshot;
      error?: string;
    };
    if (!res.ok || !data.master) {
      setError(data.error || "Action failed.");
      return false;
    }
    setMaster(data.master);
    setNotice(msg);
    return true;
  }

  async function setDefaultPerson(
    key: "defaultPackingPersonId" | "defaultQualityControllerId",
    id: string
  ) {
    const res = await fetch("/api/master", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [key]: id }),
    });
    if (res.ok) {
      const data = (await res.json()) as { master: MasterSnapshot };
      setMaster(data.master);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System"
        title="Masters & Workspace Settings"
        description="Configure plant kilns, sizes, customer QR screens, team logins & roles, operators, and transporters."
        actions={
          <div className="no-scrollbar flex w-full overflow-x-auto rounded-xl border border-zinc-200 bg-white p-1 sm:inline-flex sm:w-auto">
            {(
              [
                ["plant", "Plant Setup"],
                ["qr", "Public QR Defaults"],
                ["users", "Logins & Roles"],
                ["team", "Packing & QC Team"],
                ["transporters", "Transporters"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === k
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      />

      <AlertBanner type="error" message={error} />
      <AlertBanner type="success" message={notice} />

      {tab === "users" && (
        <TeamRolesTab
          initialUsers={initialUsers}
          currentUserId={currentUserId}
          onNotice={setNotice}
          onError={setError}
        />
      )}

      {tab === "plant" && (
        <div className="space-y-6">
          <SurfaceCard
            title="Plant Parameters"
            subtitle="Comma-separated values apply live across Packing, QC, POs, and Stock (set Expiry Date directly per bag)"
            action={
              <button
                type="button"
                onClick={savePlantSettings}
                className={ui.btnTeal}
              >
                <Save className="h-3.5 w-3.5" />
                Save Changes
              </button>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ["Kilns", kilns, setKilns],
                ["Packing Screens", screens, setScreens],
                ["Material Sizes", sizes, setSizes],
                ["Packing Silos", silos, setSilos],
                ["Shifts", shifts, setShifts],
                ["Quality Types", qualities, setQualities],
                ["Storage Locations", locations, setLocations],
              ].map(([label, val, setter]) => (
                <div key={String(label)}>
                  <label className={ui.label}>{String(label)}</label>
                  <textarea
                    rows={2}
                    value={String(val)}
                    onChange={(e) =>
                      (setter as (v: string) => void)(e.target.value)
                    }
                    className={ui.input}
                  />
                </div>
              ))}
            </div>
          </SurfaceCard>

          {userRole === "admin" && (
            <SurfaceCard
              title="Reset Transactional Workspace"
              subtitle="Preserve master configuration, team directories, and transporters while clearing bags, POs, and dispatches"
              className="border-amber-200 bg-amber-50/40"
            >
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Reset all transactional data while preserving Master Setup?"
                    )
                  ) {
                    void postMasterAction(
                      { action: "resetTransactionalData" },
                      "Operational transactions cleared; Master Setup preserved."
                    );
                  }
                }}
                className={ui.btnDanger}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset Transactional Data
              </button>
            </SurfaceCard>
          )}
        </div>
      )}

      {tab === "qr" && (
        <SurfaceCard
          title="What Customers See When Scanning a QR Code"
          subtitle="Step 1: Pick screen style • Step 2: Customize • Watch the live phone preview on the right"
        >
          <div className="grid gap-6 lg:grid-cols-[1.45fr_0.95fr] lg:items-start">
            <div className="space-y-5">
              <div>
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  1. Pick What Appears on Phone Screen
                </div>
                <ModeChoiceGrid
                  mode={defaultPublicViewMode}
                  redirectUrl={defaultPublicRedirectUrl}
                  onSelectMode={setDefaultPublicViewMode}
                  onChangeRedirectUrl={setDefaultPublicRedirectUrl}
                />
              </div>

              {(defaultPublicViewMode === "image_only" ||
                defaultPublicViewMode === "image_and_card") && (
                <div className="border-t border-zinc-100 pt-4">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    2. Pick or Upload Your Photo
                  </div>
                  <ImageGalleryPicker
                    images={master.publicImages}
                    selectedId={defaultPublicImageId}
                    uploading={uploadingImage}
                    onSelect={(id) => setDefaultPublicImageId(id)}
                    onUpload={uploadPublicImage}
                    onDelete={deletePublicImage}
                  />
                </div>
              )}

              {(defaultPublicViewMode === "customer_card" ||
                defaultPublicViewMode === "image_and_card") && (
                <div className="space-y-3 border-t border-zinc-100 pt-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    {defaultPublicViewMode === "image_and_card" ? "3." : "2."}{" "}
                    Your Company Name &amp; Bag Details to Show
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className={ui.label}>Company Header Name</label>
                      <input
                        type="text"
                        value={publicBrandTitle}
                        onChange={(e) => setPublicBrandTitle(e.target.value)}
                        placeholder="e.g. EASTERNBULK • QUICKLIME"
                        className={ui.input}
                      />
                    </div>
                    <div>
                      <label className={ui.label}>
                        Bottom Tagline / Helpline
                      </label>
                      <input
                        type="text"
                        value={publicFooterNote}
                        onChange={(e) => setPublicFooterNote(e.target.value)}
                        placeholder="e.g. EasternBulk Lime Products Private Limited"
                        className={ui.input}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-[11px] font-medium text-zinc-600">
                      Check only the items customers should see:
                    </div>
                    <PublicFieldsChecklist
                      selected={publicVisibleFields}
                      onChange={setPublicVisibleFields}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700">
                  <input
                    type="checkbox"
                    checked={applyToAllBags}
                    onChange={(e) => setApplyToAllBags(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                  Apply this to all {totalBagsCount} existing bags right now
                </label>
                <button
                  type="button"
                  disabled={savingQr}
                  onClick={() => void saveQrSettings(applyToAllBags)}
                  className={`${ui.btnTeal} w-full sm:w-auto`}
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingQr
                    ? "Saving..."
                    : applyToAllBags
                      ? `Apply to All ${totalBagsCount} Bags`
                      : "Save for Future Bags Only"}
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600">
                <Shield className="h-4 w-4 shrink-0 text-teal-700" />
                Internal data (kiln, shift, batch, operator, yard location,
                expiry, PO, truck, and weighbridge) is never rendered on any
                public `/q/*` mode.
              </div>
            </div>

            <PhoneQrPreview
              mode={defaultPublicViewMode}
              image={master.publicImages.find(
                (im) => im.id === defaultPublicImageId
              )}
              brandTitle={publicBrandTitle}
              footerNote={publicFooterNote}
              visibleFields={publicVisibleFields}
              redirectUrl={defaultPublicRedirectUrl}
              sampleBag={sampleBag}
            />
          </div>
        </SurfaceCard>
      )}

      {tab === "team" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <SurfaceCard title="Packing Operators">
            <div className="mb-3 grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Employee ID"
                value={ptEmpId}
                onChange={(e) => setPtEmpId(e.target.value)}
                className={ui.input}
              />
              <input
                type="text"
                placeholder="Full Name *"
                value={ptName}
                onChange={(e) => setPtName(e.target.value)}
                className={ui.input}
              />
              <input
                type="text"
                placeholder="Role"
                value={ptDesig}
                onChange={(e) => setPtDesig(e.target.value)}
                className={ui.input}
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await postMasterAction(
                  {
                    action: "saveTeamMember",
                    team: "packing",
                    employeeId: ptEmpId,
                    name: ptName,
                    designation: ptDesig,
                  },
                  "Packing operator added."
                );
                if (ok) {
                  setPtEmpId("");
                  setPtName("");
                  setPtDesig("");
                }
              }}
              className={`${ui.btnTeal} mb-4`}
            >
              Add Operator
            </button>

            <div className={ui.tableWrap}>
              <table className="w-full text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>ID</th>
                    <th className={ui.th}>Name</th>
                    <th className={ui.th}>Default</th>
                    <th className={ui.th}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {master.packingTeam.map((p) => (
                    <tr key={p.id} className={ui.tr}>
                      <td className={`${ui.td} font-mono text-xs`}>
                        {p.employeeId}
                      </td>
                      <td className={`${ui.td} font-semibold text-zinc-900`}>
                        {p.name}
                      </td>
                      <td className={ui.td}>
                        {master.defaultPackingPersonId === p.id ? (
                          <StatusBadge tone="emerald">Default</StatusBadge>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void setDefaultPerson(
                                "defaultPackingPersonId",
                                p.id
                              )
                            }
                            className="rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                          >
                            Set Default
                          </button>
                        )}
                      </td>
                      <td className={ui.td}>
                        <button
                          type="button"
                          onClick={() =>
                            void postMasterAction(
                              { action: "deleteTeamMember", id: p.id },
                              "Member removed."
                            )
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfaceCard>

          <SurfaceCard title="Quality Controllers">
            <div className="mb-3 grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Employee ID"
                value={qcEmpId}
                onChange={(e) => setQcEmpId(e.target.value)}
                className={ui.input}
              />
              <input
                type="text"
                placeholder="QC Name *"
                value={qcName}
                onChange={(e) => setQcName(e.target.value)}
                className={ui.input}
              />
              <input
                type="text"
                placeholder="Designation"
                value={qcDesig}
                onChange={(e) => setQcDesig(e.target.value)}
                className={ui.input}
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await postMasterAction(
                  {
                    action: "saveTeamMember",
                    team: "quality",
                    employeeId: qcEmpId,
                    name: qcName,
                    designation: qcDesig,
                  },
                  "Quality controller added."
                );
                if (ok) {
                  setQcEmpId("");
                  setQcName("");
                  setQcDesig("");
                }
              }}
              className={`${ui.btnTeal} mb-4`}
            >
              Add Controller
            </button>

            <div className={ui.tableWrap}>
              <table className="w-full text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>ID</th>
                    <th className={ui.th}>Name</th>
                    <th className={ui.th}>Default</th>
                    <th className={ui.th}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {master.qualityTeam.map((q) => (
                    <tr key={q.id} className={ui.tr}>
                      <td className={`${ui.td} font-mono text-xs`}>
                        {q.employeeId}
                      </td>
                      <td className={`${ui.td} font-semibold text-zinc-900`}>
                        {q.name}
                      </td>
                      <td className={ui.td}>
                        {master.defaultQualityControllerId === q.id ? (
                          <StatusBadge tone="emerald">Default</StatusBadge>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void setDefaultPerson(
                                "defaultQualityControllerId",
                                q.id
                              )
                            }
                            className="rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                          >
                            Set Default
                          </button>
                        )}
                      </td>
                      <td className={ui.td}>
                        <button
                          type="button"
                          onClick={() =>
                            void postMasterAction(
                              { action: "deleteTeamMember", id: q.id },
                              "Controller removed."
                            )
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfaceCard>
        </div>
      )}

      {tab === "transporters" && (
        <SurfaceCard title="Logistics Transporter Directory">
          <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              placeholder="Code"
              value={trCode}
              onChange={(e) => setTrCode(e.target.value)}
              className={ui.input}
            />
            <input
              type="text"
              placeholder="Transporter Name *"
              value={trName}
              onChange={(e) => setTrName(e.target.value)}
              className={ui.input}
            />
            <input
              type="text"
              placeholder="Contact Person"
              value={trContact}
              onChange={(e) => setTrContact(e.target.value)}
              className={ui.input}
            />
            <input
              type="text"
              placeholder="Mobile"
              value={trMobile}
              onChange={(e) => setTrMobile(e.target.value)}
              className={ui.input}
            />
            <input
              type="text"
              placeholder="GST No."
              value={trGst}
              onChange={(e) => setTrGst(e.target.value)}
              className={ui.input}
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              const ok = await postMasterAction(
                {
                  action: "saveTransporter",
                  code: trCode,
                  name: trName,
                  contact: trContact,
                  mobile: trMobile,
                  gst: trGst,
                },
                "Transporter added."
              );
              if (ok) {
                setTrCode("");
                setTrName("");
                setTrContact("");
                setTrMobile("");
                setTrGst("");
              }
            }}
            className={`${ui.btnTeal} mb-4`}
          >
            Add Transporter
          </button>

          <div className={ui.tableWrap}>
            <table className="w-full text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Code</th>
                  <th className={ui.th}>Name</th>
                  <th className={ui.th}>Contact / Mobile</th>
                  <th className={ui.th}>GST</th>
                  <th className={ui.th}>Status</th>
                  <th className={ui.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {master.transporters.map((t) => (
                  <tr key={t.id} className={ui.tr}>
                    <td className={`${ui.td} font-mono text-xs`}>{t.code}</td>
                    <td className={`${ui.td} font-semibold text-zinc-900`}>
                      {t.name}
                    </td>
                    <td className={ui.td}>
                      {t.contact} {t.mobile ? `• ${t.mobile}` : ""}
                    </td>
                    <td className={`${ui.td} font-mono text-xs`}>{t.gst}</td>
                    <td className={ui.td}>
                      <StatusBadge tone={t.active ? "emerald" : "zinc"}>
                        {t.active ? "Active" : "Inactive"}
                      </StatusBadge>
                    </td>
                    <td className={ui.td}>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void postMasterAction(
                              { action: "toggleTransporter", id: t.id },
                              "Updated transporter."
                            )
                          }
                          className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700"
                        >
                          {t.active ? "Disable" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void postMasterAction(
                              { action: "deleteTransporter", id: t.id },
                              "Transporter deleted."
                            )
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
}
