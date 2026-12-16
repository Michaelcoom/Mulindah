export const ROLES = ["admin", "designer", "photographer", "kasir", "cetak"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  designer: "Designer",
  photographer: "Fotografer",
  kasir: "Kasir",
  cetak: "Cetak",
};

export function canCreateOrders(role: Role) {
  return role === "designer" || role === "photographer";
}

export function isRole(value: string): value is Role {
  return ROLES.some((role) => role === value);
}
