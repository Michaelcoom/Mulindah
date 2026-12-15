export const ROLES = ["admin", "designer", "kasir", "cetak"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  designer: "Designer",
  kasir: "Kasir",
  cetak: "Cetak",
};

export function isRole(value: string): value is Role {
  return ROLES.some((role) => role === value);
}
