import { useEffect, useRef } from "react";
import { revokeObjectUrl } from "@/src/utils/media/objectUrl";

export function useObjectUrlCleanup(url: string | undefined): void {
  const pendingRevoke = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (pendingRevoke.current !== null) {
      clearTimeout(pendingRevoke.current);
      pendingRevoke.current = null;
    }
    return () => {
      pendingRevoke.current = setTimeout(() => {
        pendingRevoke.current = null;
        revokeObjectUrl(url);
      }, 0);
    };
  }, [url]);
}
