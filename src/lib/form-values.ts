export function formText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

export function validCustomerName(value: string): boolean {
  return value.length > 0 && value.length <= 120;
}

export function validPhoneNumber(value: string): boolean {
  return value === "" || (value.length <= 32 && /^\+?[\d ()-]+$/.test(value) && value.replace(/\D/g, "").length >= 5);
}
