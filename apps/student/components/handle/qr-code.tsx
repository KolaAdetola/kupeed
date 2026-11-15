"use client";

import { useMemo } from "react";
import qrcode from "qrcode-generator";

/** A QR code drawn as one SVG path (black on white, as scanners expect), so it works offline and costs no image request. */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    }
    return { path: d, size: n };
  }, [value]);

  const quiet = 4;
  const box = size + quiet * 2;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${box} ${box}`} shapeRendering="crispEdges" className={`rounded-2xl bg-white ${className ?? ""}`}>
      <g transform={`translate(${quiet} ${quiet})`}>
        <path d={path} className="fill-black" />
      </g>
    </svg>
  );
}
