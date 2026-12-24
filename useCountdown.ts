import { useEffect, useState } from "react";

/** Segundos que faltam até `at` (relógio de `performance.now()`), ou null sem alvo. */
export function useCountdown(at: number | null): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const calc = () => setLeft(Math.max(0, Math.ceil((at - performance.now()) / 1000)));
    const first = setTimeout(calc);
    const t = setInterval(calc, 200);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      setLeft(null);
    };
  }, [at]);
  return at === null ? null : left;
}
