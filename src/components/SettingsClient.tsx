"use client";

import { useState } from "react";
import { ImagePlus, Save, Shield, Trash2 } from "lucide-react";
import type { MasterSnapshot } from "@/lib/quicklime-server";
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
}: {
  initialMaster: MasterSnapshot;
  initialUsers?: TeamUserAccount[];
  currentUserId?: string;
  userRole: string;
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
  const [shelfLife, setShelfLife] = useState(initialMaster.shelfLife);
  const [w1, setW1] = useState(initialMaster.w1);
  const [w2, setW2] = useState(initialMaster.w2);
  const [dead, setDead] = useState(initialMaster.dead);

  const [defaultPublicViewMode, setDefaultPublicViewMode] = useState(
    initialMaster.defaultPublicViewMode
  );
  const [defaultPublicImageId, setDefaultPublicImageId] = useState(
    initialMaster.defaultPublicImageId ?? ""
  );
  const [defaultPublicRedirectUrl, setDefaultPublicRedirectUrl] = useState(
    initialMaster.defaultPublicRedirectUrl
  );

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

  async function saveGeneralSettings() {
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
        shelfLife: Number(shelfLife),
        w1: Number(w1),
        w2: Number(w2),
        dead: Number(dead),
        defaultPublicViewMode,
        defaultPublicImageId: defaultPublicImageId || null,
        defaultPublicRedirectUrl,
      }),
    });
    const data = (await res.json()) as {
      master?: MasterSnapshot;
      error?: string;
    };
    if (!res.ok || !data.master) {
      setError(data.error || "Failed to save settings.");
      return;
    }
    setMaster(data.master);
    setNotice("Master configuration and QR defaults saved.");
  }

  async function uploadPublicImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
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
    if (!res.ok || !data.image) {
      setError(data.error || "Image upload failed.");
      return;
    }
    setMaster((prev) => ({
      ...prev,
      publicImages: [data.image!, ...prev.publicImages],
    }));
    setDefaultPublicImageId(data.image.id);
    setNotice(`Uploaded "${data.image.label}" to Public Showcase Library.`);
    e.target.value = "";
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
        description="Configure plant kilns, sizes, aging rules, public customer QR defaults, operators, and transporters."
        actions={
          <div className="no-scrollbar flex w-full overflow-x-auto rounded-xl border border-zinc-200 bg-white p-1 sm:inline-flex sm:w-auto">
            {(
              [
                ["plant", "Plant & Aging"],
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
            title="Plant Parameters & 45-Day Shelf Rules"
            subtitle="Comma-separated values apply live across Packing, QC, POs, and Stock"
            action={
              <button
                type="button"
                onClick={saveGeneralSettings}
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

              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3 sm:col-span-2">
                <div>
                  <label className={ui.label}>Shelf Life (Days)</label>
                  <input
                    type="number"
                    value={shelfLife}
                    onChange={(e) => setShelfLife(Number(e.target.value))}
                    className={ui.input}
                  />
                </div>
                <div>
                  <label className={ui.label}>1st Warning (&le; days)</label>
                  <input
                    type="number"
                    value={w1}
                    onChange={(e) => setW1(Number(e.target.value))}
                    className={ui.input}
                  />
                </div>
                <div>
                  <label className={ui.label}>2nd Warning (&le; days)</label>
                  <input
                    type="number"
                    value={w2}
                    onChange={(e) => setW2(Number(e.target.value))}
                    className={ui.input}
                  />
                </div>
                <div>
                  <label className={ui.label}>Dead Alert (&le; days)</label>
                  <input
                    type="number"
                    value={dead}
                    onChange={(e) => setDead(Number(e.target.value))}
                    className={ui.input}
                  />
                </div>
              </div>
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
          title="Public Customer QR Behavior & Image Pool"
          subtitle="Define the global default view when outsiders scan a bag QR via phone camera"
          action={
            <div className="flex flex-wrap gap-2">
              <label className={`${ui.btnSecondary} cursor-pointer`}>
                <ImagePlus className="h-3.5 w-3.5 text-teal-700" />
                <span>Upload Image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={uploadPublicImage}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={saveGeneralSettings}
                className={ui.btnTeal}
              >
                <Save className="h-3.5 w-3.5" />
                Save QR Defaults
              </button>
            </div>
          }
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={ui.label}>Default Public QR Mode</label>
              <select
                value={defaultPublicViewMode}
                onChange={(e) => setDefaultPublicViewMode(e.target.value)}
                className={ui.select}
              >
                <option value="customer_card">
                  Customer Product Card (Safe Details)
                </option>
                <option value="image_only">Public Image Only (Stealth)</option>
                <option value="image_and_card">
                  Showcase Image + Customer Card
                </option>
                <option value="redirect">External Website Redirect</option>
              </select>
            </div>
            <div>
              <label className={ui.label}>Default Showcase Image</label>
              <select
                value={defaultPublicImageId}
                onChange={(e) => setDefaultPublicImageId(e.target.value)}
                className={ui.select}
              >
                {master.publicImages.map((img) => (
                  <option key={img.id} value={img.id}>
                    {img.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>External Redirect URL</label>
              <input
                type="url"
                value={defaultPublicRedirectUrl}
                onChange={(e) => setDefaultPublicRedirectUrl(e.target.value)}
                placeholder="https://easternbulk.com"
                className={ui.input}
              />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600">
            <Shield className="h-4 w-4 text-teal-700" />
            Internal data (kiln, shift, batch, operator, yard location, FIFO,
            PO, truck, and weighbridge) is never rendered on any public `/q/*`
            mode.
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
