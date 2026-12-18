"use client";

import { useState } from "react";
import {
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import {
  ROLE_META,
  USER_ROLES,
  getRoleLabel,
  type UserRole,
} from "@/lib/roles";
import { StatusBadge, SurfaceCard, ui } from "@/components/ui";

export interface TeamUserAccount {
  id: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
  createdAt: string;
  bagsCount: number;
  scansCount: number;
}

const ROLE_PERMISSION_SUMMARY: Record<UserRole, string[]> = {
  admin: ["All modules", "Full ERP", "System settings"],
  packing: ["QR Studio", "Packing", "Stock & transfers"],
  qc: ["Lab QC", "Bag edits", "Gate dispatch QC"],
  dispatch: ["Customer POs", "Dispatch", "Invoices & returns"],
  management: ["Overview", "Stock", "POs & invoices"],
  staff: ["Operations", "Scanner", "Scan logs"],
};

export function TeamRolesTab({
  initialUsers,
  currentUserId,
  onNotice,
  onError,
}: {
  initialUsers: TeamUserAccount[];
  currentUserId: string;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}) {
  const [users, setUsers] = useState<TeamUserAccount[]>(initialUsers);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>("packing");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | UserRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "disabled">("all");

  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPwd, setResetPwd] = useState("");

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    onNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = (await res.json()) as {
        user?: TeamUserAccount;
        error?: string;
      };
      if (!res.ok || !data.user) {
        onError(data.error || "Failed to create team account.");
        return;
      }
      setUsers((prev) => [...prev, data.user!]);
      setName("");
      setEmail("");
      setPassword("");
      setShowPassword(false);
      onNotice(
        `Created ${getRoleLabel(data.user.role)} login for ${data.user.email}.`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateUser(
    id: string,
    payload: { role?: UserRole; active?: boolean; password?: string },
    successMsg: string
  ) {
    onError(null);
    onNotice(null);
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    const data = (await res.json()) as {
      user?: TeamUserAccount;
      error?: string;
    };
    if (!res.ok || !data.user) {
      onError(data.error || "Failed to update account.");
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === id ? data.user! : u)));
    setResetId(null);
    setResetPwd("");
    onNotice(successMsg);
  }

  async function handleDeleteUser(u: TeamUserAccount) {
    if (!window.confirm(`Delete unused account "${u.email}"?`)) return;
    onError(null);
    onNotice(null);
    const res = await fetch(`/api/users?id=${encodeURIComponent(u.id)}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { deletedId?: string; error?: string };
    if (!res.ok) {
      onError(data.error || "Unable to delete user.");
      return;
    }
    setUsers((prev) => prev.filter((item) => item.id !== u.id));
    onNotice(`Deleted account ${u.email}.`);
  }

  async function handleRoleChange(u: TeamUserAccount, nextRole: UserRole) {
    if (
      nextRole === "admin" &&
      u.role !== "admin" &&
      !window.confirm(
        `Assign Plant Admin to ${u.email}? This grants Full ERP and system configuration access.`
      )
    ) {
      return;
    }
    await handleUpdateUser(
      u.id,
      { role: nextRole },
      `Updated ${u.name} to ${getRoleLabel(nextRole)}.`
    );
  }

  const normalizedSearch = search.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      !normalizedSearch ||
      u.name.toLowerCase().includes(normalizedSearch) ||
      u.email.toLowerCase().includes(normalizedSearch);
    const matchesRole = roleFilter === "all" || u.role === roleFilter;
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" ? u.active : !u.active);
    return matchesSearch && matchesRole && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <SurfaceCard
        title="New Role Account"
        subtitle="Enter login details, then choose the exact role template this account should receive"
        action={
          <StatusBadge tone="teal">Full ERP is Admin only</StatusBadge>
        }
      >
        <form onSubmit={handleCreateUser}>
          <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="space-y-4 lg:border-r lg:border-zinc-200 lg:pr-5">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Account Details
              </div>
              <div>
                <label className={ui.label}>Employee Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Suresh QC"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={ui.input}
                />
              </div>
              <div>
                <label className={ui.label}>Work Email *</label>
                <input
                  type="email"
                  required
                  placeholder="qc@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={ui.input}
                />
              </div>
              <div>
                <label className={ui.label}>Temporary Password *</label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${ui.input} pr-20`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 text-[10px] font-bold text-teal-700"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <p className="mt-1 text-[10px] text-zinc-500">
                  Minimum 8 characters. The user should change it after first login.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    Account Summary
                  </span>
                  <span className="text-[10px] font-bold text-teal-700">Ready</span>
                </div>
                <div className="mt-2 grid gap-2 text-[11px] sm:grid-cols-3">
                  <div>
                    <span className="text-zinc-500">Employee</span>
                    <div className="font-semibold text-zinc-900">{name || "Not entered"}</div>
                  </div>
                  <div>
                    <span className="text-zinc-500">Email</span>
                    <div className="truncate font-semibold text-zinc-900">
                      {email || "Not entered"}
                    </div>
                  </div>
                  <div>
                    <span className="text-zinc-500">Role</span>
                    <div className="font-semibold text-zinc-900">
                      {ROLE_META[role].label}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Choose a Role Template
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {USER_ROLES.map((key) => {
                  const meta = ROLE_META[key];
                  const selected = role === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRole(key)}
                      className={`rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-teal-600 bg-teal-50 ring-1 ring-teal-600"
                          : "border-zinc-200 bg-white hover:border-zinc-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-950">
                          {meta.label}
                        </span>
                        <StatusBadge
                          tone={
                            key === "admin"
                              ? "teal"
                              : meta.readOnly
                                ? "amber"
                                : "emerald"
                          }
                        >
                          {key === "admin"
                            ? "Full ERP"
                            : meta.readOnly
                              ? "Read-only"
                              : "Department"}
                        </StatusBadge>
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-zinc-600">
                        {meta.description}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {ROLE_PERMISSION_SUMMARY[key].map((permission) => (
                          <span
                            key={permission}
                            className="rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] text-zinc-600"
                          >
                            {permission}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-zinc-950">
                      {ROLE_META[role].label} Permissions
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Selected role template
                    </div>
                  </div>
                  <StatusBadge
                    tone={role === "admin" ? "teal" : ROLE_META[role].readOnly ? "amber" : "emerald"}
                  >
                    {role === "admin"
                      ? "Full ERP"
                      : ROLE_META[role].readOnly
                        ? "Read-only"
                        : "Department"}
                  </StatusBadge>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {ROLE_PERMISSION_SUMMARY[role].map((permission) => (
                    <div
                      key={permission}
                      className="flex items-center gap-2 text-[11px] font-medium text-zinc-700"
                    >
                      <span className="grid h-4 w-4 place-items-center rounded-full bg-teal-100 text-[10px] text-teal-800">
                        ✓
                      </span>
                      {permission}
                    </div>
                  ))}
                </div>
                <div
                  className={`mt-3 rounded-lg border p-3 text-[11px] leading-relaxed ${
                    role === "admin"
                      ? "border-amber-200 bg-amber-50 text-amber-900"
                      : "border-teal-200 bg-teal-50 text-teal-900"
                  }`}
                >
                  {role === "admin" ? (
                    <>
                      <strong>Full ERP access</strong>
                      <br />
                      This account can switch between Simple Mode and Full ERP, and configure system settings.
                    </>
                  ) : (
                    <>
                      <strong>Simple Mode only</strong>
                      <br />
                      Full ERP is unavailable. This account uses the assigned department stations only.
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2 border-t border-zinc-200 pt-4">
            <button
              type="button"
              onClick={() => {
                setName("");
                setEmail("");
                setPassword("");
                setShowPassword(false);
              }}
              className={ui.btnSecondary}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={ui.btnTeal}
            >
              <UserPlus className="h-3.5 w-3.5" />
              {saving ? "Creating..." : "Create Role Account"}
            </button>
          </div>
        </form>
      </SurfaceCard>

      <SurfaceCard
        title={`Account Management (${filteredUsers.length} of ${users.length})`}
        subtitle="Search accounts, filter by role or status, and manage access"
      >
        <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or work email"
            className={ui.input}
          />
          <select
            value={roleFilter}
            onChange={(e) =>
              setRoleFilter(e.target.value as "all" | UserRole)
            }
            className={ui.select}
          >
            <option value="all">All roles</option>
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_META[r].label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "all" | "active" | "disabled"
              )
            }
            className={ui.select}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>

        {filteredUsers.length === 0 && (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-8 text-center text-xs text-zinc-500">
            No accounts match the current search and filters.
          </div>
        )}

        <div className="space-y-2.5 md:hidden">
          {filteredUsers.map((u) => {
            const isSelf = u.id === currentUserId;
            return (
              <div
                key={u.id}
                className="space-y-2.5 rounded-2xl border border-zinc-200/85 bg-white p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-zinc-950">
                      <span className="truncate">{u.name}</span>
                      {isSelf && <StatusBadge tone="teal">You</StatusBadge>}
                    </div>
                    <div className="truncate font-mono text-[11px] text-zinc-500">
                      {u.email}
                    </div>
                  </div>
                  <StatusBadge tone={u.active ? "emerald" : "rose"}>
                    {u.active ? "Active" : "Disabled"}
                  </StatusBadge>
                </div>

                <div className="grid gap-2">
                  <select
                    disabled={isSelf}
                    value={u.role}
                    onChange={(e) =>
                      void handleRoleChange(u, e.target.value as UserRole)
                    }
                    className={ui.select}
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>

                {resetId === u.id ? (
                  <div className="flex gap-1.5">
                    <input
                      type="password"
                      minLength={8}
                      placeholder="New password (8+ chars)"
                      value={resetPwd}
                      onChange={(e) => setResetPwd(e.target.value)}
                      className={ui.input}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateUser(
                          u.id,
                          { password: resetPwd },
                          `Password reset for ${u.email}.`
                        )
                      }
                      className={ui.btnTeal}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetId(null);
                        setResetPwd("");
                      }}
                      className={ui.btnSecondary}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 border-t border-zinc-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setResetId(u.id);
                        setResetPwd("");
                      }}
                      className={ui.btnSecondary}
                    >
                      <KeyRound className="h-3 w-3" />
                      Reset Password
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateUser(
                            u.id,
                            { active: !u.active },
                            `${u.active ? "Disabled" : "Enabled"} ${u.email}.`
                          )
                        }
                        className={ui.btnSecondary}
                      >
                        {u.active ? "Disable" : "Enable"}
                      </button>
                    )}
                    {!isSelf && u.bagsCount === 0 && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteUser(u)}
                        className={ui.btnDanger}
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full text-left text-xs">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>User</th>
                <th className={ui.th}>Role Template</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Activity</th>
                <th className={ui.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className={ui.tr}>
                    <td className={ui.td}>
                      <div className="flex items-center gap-1.5 font-semibold text-zinc-950">
                        <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                        <span>{u.name}</span>
                        {isSelf && <StatusBadge tone="teal">You</StatusBadge>}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500">
                        {u.email}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <select
                        disabled={isSelf}
                        aria-label={`Department role for ${u.email}`}
                        value={u.role}
                        onChange={(e) =>
                          void handleRoleChange(u, e.target.value as UserRole)
                        }
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 outline-none focus:border-teal-600 disabled:bg-zinc-100 disabled:text-zinc-500"
                      >
                        {USER_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_META[r].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={ui.td}>
                      <StatusBadge tone={u.active ? "emerald" : "rose"}>
                        {u.active ? "Active" : "Disabled"}
                      </StatusBadge>
                    </td>
                    <td className={`${ui.td} font-mono text-[11px] text-zinc-500`}>
                      {u.bagsCount} bag(s) &bull; {u.scansCount} scan(s)
                    </td>
                    <td className={ui.td}>
                      {resetId === u.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="password"
                            minLength={8}
                            placeholder="New password (8+)"
                            value={resetPwd}
                            onChange={(e) => setResetPwd(e.target.value)}
                            className="w-36 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs outline-none focus:border-teal-600"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateUser(
                                u.id,
                                { password: resetPwd },
                                `Password updated for ${u.email}.`
                              )
                            }
                            className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetId(null);
                              setResetPwd("");
                            }}
                            className="rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetId(u.id);
                              setResetPwd("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                          >
                            <KeyRound className="h-3 w-3" />
                            Reset Pwd
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateUser(
                                  u.id,
                                  { active: !u.active },
                                  `${u.active ? "Disabled" : "Enabled"} ${u.email}.`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                            >
                              {u.active ? (
                                <>
                                  <UserX className="h-3 w-3 text-rose-600" />
                                  Disable
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3 text-emerald-700" />
                                  Enable
                                </>
                              )}
                            </button>
                          )}
                          {!isSelf && u.bagsCount === 0 && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </div>
  );
}
