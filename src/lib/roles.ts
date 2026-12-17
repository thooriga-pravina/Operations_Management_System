export const USER_ROLES = [
  "admin",
  "packing",
  "qc",
  "dispatch",
  "management",
  "staff",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ALL_ROLES: readonly UserRole[] = USER_ROLES;
export const OVERVIEW_READ_ROLES: readonly UserRole[] = [
  "admin",
  "packing",
  "dispatch",
  "management",
  "staff",
];
export const ADMIN_ONLY_ROLES: readonly UserRole[] = ["admin"];
export const PACKING_WRITE_ROLES: readonly UserRole[] = [
  "admin",
  "packing",
  "staff",
];
export const QC_WRITE_ROLES: readonly UserRole[] = ["admin", "qc", "staff"];
export const DISPATCH_WRITE_ROLES: readonly UserRole[] = [
  "admin",
  "dispatch",
  "staff",
];
export const DISPATCH_READ_ROLES: readonly UserRole[] = [
  "admin",
  "dispatch",
  "management",
  "staff",
];
export const TRANSFER_WRITE_ROLES: readonly UserRole[] = [
  "admin",
  "packing",
  "dispatch",
  "staff",
];
export const RETURNS_WRITE_ROLES: readonly UserRole[] = [
  "admin",
  "dispatch",
  "staff",
];
export const RETURNS_READ_ROLES: readonly UserRole[] = [
  "admin",
  "dispatch",
  "management",
  "staff",
];

export interface RoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  homePath: string;
  readOnly: boolean;
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  admin: {
    label: "Plant Admin",
    shortLabel: "Admin",
    description:
      "Full plant access including Master Setup, Public QR defaults, Team Roles, and Reset controls.",
    homePath: "/dashboard",
    readOnly: false,
  },
  packing: {
    label: "Packing Dept",
    shortLabel: "Packing",
    description:
      "QR & Barcode Studio, Bulk Packing, Opening Stock, Live Stock & Yard Transfers, Scanner, and Scan Logs.",
    homePath: "/packing",
    readOnly: false,
  },
  qc: {
    label: "Lab QC Dept",
    shortLabel: "Lab QC",
    description:
      "Scan & edit bag product values, Lab QC approval/rejection, and Gate Dispatch QC release.",
    homePath: "/quality",
    readOnly: false,
  },
  dispatch: {
    label: "Dispatch & Orders",
    shortLabel: "Dispatch",
    description:
      "Customer POs, Dispatch Plan, Load Truck, Invoices, Customer Returns, Live Stock & Yard Transfers.",
    homePath: "/dispatch",
    readOnly: false,
  },
  management: {
    label: "Management (View-Only)",
    shortLabel: "Management",
    description:
      "Read-only executive access to Overview, Live Stock, Lots, Customer POs, Invoices, Scanner, and Scan Logs.",
    homePath: "/dashboard",
    readOnly: true,
  },
  staff: {
    label: "General Operator",
    shortLabel: "General Staff",
    description:
      "General floor operator access across stations (legacy role; cannot manage Users or reset plant data).",
    homePath: "/dashboard",
    readOnly: false,
  },
};

export function isValidUserRole(value: unknown): value is UserRole {
  return (
    typeof value === "string" &&
    (USER_ROLES as readonly string[]).includes(value)
  );
}

export function normalizeUserRole(value: unknown): UserRole {
  return isValidUserRole(value) ? value : "staff";
}

export function getRoleHomePath(role: UserRole): string {
  return ROLE_META[role]?.homePath ?? "/dashboard";
}

export function getRoleLabel(role: string): string {
  return isValidUserRole(role) ? ROLE_META[role].label : role;
}

export const ROUTE_ACCESS_RULES: Array<{
  prefix: string;
  title: string;
  roles: readonly UserRole[];
}> = [
  { prefix: "/dashboard", title: "Overview Dashboard", roles: OVERVIEW_READ_ROLES },
  { prefix: "/barcodes", title: "QR & Barcode Studio", roles: PACKING_WRITE_ROLES },
  { prefix: "/packing", title: "Bulk Packing", roles: PACKING_WRITE_ROLES },
  { prefix: "/opening-stock", title: "Opening Stock Migration", roles: PACKING_WRITE_ROLES },
  { prefix: "/quality", title: "Lab QC Approval", roles: QC_WRITE_ROLES },
  { prefix: "/orders", title: "Customer POs", roles: DISPATCH_READ_ROLES },
  { prefix: "/dispatch-plan", title: "Dispatch Plan", roles: DISPATCH_READ_ROLES },
  { prefix: "/dispatch-qc", title: "Gate Dispatch QC", roles: QC_WRITE_ROLES },
  { prefix: "/dispatch", title: "Truck Dispatch", roles: DISPATCH_WRITE_ROLES },
  { prefix: "/invoices", title: "Invoice Traceability", roles: DISPATCH_READ_ROLES },
  { prefix: "/returns", title: "Customer Returns", roles: RETURNS_READ_ROLES },
  { prefix: "/stock", title: "Live Stock & Shelf Life", roles: OVERVIEW_READ_ROLES },
  { prefix: "/transfer", title: "Stock Transfers", roles: TRANSFER_WRITE_ROLES },
  { prefix: "/lots", title: "Lot Summary", roles: OVERVIEW_READ_ROLES },
  { prefix: "/scanner", title: "Dual Scanner", roles: ALL_ROLES },
  { prefix: "/logs", title: "Scan Activity Logs", roles: OVERVIEW_READ_ROLES },
  { prefix: "/settings", title: "Masters & Team Setup", roles: ADMIN_ONLY_ROLES },
];

export function findRouteAccessRule(pathname: string) {
  return (
    ROUTE_ACCESS_RULES.find(
      (rule) =>
        pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)
    ) ?? null
  );
}

export function canAccessRoute(role: string, pathname: string): boolean {
  const normalized = normalizeUserRole(role);
  const rule = findRouteAccessRule(pathname);
  if (!rule) return true;
  return rule.roles.includes(normalized);
}
