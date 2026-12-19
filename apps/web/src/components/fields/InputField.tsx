'use client';

import React from 'react';

/* Campo de Horizon UI: etiqueta encima, borde suave, focus en brand-500.
   Adaptado de components/fields/InputField.tsx de Datacef/DATA-TRACK (9cfff89). */
export default function InputField(
  props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; extra?: string }
) {
  const { label, id, extra, ...resto } = props;
  return (
    <div className={extra}>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-medium text-navy-700 dark:text-white"
      >
        {label}
      </label>
      <input
        id={id}
        autoComplete="off"
        className="mb-3 flex h-12 w-full items-center justify-center rounded-xl border bg-white/0 p-3 text-base outline-none placeholder:text-gray-400 dark:bg-white/5 dark:text-white"
        {...resto}
      />
    </div>
  );
}
