import { useEffect, useState } from "react";

import type { Toaster as ToasterComponent } from "@/components/ui/sonner";

export function LazyToaster() {
  const [Toaster, setToaster] = useState<typeof ToasterComponent | null>(null);

  useEffect(() => {
    let active = true;
    void import("@/components/ui/sonner").then((mod) => {
      if (active) {
        setToaster(() => mod.Toaster);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return Toaster ? <Toaster position="bottom-right" /> : null;
}
