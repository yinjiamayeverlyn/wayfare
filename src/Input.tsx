import { useState, useEffect, useRef, type InputHTMLAttributes } from "react";
export function Input({
  value,
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & { value: string }) {
  const [draft, set] = useState(value);
  const pending = useRef<string | null>(null);
  useEffect(() => {
    if (pending.current === null || pending.current === value) {
      pending.current = null;
      set(value);
    }
  }, [value]);
  return (
    <input
      {...props}
      value={draft}
      onChange={(e) => {
        pending.current = e.target.value;
        set(e.target.value);
        onChange?.(e);
      }}
    />
  );
}
