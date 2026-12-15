"use client";

import { useId, useState } from "react";
import type { ProductType } from "@/lib/orders";

export function ProductFields({ jobId, productId, optionId, products }: {
  jobId: string; productId: number; optionId: number | null; products: ProductType[];
}) {
  const [selectedType, setSelectedType] = useState(productId);
  const [selectedOption, setSelectedOption] = useState(optionId);
  const id = useId();
  const options = products.find((item) => item.id === selectedType)?.options ?? [];
  const visibleOptions = options.filter((item) => item.active || item.id === optionId);

  return (
    <>
      <div className="grid gap-1.5 text-sm font-semibold">
        <label htmlFor={`${id}-type`}>Jenis</label>
        <select id={`${id}-type`} name={`${jobId}:product`} className="field-control" value={selectedType}
          onChange={(event) => { setSelectedType(Number(event.target.value)); setSelectedOption(null); }}>
          {products.filter((item) => item.active || item.id === productId).map((item) => (
            <option key={item.id} value={item.id}>{item.name}{item.active ? "" : " (nonaktif)"}</option>
          ))}
        </select>
      </div>
      {visibleOptions.length > 0 && (
        <div className="grid gap-1.5 text-sm font-semibold">
          <label htmlFor={`${id}-option`}>Subjenis</label>
          <select id={`${id}-option`} name={`${jobId}:option`} className="field-control" value={selectedOption ?? ""}
            onChange={(event) => setSelectedOption(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Tanpa subjenis</option>
            {visibleOptions.map((item) => (
              <option key={item.id} value={item.id}>{item.name}{item.active ? "" : " (nonaktif)"}</option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}
