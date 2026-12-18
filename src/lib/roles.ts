export const DASHBOARD_ROLES = ["admin", "designer", "photographer", "kasir", "cetak"] as const;
export type DashboardRole = (typeof DASHBOARD_ROLES)[number];
export const ROLES = [...DASHBOARD_ROLES, "pickup"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  designer: "Designer",
  photographer: "Fotografer",
  kasir: "Kasir",
  cetak: "Cetak",
  pickup: "Pick-Up",
};

export const SCAN_LABEL = {
  pickup: "Scan SK Siap Ambil",
  kasir: "Scan Pengambilan",
};

export function roleHome(role: Role) {
  return role === "pickup" ? "/scan" : `/dashboard/${role}`;
}

export function storedRole(role: Role) {
  if (role === "photographer") return { base: "designer", override: role };
  if (role === "pickup") return { base: "cetak", override: role };
  return { base: role, override: null };
}

export function canCreateOrders(role: Role) {
  return role === "designer" || role === "photographer";
}

export function isRole(value: string): value is Role {
  return ROLES.some((role) => role === value);
}
