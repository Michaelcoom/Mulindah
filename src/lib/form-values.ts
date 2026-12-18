export function formText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

export function readRupiah(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return null;
  const amount = Number(value.replaceAll(",", ""));
  return Number.isSafeInteger(amount) ? amount : null;
}

export function optionalUnitPrice(form: FormData): { price: number | null } | { error: string } {
  const value = form.get("unitPrice");
  if (value === null || value === "") return { price: null };
  const price = readRupiah(value);
  return price === null ? { error: "Isi harga satuan dalam rupiah bulat atau kosongkan." } : { price };
}

export function validCustomerName(value: string): boolean {
  return value.length > 0 && value.length <= 120;
}

export function validPhoneNumber(value: string): boolean {
  return value === "" || (value.length <= 32 && /^\+?[\d ()-]+$/.test(value) && value.replace(/\D/g, "").length >= 5);
}
