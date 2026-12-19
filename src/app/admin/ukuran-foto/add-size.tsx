"use client";

import { useState } from "react";
import { AdminForm } from "@/components/admin-form";
import { RupiahInput } from "@/components/rupiah-input";
import { SIZE_SERVICES, type SizeService } from "@/lib/photo";
import { updateSize } from "./actions";

export function AddSize() {
  const [service, setService] = useState<SizeService>("Ukuran R");
  return (
    <AdminForm action={async (form) => {
      const result = await updateSize(service, null, form);
      if ("message" in result) setService("Ukuran R");
      return result;
    }} submit="Tambah ukuran" resetOnSuccess>
      <div className="grid items-end gap-3 sm:grid-cols-3">
        <label className="grid gap-1.5 text-sm font-semibold">Jenis cetak
          <select className="field-control" value={service} onChange={(event) => setService(event.target.value as SizeService)}>
            {SIZE_SERVICES.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Nama ukuran
          <input className="field-control" name="name" required maxLength={40} autoComplete="off"
            placeholder={service === "Pas Foto" ? "Contoh 4x5" : "Contoh 5R"} />
        </label>
        {service === "Pas Foto" ? <p className="self-center text-sm text-muted">Mengikuti tarif Express dan Reguler.</p> :
          <label className="grid gap-1.5 text-sm font-semibold">Harga per lembar (Rp)
            <RupiahInput name="unitPrice" required />
          </label>}
      </div>
    </AdminForm>
  );
}
