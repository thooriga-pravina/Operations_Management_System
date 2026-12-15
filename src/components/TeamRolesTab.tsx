"use client";

import { useState } from "react";
import {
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
  const [role, setRole] = useState<UserRole>("packing");
  const [saving, setSaving] = useState(false);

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

  return (
    <div className="space-y-6">
      <SurfaceCard
        title="Department Roles Overview"
        subtitle="Each team login sees only its assigned floor stations and APIs enforce strict department boundaries"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(["admin", "packing", "qc", "dispatch", "management"] as const).map(
            (key) => {
              const meta = ROLE_META[key];
              return (
                <div
                  key={key}
                  className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3"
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
                      {meta.readOnly ? "Read-Only" : meta.homePath}
                    </StatusBadge>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-600">
                    {meta.description}
                  </p>
                </div>
              );
            }
          )}
        </div>
      </SurfaceCard>

      <SurfaceCard
        title="Create Department Login"
        subtitle="Create dedicated credentials for Packing, Lab QC, Dispatch, or Management supervisors"
      >
        <form
          onSubmit={handleCreateUser}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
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
            <label className={ui.label}>Password (min 8 chars) *</label>
            <input
              type="password"
              required
              minLength={8}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={ui.input}
            />
          </div>
          <div>
            <label className={ui.label}>Department Role *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className={ui.select}
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className={`${ui.btnTeal} w-full`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              {saving ? "Creating..." : "Create Account"}
            </button>
          </div>
        </form>
      </SurfaceCard>

      <SurfaceCard
        title={`Team Logins (${users.length})`}
        subtitle="Reassign department roles, reset passwords, or disable access immediately (sessions revoke automatically)"
      >
        <div className="space-y-2.5 md:hidden">
          {users.map((u) => {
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
                      void handleUpdateUser(
                        u.id,
                        { role: e.target.value as UserRole },
                        `Updated ${u.name} to ${getRoleLabel(e.target.value)}.`
                      )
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
                <th className={ui.th}>Department Role</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Activity</th>
                <th className={ui.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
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
                          void handleUpdateUser(
                            u.id,
                            { role: e.target.value as UserRole },
                            `Updated ${u.name} to ${getRoleLabel(e.target.value)}.`
                          )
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
