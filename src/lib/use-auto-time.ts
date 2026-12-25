import { nowTime } from "@savoop/core";
import { useEffect, useEffectEvent, useRef } from "react";

/**
 * Yeni kayıt formunda saat alanını cihazın saatiyle doldurur ve form açık kaldıkça ilerletir; kullanıcı saati değiştirince dokunmaz.
 * Dönen işlev, kayıttan sonra sıfırlanan forma yazılacak saati verir.
 * Sunucuda çizilen form başka saat diliminde olabileceği için saat ancak tarayıcıda yazılır.
 */
export function useAutoTime(enabled: boolean, update: (next: (current: string) => string) => void) {
  const last = useRef("");
  const tick = useEffectEvent(() => {
    const prev = last.current;
    const now = nowTime();
    if (now === prev) return;
    last.current = now;
    update((current) => (current === prev ? now : current));
  });
  useEffect(() => {
    if (!enabled) return;
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [enabled]);
  return () => (last.current = nowTime());
}
