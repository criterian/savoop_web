import type { ReactNode } from "react";

/** Radyo düğmeli seçim hapları (form içinde) */
export function Pills<T extends string>({ legend, name, options, value, onChange }: {
  legend: string; name: string; options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${value === o.value ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} className="sr-only" onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
