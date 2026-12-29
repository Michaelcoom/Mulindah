"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { correctInvoicePrices, reviseJob } from "@/lib/order-corrections";
import { validCustomerName, validPhoneNumber } from "@/lib/form-values";
import { createInvoice, createOrder, OrderInputError, readNonnegativeInteger, readOrder, updatePayment, type WorkItem } from "@/lib/orders";

export type OrderFormState = { error: string | null };
type SavedOrder = OrderFormState & { orderId?: number; jobIds?: string[] };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseItems(value: string): WorkItem[] {
  let items: unknown;
  try {
    items = JSON.parse(value);
  } catch {
    throw new OrderInputError("Data item tidak valid. Periksa surat kerja.");
  }
  if (!Array.isArray(items) || items.length === 0) throw new OrderInputError("Tambahkan minimal satu item.");

  return items.map((value, index) => {
    if (!value || typeof value !== "object") throw new OrderInputError(`Data item ${index + 1} tidak valid.`);
    const item = value as Record<string, unknown>;
    const productTypeId = readNonnegativeInteger(text(item.productTypeId));
    const rawOption = text(item.optionId);
    const optionId = rawOption ? readNonnegativeInteger(rawOption) : null;
    const width = Number(text(item.width));
    const height = Number(text(item.height));
    const unit = text(item.unit);
    const quantity = readNonnegativeInteger(text(item.quantity));
    const notes = text(item.notes);

    if (!productTypeId || (rawOption && !optionId)) throw new OrderInputError(`Pilih jenis yang valid untuk item ${index + 1}.`);
    if (!quantity) throw new OrderInputError(`Jumlah item ${index + 1} harus berupa bilangan bulat positif.`);
    if (notes.length > 1000) throw new OrderInputError(`Catatan item ${index + 1} maksimal 1000 karakter.`);
    return { productTypeId, optionId, width, height, unit, quantity, notes, specifications: item.specifications };
  });
}

function refreshOrders(orderId: number) {
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath("/pesanan");
  revalidatePath(`/pesanan/${orderId}`);
}

export async function saveOrder(_state: OrderFormState, form: FormData): Promise<SavedOrder> {
  const user = await requireRole("designer", "photographer");
  const name = text(form.get("customerName"));
  const phone = text(form.get("phoneNumber"));
  const key = text(form.get("requestKey"));
  if (!validCustomerName(name)) return { error: "Isi nama pelanggan, maksimal 120 karakter." };
  if (!validPhoneNumber(phone)) {
    return { error: "Masukkan nomor HP yang valid atau kosongkan kolom ini." };
  }
  if (!/^[a-f0-9-]{36}$/.test(key)) return { error: "Muat ulang halaman sebelum membuat pesanan." };

  let id: number;
  try {
    id = await createOrder(user, name, phone, key, parseItems(text(form.get("items"))));
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }

  refreshOrders(id);
  if (form.get("withUploads") === "yes") {
    const jobs = (await readOrder(id))?.jobs ?? [];
    return { error: null, orderId: id, jobIds: jobs.map((job) => job.id) };
  }
  redirect(`/pesanan/${id}`);
}

export async function saveJobRevision(orderId: number, jobId: string, _state: OrderFormState, form: FormData): Promise<OrderFormState> {
  const user = await requireRole("designer", "photographer");
  let oldInvoice: string | null;
  try {
    oldInvoice = await reviseJob(user, orderId, jobId, form);
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }
  refreshOrders(orderId);
  revalidatePath("/rekap");
  revalidatePath(`/sk/${jobId}/cetak`);
  if (oldInvoice) revalidatePath(`/nota/${oldInvoice}/cetak`);
  redirect(`/pesanan/${orderId}`);
}

type InvoiceState = OrderFormState & { print?: { kind: "nota" | "invoice"; id: string; revision: number } };

function printKind(form: FormData) {
  const intent = form.get("intent");
  return intent === "print" ? "nota" : intent === "print-invoice" ? "invoice" : null;
}

export async function saveInvoice(orderId: number, _state: OrderFormState, form: FormData): Promise<InvoiceState> {
  const user = await requireRole("kasir", "admin");
  if (!Number.isSafeInteger(orderId) || orderId < 1) notFound();
  let saved;
  try {
    saved = await createInvoice(user, orderId, form);
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }
  refreshOrders(orderId);
  revalidatePath("/rekap");
  const kind = printKind(form);
  if (kind) return { error: null, print: { kind, ...saved } };
  redirect(`/pesanan/${orderId}`);
}

export async function saveInvoicePrices(orderId: number, _state: OrderFormState, form: FormData): Promise<InvoiceState> {
  const user = await requireRole("kasir", "admin");
  if (!Number.isSafeInteger(orderId) || orderId < 1) notFound();
  let saved;
  try {
    saved = await correctInvoicePrices(user.id, orderId, form);
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }
  refreshOrders(orderId);
  revalidatePath("/rekap");
  revalidatePath("/admin/riwayat");
  revalidatePath(`/admin/pesanan/${orderId}`);
  revalidatePath("/nota/[id]/cetak", "page");
  const kind = printKind(form);
  return { error: null, print: kind ? { kind, ...saved } : undefined };
}

export async function savePayment(orderId: number, _state: OrderFormState, form: FormData): Promise<InvoiceState> {
  const user = await requireRole("kasir", "admin");
  if (!Number.isSafeInteger(orderId) || orderId < 1) notFound();
  let saved;
  try {
    saved = await updatePayment(user, orderId, form);
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }
  refreshOrders(orderId);
  revalidatePath("/rekap");
  const kind = printKind(form);
  if (kind) return { error: null, print: { kind, ...saved } };
  if (user.role === "kasir") redirect("/dashboard/kasir");
  return { error: null };
}
