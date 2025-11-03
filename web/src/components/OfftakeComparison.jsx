// src/components/OfftakeComparison.jsx
import React, { useEffect, useState } from "react";
import AuroraComparator from "./AuroraComparator"; // the component I gave you
import Papa from "papaparse";

export default function OfftakeComparison() {
  const [auroraRows, setAuroraRows] = useState(null); // [{year,p10,p50,p90},...]

  // Option A: auto-load from /public/aurora.csv if present
  useEffect(() => {
    fetch("/aurora.csv")
      .then(r => (r.ok ? r.text() : null))
      .then(txt => {
        if (!txt) return;
        const { data } = Papa.parse(txt, { header: true, dynamicTyping: true });
        const rows = data
          .filter(r => r.year && !Number.isNaN(+r.year))
          .map(r => ({ year:+r.year, p10:+r.p10, p50:+r.p50, p90:+r.p90 }));
        if (rows.length) setAuroraRows(rows);
      })
      .catch(() => {}); // ignore if file not present
  }, []);

  // Option B: manual upload
  const onFile = (file) => {
    Papa.parse(file, {
      header: true,
      dynamicTyping: true,
      complete: (res) => {
        const rows = res.data
          .filter(r => r.year && !Number.isNaN(+r.year))
          .map(r => ({ year:+r.year, p10:+r.p10, p50:+r.p50, p90:+r.p90 }));
        setAuroraRows(rows);
      }
    });
  };

  return (
    <div className="p-4">
      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm font-medium">Aurora CSV:</label>
        <input type="file" accept=".csv" onChange={e => e.target.files[0] && onFile(e.target.files[0])} />
        <span className="text-xs text-slate-500">
          Columns required: year,p10,p50,p90 (values in £/MWh).
        </span>
      </div>
      <AuroraComparator externalCurves={auroraRows} />
    </div>
  );
}
