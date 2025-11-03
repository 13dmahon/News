import React, { useMemo, useState, useEffect } from "react";
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, BarChart, Bar
} from "recharts";
import { db } from "../firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";

const YEARS = Array.from({ length: 40 }, (_, i) => 2026 + i);

// Imported revenue curve from Aurora (£/kW)
const AURORA_REVENUE_CURVE = {
  2025: 46.83, 2026: 63.78, 2027: 73.95, 2028: 80.07, 2029: 86.33,
  2030: 91.87, 2031: 95.49, 2032: 94.43, 2033: 95.06, 2034: 95.49,
  2035: 95.72, 2036: 97.05, 2037: 98.31, 2038: 98.54, 2039: 98.25,
  2040: 98.35, 2041: 98.47, 2042: 98.85, 2043: 99.51, 2044: 99.98,
  2045: 100.63, 2046: 100.71, 2047: 100.60, 2048: 99.87, 2049: 99.87,
  2050: 99.87, 2051: 99.63, 2052: 98.20, 2053: 98.11, 2054: 98.28,
  2055: 98.38, 2056: 98.32, 2057: 93.37, 2058: 94.41, 2059: 94.41,
  2060: 100.98
};

// helpers
function irr(cashflows, guess = 0.1) {
  const tol = 1e-7, maxIt = 200; let r = guess;
  for (let k = 0; k < maxIt; k++) {
    let npv = 0, d = 0;
    for (let t = 0; t < cashflows.length; t++) {
      const den = Math.pow(1 + r, t);
      npv += cashflows[t] / den;
      if (t > 0) d -= (t * cashflows[t]) / Math.pow(1 + r, t + 1);
    }
    const r1 = r - npv / (d || 1e-12);
    if (!isFinite(r1)) break;
    if (Math.abs(r1 - r) < tol) return r1;
    r = r1;
  }
  return r;
}
const npv = (rate, cfs) => cfs.reduce((acc, cf, i) => acc + cf / Math.pow(1 + rate, i), 0);
const fmt = (n, d=2) => Number.isFinite(n) ? n.toFixed(d) : "—";

// Enhanced KPI component
function KPI({ label, value, highlight = false }) {
  return (
    <div className={`
      relative overflow-hidden rounded-xl p-4 
      ${highlight 
        ? 'bg-gradient-to-br from-emerald-500/20 to-teal-500/20 border-2 border-emerald-500/40' 
        : 'bg-gradient-to-br from-slate-800/70 to-slate-900/70 border border-slate-700/50'
      }
      shadow-lg hover:shadow-xl transition-all duration-300
    `}>
      <div className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1">
        {label}
      </div>
      <div className={`text-2xl font-bold ${highlight ? 'text-emerald-400' : 'text-white'}`}>
        {value}
      </div>
      {highlight && (
        <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-400/10 rounded-full blur-2xl -z-10" />
      )}
    </div>
  );
}

function L({ label, children }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-slate-300 uppercase tracking-wide">{label}</span>
      {children}
    </label>
  );
}

function N({ v, s }) {
  return (
    <input
      type="number"
      value={Number.isFinite(v) ? v : 0}
      onChange={(e) => s(Number(e.target.value) || 0)}
      className="bg-slate-800/80 border border-slate-700/50 rounded-lg p-2.5 text-sm text-white 
                 focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20 
                 transition-all outline-none hover:bg-slate-800"
    />
  );
}

// Collapsible section component
function CollapsibleSection({ title, children, defaultOpen = false, badge = null }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  
  return (
    <div className="bg-gradient-to-br from-slate-900/80 to-slate-900/60 border border-slate-800/50 rounded-2xl overflow-hidden shadow-xl">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-4 hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-3">
          {badge && (
            <span className="px-2 py-1 text-xs font-semibold rounded bg-slate-800/60 text-slate-300 border border-slate-700/50">
              {badge}
            </span>
          )}
          <h3 className="text-base font-bold text-slate-100">{title}</h3>
        </div>
        <svg 
          className={`w-5 h-5 text-slate-400 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}
          fill="none" 
          stroke="currentColor" 
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {isOpen && (
        <div className="p-4 border-t border-slate-800/50">
          {children}
        </div>
      )}
    </div>
  );
}

export default function AuroraComparator({ externalCurves }) {
  // ---------- Global inputs ----------
  const [mw, setMw] = useState(400);
  const [durationH, setDurationH] = useState(4);
  const [codYear, setCodYear] = useState(2027);
  const [projectLife, setProjectLife] = useState(25);
  const [capex_m, setCapex_m] = useState(400);
  const [cyclesPerYear, setCyclesPerYear] = useState(300);
  const [rte, setRte] = useState(0.88);
  const [inflation, setInflation] = useState(0.03);
  const [degPct, setDegPct] = useState(2.0);

  // Revenue method selection
  const [revenueMethod, setRevenueMethod] = useState('aurora');
  const [baseSpreadPerMWh, setBaseSpreadPerMWh] = useState(79);

  // financing (optional)
  const [includeFinancing, setIncludeFinancing] = useState(false);
  const [ltv, setLtv] = useState(0.65);
  const [debtRate, setDebtRate] = useState(0.055);
  const [debtTerm, setDebtTerm] = useState(15);
  const [taxRate, setTaxRate] = useState(0.25);
  const [wacc, setWacc] = useState(0.08);
  const [fixedOpex_m, setFixedOpex_m] = useState(2.0);
  const [varOpex_k_perMWh, setVarOpex_k_perMWh] = useState(4);
  const [opexGrowth, setOpexGrowth] = useState(0.02);

  // ---------- Scenario A: LDES Cap & Floor ----------
  const [aTerm, setATerm] = useState(25);
  const [aFloorReal, setAFloorReal] = useState(0.0449);
  const [aCapReal, setACapReal] = useState(0.069);
  const [aShareAboveCap, setAShareAboveCap] = useState(0.30);

  // ---------- Scenario B: 50% Toll + 50% Floor ----------
  const [bTollShare, setBTollShare] = useState(0.5);
  const [bTollFeePct, setBTollFeePct] = useState(0.0);
  const [bTollPrice, setBTollPrice] = useState(87.5);
  const [bFloorPerMWyr_k, setBFloorPerMWyr_k] = useState(62);
  const [bTerm, setBTerm] = useState(10);
  const [bFloorExcessFee, setBFloorExcessFee] = useState(0.0);

  // Shared state
  const [lastUpdated, setLastUpdated] = useState(null);
  const [saveStatus, setSaveStatus] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Load shared scenario on mount
  useEffect(() => {
    loadSharedScenario();
  }, []);

  // Get all state as object
  const getCurrentState = () => ({
    mw, durationH, codYear, projectLife, capex_m, cyclesPerYear, rte, inflation, degPct,
    revenueMethod, baseSpreadPerMWh,
    includeFinancing, ltv, debtRate, debtTerm, taxRate, wacc, fixedOpex_m, varOpex_k_perMWh, opexGrowth,
    aTerm, aFloorReal, aCapReal, aShareAboveCap,
    bTollShare, bTollFeePct, bTollPrice, bFloorPerMWyr_k, bTerm, bFloorExcessFee
  });

  // Set all state from object
  const loadState = (state) => {
    if (!state) return;
    setMw(state.mw ?? 400);
    setDurationH(state.durationH ?? 4);
    setCodYear(state.codYear ?? 2027);
    setProjectLife(state.projectLife ?? 25);
    setCapex_m(state.capex_m ?? 400);
    setCyclesPerYear(state.cyclesPerYear ?? 300);
    setRte(state.rte ?? 0.88);
    setInflation(state.inflation ?? 0.03);
    setDegPct(state.degPct ?? 2.0);
    setRevenueMethod(state.revenueMethod ?? 'aurora');
    setBaseSpreadPerMWh(state.baseSpreadPerMWh ?? 79);
    setIncludeFinancing(state.includeFinancing ?? false);
    setLtv(state.ltv ?? 0.65);
    setDebtRate(state.debtRate ?? 0.055);
    setDebtTerm(state.debtTerm ?? 15);
    setTaxRate(state.taxRate ?? 0.25);
    setWacc(state.wacc ?? 0.08);
    setFixedOpex_m(state.fixedOpex_m ?? 2.0);
    setVarOpex_k_perMWh(state.varOpex_k_perMWh ?? 4);
    setOpexGrowth(state.opexGrowth ?? 0.02);
    setATerm(state.aTerm ?? 25);
    setAFloorReal(state.aFloorReal ?? 0.0449);
    setACapReal(state.aCapReal ?? 0.069);
    setAShareAboveCap(state.aShareAboveCap ?? 0.30);
    setBTollShare(state.bTollShare ?? 0.5);
    setBTollFeePct(state.bTollFeePct ?? 0.0);
    setBTollPrice(state.bTollPrice ?? 87.5);
    setBFloorPerMWyr_k(state.bFloorPerMWyr_k ?? 62);
    setBTerm(state.bTerm ?? 10);
    setBFloorExcessFee(state.bFloorExcessFee ?? 0.0);
  };

  // Load shared scenario from Firestore
  const loadSharedScenario = async () => {
    try {
      setIsLoading(true);
      const docRef = doc(db, 'sharedScenarios', 'default');
      const docSnap = await getDoc(docRef);
      
      if (docSnap.exists()) {
        const data = docSnap.data();
        loadState(data.state);
        setLastUpdated(data.updatedAt);
      }
    } catch (error) {
      console.error('Load error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Save shared scenario to Firestore
  const saveSharedScenario = async () => {
    try {
      setSaveStatus('Saving...');
      const docRef = doc(db, 'sharedScenarios', 'default');
      
      await setDoc(docRef, {
        state: getCurrentState(),
        updatedAt: new Date().toISOString(),
      });
      
      setLastUpdated(new Date().toISOString());
      setSaveStatus('✓ Saved for everyone!');
      setTimeout(() => setSaveStatus(''), 3000);
    } catch (error) {
      console.error('Save error:', error);
      setSaveStatus('Error saving');
      setTimeout(() => setSaveStatus(''), 3000);
    }
  };

  // Export to JSON
  const exportToJSON = () => {
    const data = {
      name: 'BESS Scenario Export',
      exportedAt: new Date().toISOString(),
      state: getCurrentState()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bess-scenario-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import from JSON
  const importFromJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);
        if (data.state) {
          loadState(data.state);
          alert('✓ Scenario imported successfully!');
        }
      } catch (error) {
        alert('Error importing scenario');
      }
    };
    reader.readAsText(file);
  };

  // ----- derived -----
  const realToNom = 1 + inflation;
  const mwhThroughput = (yearIdx) => {
    const degrade = Math.pow(1 - degPct / 100, yearIdx);
    const effMW = mw * degrade;
    return effMW * durationH * cyclesPerYear * rte;
  };

  // Base revenue - switched based on method
  const baseRevenue = useMemo(() => {
    if (revenueMethod === 'aurora') {
      return YEARS.map((y, i) => {
        const actualYear = codYear + i;
        const revenue_per_kw = AURORA_REVENUE_CURVE[actualYear] || AURORA_REVENUE_CURVE[2060];
        const rev_m = (revenue_per_kw * mw) / 1000;
        return { year: y, base: rev_m };
      }).slice(0, projectLife);
    } else {
      return YEARS.map((y, i) => {
        const inflatedSpread = baseSpreadPerMWh * Math.pow(1 + inflation, i);
        const rev_m = (inflatedSpread * mwhThroughput(i)) / 1_000_000;
        return { year: y, base: rev_m };
      }).slice(0, projectLife);
    }
  }, [revenueMethod, codYear, projectLife, mw, baseSpreadPerMWh, inflation, cyclesPerYear, rte, durationH, degPct]);

  // Scenario A
  const scenA = useMemo(() => {
    const floorNom = aFloorReal * realToNom;
    const capNom = aCapReal * realToNom;
    return baseRevenue.map((r, i) => {
      const withinTerm = i < aTerm;
      const floor_m = withinTerm ? capex_m * floorNom : 0;
      const cap_m = withinTerm ? capex_m * capNom : Infinity;

      const isFloorHit = r.base < floor_m;
      const isCapHit = r.base > cap_m;
      const floorTopUp = Math.max(0, floor_m - r.base);
      const aboveCap = Math.max(0, r.base - cap_m);
      const capSharedWithGov = aboveCap * (1 - aShareAboveCap);
      const capRetainedByProject = aboveCap * aShareAboveCap;
      const revenue = r.base + floorTopUp - capSharedWithGov;

      const impliedReturnNomPct = (revenue / capex_m) * 100;

      return {
        year: r.year,
        base: r.base,
        floorTopUp,
        capSharedWithGov,
        capRetainedByProject,
        revenue,
        impliedReturnNomPct,
        isFloorHit,
        isCapHit,
        targetFloor: floor_m,
        targetCap: cap_m
      };
    });
  }, [baseRevenue, aTerm, aFloorReal, aCapReal, aShareAboveCap, realToNom, capex_m]);

  // Scenario B
  const scenB = useMemo(() => {
    return baseRevenue.map((r, i) => {
      const effMWh = mwhThroughput(i);
      const withinContractTerm = i < bTerm;

      const tollPrice = withinContractTerm ? bTollPrice : 0;
      const tolledMWh = withinContractTerm ? bTollShare * effMWh : 0;
      const tolledGross_m = (tollPrice * tolledMWh) / 1_000_000;
      const tollFee_m = tolledGross_m * bTollFeePct;
      const tolledNet_m = tolledGross_m - tollFee_m;

      const merchantMWh = withinContractTerm ? (1 - bTollShare) * effMWh : effMWh;
      const merchantHalf_m = (r.base / effMWh) * merchantMWh;
      
      // Floor applies to merchant MW only, not full battery
      const merchantMW = mw * (1 - bTollShare);
      const floor_m = withinContractTerm ? (bFloorPerMWyr_k / 1000) * merchantMW : 0;
      
      let floorTopUp_m = 0;
      let floorExcessFee_m = 0;
      let merchantNet_m = merchantHalf_m;
      
      if (withinContractTerm) {
        if (merchantHalf_m < floor_m) {
          floorTopUp_m = floor_m - merchantHalf_m;
          merchantNet_m = floor_m;
        } else {
          const excess = merchantHalf_m - floor_m;
          floorExcessFee_m = excess * bFloorExcessFee;
          merchantNet_m = merchantHalf_m - floorExcessFee_m;
        }
      }

      const isFloorHit = merchantHalf_m < floor_m && withinContractTerm;
      const isAboveFloor = merchantHalf_m > floor_m && withinContractTerm;

      const revenue = tolledNet_m + merchantNet_m;
      const impliedReturnNomPct = (revenue / capex_m) * 100;

      const tollPct = revenue > 0 ? (tolledNet_m / revenue) * 100 : 0;
      const merchantPct = revenue > 0 ? (merchantNet_m / revenue) * 100 : 0;

      return {
        year: r.year,
        base: r.base,
        tolledGross_m,
        tollFee_m,
        tolledNet_m,
        merchantHalf_m,
        floorTopUp_m,
        floorExcessFee_m,
        merchantNet_m,
        revenue,
        impliedReturnNomPct,
        isFloorHit,
        isAboveFloor,
        tollPct,
        merchantPct
      };
    });
  }, [baseRevenue, bTollShare, bTollPrice, bTerm, bFloorPerMWyr_k, mw, bTollFeePct, bFloorExcessFee, capex_m, mwhThroughput]);

  // Build cash flows for both scenarios
  const A = useMemo(() => {
    const debtAmt = includeFinancing ? capex_m * ltv : 0;
    const equity = capex_m - debtAmt;
    const annuity = debtAmt > 0 
      ? (debtAmt * debtRate) / (1 - Math.pow(1 + debtRate, -debtTerm))
      : 0;

    let debt = debtAmt;
    const rows = scenA.map((s, i) => {
      const fixedOpex = fixedOpex_m * Math.pow(1 + opexGrowth, i);
      const varOpex = (varOpex_k_perMWh / 1000) * mwhThroughput(i) / 1_000_000;
      const opex = fixedOpex + varOpex;
      const ebitda = s.revenue - opex;

      let interest = 0, principal = 0;
      if (includeFinancing && i < debtTerm && debt > 0) {
        interest = debt * debtRate;
        principal = annuity - interest;
        debt = Math.max(0, debt - principal);
      }

      const taxableIncome = ebitda - interest;
      const tax = Math.max(0, taxableIncome * taxRate);
      const fcf = ebitda - interest - principal - tax;

      return { ...s, opex, ebitda, interest, principal, tax, fcf };
    });

    const fcfs = [-equity, ...rows.map(r => r.fcf)];
    const irrVal = irr(fcfs) * 100;
    const npvVal = npv(wacc, fcfs);
    
    const dscrs = rows.map(r => {
      const ds = r.interest + r.principal;
      return ds > 0 ? (r.ebitda - r.tax) / ds : null;
    }).filter(x => x !== null);
    
    const avgDSCR = dscrs.length ? dscrs.reduce((a, b) => a + b, 0) / dscrs.length : null;
    const minDSCR = dscrs.length ? Math.min(...dscrs) : null;
    const totalRevenue = rows.reduce((acc, r) => acc + r.revenue, 0);

    return {
      rows,
      kpis: { irr: irrVal, npv: npvVal, avgDSCR, minDSCR, equity, totalRevenue }
    };
  }, [scenA, includeFinancing, capex_m, ltv, debtRate, debtTerm, taxRate, wacc, fixedOpex_m, varOpex_k_perMWh, opexGrowth, mwhThroughput]);

  const B = useMemo(() => {
    const debtAmt = includeFinancing ? capex_m * ltv : 0;
    const equity = capex_m - debtAmt;
    const annuity = debtAmt > 0 
      ? (debtAmt * debtRate) / (1 - Math.pow(1 + debtRate, -debtTerm))
      : 0;

    let debt = debtAmt;
    const rows = scenB.map((s, i) => {
      const fixedOpex = fixedOpex_m * Math.pow(1 + opexGrowth, i);
      const varOpex = (varOpex_k_perMWh / 1000) * mwhThroughput(i) / 1_000_000;
      const opex = fixedOpex + varOpex;
      const ebitda = s.revenue - opex;

      let interest = 0, principal = 0;
      if (includeFinancing && i < debtTerm && debt > 0) {
        interest = debt * debtRate;
        principal = annuity - interest;
        debt = Math.max(0, debt - principal);
      }

      const taxableIncome = ebitda - interest;
      const tax = Math.max(0, taxableIncome * taxRate);
      const fcf = ebitda - interest - principal - tax;

      return { ...s, opex, ebitda, interest, principal, tax, fcf };
    });

    const fcfs = [-equity, ...rows.map(r => r.fcf)];
    const irrVal = irr(fcfs) * 100;
    const npvVal = npv(wacc, fcfs);
    
    const dscrs = rows.map(r => {
      const ds = r.interest + r.principal;
      return ds > 0 ? (r.ebitda - r.tax) / ds : null;
    }).filter(x => x !== null);
    
    const avgDSCR = dscrs.length ? dscrs.reduce((a, b) => a + b, 0) / dscrs.length : null;
    const minDSCR = dscrs.length ? Math.min(...dscrs) : null;
    const totalRevenue = rows.reduce((acc, r) => acc + r.revenue, 0);

    return {
      rows,
      kpis: { irr: irrVal, npv: npvVal, avgDSCR, minDSCR, equity, totalRevenue }
    };
  }, [scenB, includeFinancing, capex_m, ltv, debtRate, debtTerm, taxRate, wacc, fixedOpex_m, varOpex_k_perMWh, opexGrowth, mwhThroughput]);

  // Chart data
  const chartRevenue = useMemo(() => 
    A.rows.map((a, i) => ({
      year: a.year,
      scenA: a.revenue,
      scenB: B.rows[i]?.revenue || 0
    })),
    [A.rows, B.rows]
  );

  const chartCum = useMemo(() => {
    let cumA = 0, cumB = 0;
    return A.rows.map((a, i) => {
      cumA += a.revenue;
      cumB += B.rows[i]?.revenue || 0;
      return { year: a.year, A: cumA, B: cumB };
    });
  }, [A.rows, B.rows]);

  // Aurora band (optional)
  const auroraBand = useMemo(() => {
    if (!externalCurves || !Array.isArray(externalCurves) || externalCurves.length === 0) {
      return [];
    }
    return externalCurves.map(c => ({
      year: c.year,
      p10: c.p10,
      p50: c.p50,
      p90: c.p90
    }));
  }, [externalCurves]);

  // Determine winner
  const winner = A.kpis.totalRevenue > B.kpis.totalRevenue 
    ? `Scenario A (Cap & Floor)` 
    : `Scenario B (50% Toll + 50% Floor)`;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center">
        <div className="text-white text-xl">Loading shared scenario...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-6 space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-emerald-500/10 border-2 border-emerald-500/30 rounded-2xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">BESS Offtake Comparison</h1>
            <p className="text-slate-400">Shared model - anyone can view and update</p>
          </div>
          <div className="text-right">
            <div className="text-xs font-medium text-emerald-400 uppercase tracking-wider mb-1">Preferred Scenario</div>
            <div className="text-2xl font-bold text-emerald-400">{winner}</div>
          </div>
        </div>

        {/* Shared Controls */}
        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-emerald-500/20">
          <button
            onClick={saveSharedScenario}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-lg text-sm transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
            </svg>
            Save for Everyone
          </button>
          
          {saveStatus && (
            <span className={`text-sm ${saveStatus.includes('✓') ? 'text-emerald-400' : 'text-slate-400'}`}>
              {saveStatus}
            </span>
          )}

          {lastUpdated && (
            <span className="text-xs text-slate-500">
              Last updated: {new Date(lastUpdated).toLocaleString()}
            </span>
          )}

          <div className="ml-auto flex gap-3">
            <button
              onClick={exportToJSON}
              className="px-4 py-2 bg-slate-700/50 hover:bg-slate-700 text-slate-300 border border-slate-600 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Export
            </button>
            <label className="px-4 py-2 bg-slate-700/50 hover:bg-slate-700 text-slate-300 border border-slate-600 rounded-lg text-sm font-medium transition-colors cursor-pointer flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              Import
              <input type="file" accept=".json" onChange={importFromJSON} className="hidden" />
            </label>
          </div>
        </div>
      </div>

      {/* Global Inputs */}
      <CollapsibleSection title="Global Inputs" badge="CONFIG" defaultOpen={true}>
        <div className="mb-6 p-4 bg-slate-800/40 rounded-xl border border-slate-700/50">
          <div className="text-sm font-semibold text-slate-200 mb-3">Revenue Projection Method</div>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="revenueMethod"
                value="aurora"
                checked={revenueMethod === 'aurora'}
                onChange={(e) => setRevenueMethod(e.target.value)}
                className="w-4 h-4 text-emerald-500"
              />
              <span className="text-sm text-slate-300">Aurora Curve (£/kW imported)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="revenueMethod"
                value="simple"
                checked={revenueMethod === 'simple'}
                onChange={(e) => setRevenueMethod(e.target.value)}
                className="w-4 h-4 text-emerald-500"
              />
              <span className="text-sm text-slate-300">Simple Estimate (base + inflation)</span>
            </label>
          </div>
          
          {revenueMethod === 'simple' && (
            <div className="mt-4">
              <L label="Base revenue (£/MWh)">
                <N v={baseSpreadPerMWh} s={setBaseSpreadPerMWh} />
              </L>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          <L label="MW"><N v={mw} s={setMw} /></L>
          <L label="Duration (h)"><N v={durationH} s={setDurationH} /></L>
          <L label="COD year"><N v={codYear} s={setCodYear} /></L>
          <L label="Project life (y)"><N v={projectLife} s={setProjectLife} /></L>
          <L label="CAPEX total (£m)"><N v={capex_m} s={setCapex_m} /></L>
          <L label="Cycles/yr"><N v={cyclesPerYear} s={setCyclesPerYear} /></L>
          <L label="RTE (%)"><N v={rte * 100} s={(x) => setRte(x / 100)} /></L>
          <L label="Inflation (%)"><N v={inflation * 100} s={(x) => setInflation(x / 100)} /></L>
          <L label="Degradation (%/yr)"><N v={degPct} s={setDegPct} /></L>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeFinancing}
              onChange={(e) => setIncludeFinancing(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span className="text-sm font-medium text-slate-300">Include financing (IRR/DSCR view)</span>
          </label>
        </div>

        {includeFinancing && (
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 p-4 bg-slate-800/40 rounded-xl border border-slate-700/50">
            <L label="LTV (%)"><N v={ltv * 100} s={(x) => setLtv(x / 100)} /></L>
            <L label="Debt rate (%)"><N v={debtRate * 100} s={(x) => setDebtRate(x / 100)} /></L>
            <L label="Debt term (y)"><N v={debtTerm} s={setDebtTerm} /></L>
            <L label="Tax rate (%)"><N v={taxRate * 100} s={(x) => setTaxRate(x / 100)} /></L>
            <L label="WACC (%)"><N v={wacc * 100} s={(x) => setWacc(x / 100)} /></L>
            <L label="Fixed OPEX (£m/yr)"><N v={fixedOpex_m} s={setFixedOpex_m} /></L>
            <L label="Var OPEX (£k/MWh)"><N v={varOpex_k_perMWh} s={setVarOpex_k_perMWh} /></L>
            <L label="OPEX growth (%)"><N v={opexGrowth * 100} s={(x) => setOpexGrowth(x / 100)} /></L>
          </div>
        )}
      </CollapsibleSection>

      {/* Aurora Curve Display */}
      {revenueMethod === 'aurora' && (
        <CollapsibleSection title="Aurora Revenue Projections" badge="DATA" defaultOpen={false}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-800/60 sticky top-0">
                <tr className="text-slate-300">
                  <th className="text-left p-3 font-semibold">Year</th>
                  <th className="text-right p-3 font-semibold">Revenue (£/kW)</th>
                  <th className="text-right p-3 font-semibold">Revenue @ {mw}MW (£m)</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(AURORA_REVENUE_CURVE).map(([year, value]) => {
                  const rev_m = (value * mw) / 1000;
                  return (
                    <tr key={year} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                      <td className="p-3 text-left font-mono text-slate-200">{year}</td>
                      <td className="p-3 text-right font-mono text-slate-200">£{value.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono text-emerald-300">£{rev_m.toFixed(2)}m</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CollapsibleSection>
      )}

      {/* Scenario Inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CollapsibleSection title="Scenario A — LDES Cap & Floor" badge="CAP & FLOOR" defaultOpen={true}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <L label="Term (y)"><N v={aTerm} s={setATerm} /></L>
              <div className="text-xs text-slate-400 col-span-2">Max LTV (guide): 80%</div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <L label="Floor (real %)"><N v={aFloorReal * 100} s={(x) => setAFloorReal(x / 100)} /></L>
              <L label="Cap (real %)"><N v={aCapReal * 100} s={(x) => setACapReal(x / 100)} /></L>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <L label="Share above cap (%)"><N v={aShareAboveCap * 100} s={(x) => setAShareAboveCap(x / 100)} /></L>
            </div>
          </div>
        </CollapsibleSection>

        <CollapsibleSection title="Scenario B — 50% Toll + 50% Floor" badge="TOLL + FLOOR" defaultOpen={true}>
          <div className="space-y-4">
            <div className="p-3 bg-slate-800/40 rounded-lg border border-slate-700/50">
              <L label="Contract term (y)">
                <N v={bTerm} s={setBTerm} />
              </L>
            </div>
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-300 uppercase tracking-wide">Toll Structure</div>
              <div className="grid grid-cols-2 gap-4">
                <L label="Toll share (%)"><N v={bTollShare * 100} s={(x) => setBTollShare(x / 100)} /></L>
                <L label="Toll fee (%)"><N v={bTollFeePct * 100} s={(x) => setBTollFeePct(x / 100)} /></L>
              </div>
              <L label="Toll price (£/MWh)"><N v={bTollPrice} s={setBTollPrice} /></L>
            </div>
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-300 uppercase tracking-wide">Floor Structure</div>
              <div className="grid grid-cols-2 gap-4">
                <L label="Floor (£k/MW/yr)"><N v={bFloorPerMWyr_k} s={setBFloorPerMWyr_k} /></L>
                <L label="Excess fee (%)"><N v={bFloorExcessFee * 100} s={(x) => setBFloorExcessFee(x / 100)} /></L>
              </div>
            </div>
          </div>
        </CollapsibleSection>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="px-3 py-1 text-xs font-bold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              SCENARIO A
            </div>
            <h3 className="text-lg font-bold text-white">Key Performance Indicators</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <KPI label="Equity IRR" value={`${fmt(A.kpis.irr)}%`} highlight={A.kpis.irr > B.kpis.irr} />
            <KPI label="NPV @ WACC" value={`£${fmt(A.kpis.npv,1)}m`} highlight={A.kpis.npv > B.kpis.npv} />
            <KPI label="Equity Outlay" value={`£${fmt(A.kpis.equity,1)}m`} />
            <KPI label="Total Revenue" value={`£${fmt(A.kpis.totalRevenue,0)}m`} highlight={A.kpis.totalRevenue > B.kpis.totalRevenue} />
            {includeFinancing && A.kpis.avgDSCR && (
              <>
                <KPI label="Avg DSCR" value={`${fmt(A.kpis.avgDSCR)}x`} />
                <KPI label="Min DSCR" value={`${fmt(A.kpis.minDSCR)}x`} />
              </>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="px-3 py-1 text-xs font-bold rounded bg-blue-500/20 text-blue-300 border border-blue-500/40">
              SCENARIO B
            </div>
            <h3 className="text-lg font-bold text-white">Key Performance Indicators</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <KPI label="Equity IRR" value={`${fmt(B.kpis.irr)}%`} highlight={B.kpis.irr > A.kpis.irr} />
            <KPI label="NPV @ WACC" value={`£${fmt(B.kpis.npv,1)}m`} highlight={B.kpis.npv > A.kpis.npv} />
            <KPI label="Equity Outlay" value={`£${fmt(B.kpis.equity,1)}m`} />
            <KPI label="Total Revenue" value={`£${fmt(B.kpis.totalRevenue,0)}m`} highlight={B.kpis.totalRevenue > A.kpis.totalRevenue} />
            {includeFinancing && B.kpis.avgDSCR && (
              <>
                <KPI label="Avg DSCR" value={`${fmt(B.kpis.avgDSCR)}x`} />
                <KPI label="Min DSCR" value={`${fmt(B.kpis.minDSCR)}x`} />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CollapsibleSection title="Annual Revenue Comparison" badge="ANALYSIS" defaultOpen={true}>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartRevenue}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
              <XAxis dataKey="year" stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }} />
              <Legend />
              <Line type="monotone" dataKey="scenA" name="Scenario A" stroke="#34d399" strokeWidth={3} />
              <Line type="monotone" dataKey="scenB" name="Scenario B" stroke="#60a5fa" strokeWidth={3} />
            </LineChart>
          </ResponsiveContainer>
        </CollapsibleSection>

        <CollapsibleSection title="Cumulative Revenue" badge="ANALYSIS" defaultOpen={true}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartCum}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
              <XAxis dataKey="year" stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }} />
              <Legend />
              <Bar dataKey="A" name="Scenario A" fill="#34d399" />
              <Bar dataKey="B" name="Scenario B" fill="#60a5fa" />
            </BarChart>
          </ResponsiveContainer>
        </CollapsibleSection>
      </div>

      {/* Aurora Curves */}
      {auroraBand && auroraBand.length > 0 && (
        <CollapsibleSection title="Aurora Price Curves (P10/P50/P90)" badge="MARKET DATA" defaultOpen={false}>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={auroraBand}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
              <XAxis dataKey="year" stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }} />
              <Legend />
              <Area type="monotone" dataKey="p90" name="High (P90)" fillOpacity={0.2} stroke="#16a34a" fill="#16a34a" />
              <Area type="monotone" dataKey="p50" name="Medium (P50)" fillOpacity={0.15} stroke="#3b82f6" fill="#3b82f6" />
              <Area type="monotone" dataKey="p10" name="Low (P10)" fillOpacity={0.15} stroke="#ef4444" fill="#ef4444" />
            </AreaChart>
          </ResponsiveContainer>
        </CollapsibleSection>
      )}

      {/* Detailed Cashflow Tables */}
      <CollapsibleSection title="Scenario A — Detailed Cashflows (LDES Cap & Floor)" badge="CASHFLOWS" defaultOpen={false}>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-800/80">
                <th className="border-r border-slate-700/50 p-2" rowSpan="2"></th>
                <th className="border-r-2 border-emerald-500/30 text-center p-2 text-slate-300 font-semibold text-xs" colSpan="4">
                  REVENUE MECHANICS
                </th>
                <th className="border-r-2 border-blue-500/30 text-center p-2 text-slate-300 font-semibold text-xs" colSpan="5">
                  CASHFLOW
                </th>
              </tr>
              <tr className="bg-slate-800/60 text-slate-300 sticky top-0 z-10">
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Base</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Floor Support</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Cap Shared</th>
                <th className="text-right p-2 font-medium border-r-2 border-emerald-500/30">Revenue</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Return%</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">EBITDA</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Interest</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Tax</th>
                <th className="text-right p-2 font-medium">FCF</th>
              </tr>
            </thead>
            <tbody>
              {A.rows.map((r, idx) => (
                <tr 
                  key={`a-${r.year}`} 
                  className={`
                    border-t border-slate-800/50 hover:bg-slate-700/20 transition-colors
                    ${idx % 2 === 0 ? 'bg-slate-900/30' : 'bg-slate-900/10'}
                    ${r.isFloorHit ? 'border-l-2 border-l-amber-500/60' : r.isCapHit ? 'border-l-2 border-l-red-500/60' : ''}
                  `}
                >
                  <td className="p-2 text-left font-mono font-medium text-slate-200 border-r border-slate-700/50 sticky left-0 bg-slate-900/90">
                    {r.year}
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    £{fmt(r.base,2)}m
                  </td>
                  <td className="p-2 text-right font-mono text-amber-300 border-r border-slate-700/30">
                    {r.floorTopUp > 0 ? `£${fmt(r.floorTopUp,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono text-red-300 border-r border-slate-700/30">
                    {r.capSharedWithGov > 0 ? `£${fmt(r.capSharedWithGov,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-white border-r-2 border-emerald-500/30 bg-slate-800/30">
                    £{fmt(r.revenue,2)}m
                  </td>
                  <td className="p-2 text-right font-mono font-medium text-emerald-300 border-r border-slate-700/30">
                    {fmt(r.impliedReturnNomPct,2)}%
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    £{fmt(r.ebitda,2)}m
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    {r.interest > 0 ? `£${fmt(r.interest,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    {r.tax > 0 ? `£${fmt(r.tax,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-emerald-300">
                    £{fmt(r.fcf,2)}m
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        <div className="mt-4 flex flex-wrap gap-4 text-xs">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-amber-500/30 border border-amber-500/50 rounded"></div>
            <span className="text-slate-300">Floor triggered (revenue topped up)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-red-500/30 border border-red-500/50 rounded"></div>
            <span className="text-slate-300">Cap triggered (excess shared with govt)</span>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Scenario B — Detailed Cashflows (50% Toll + 50% Floor)" badge="CASHFLOWS" defaultOpen={false}>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-800/80">
                <th className="border-r border-slate-700/50 p-2" rowSpan="2"></th>
                <th className="border-r-2 border-blue-500/30 text-center p-2 text-slate-300 font-semibold text-xs" colSpan="3">
                  TOLL REVENUE
                </th>
                <th className="border-r-2 border-emerald-500/30 text-center p-2 text-slate-300 font-semibold text-xs" colSpan="4">
                  MERCHANT + FLOOR
                </th>
                <th className="border-r-2 border-purple-500/30 text-center p-2 text-slate-300 font-semibold text-xs" colSpan="2">
                  TOTAL
                </th>
                <th className="text-center p-2 text-slate-300 font-semibold text-xs" colSpan="3">
                  CASHFLOW
                </th>
              </tr>
              <tr className="bg-slate-800/60 text-slate-300 sticky top-0 z-10">
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Gross</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Fee</th>
                <th className="text-right p-2 font-medium border-r-2 border-blue-500/30">Net</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Merchant</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Floor Top-Up</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Excess Fee</th>
                <th className="text-right p-2 font-medium border-r-2 border-emerald-500/30">Net Merchant</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Revenue</th>
                <th className="text-right p-2 font-medium border-r-2 border-purple-500/30">Return%</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">EBITDA</th>
                <th className="text-right p-2 font-medium border-r border-slate-700/30">Interest</th>
                <th className="text-right p-2 font-medium">FCF</th>
              </tr>
            </thead>
            <tbody>
              {B.rows.map((r, idx) => (
                <tr 
                  key={`b-${r.year}`} 
                  className={`
                    border-t border-slate-800/50 hover:bg-slate-700/20 transition-colors
                    ${idx % 2 === 0 ? 'bg-slate-900/30' : 'bg-slate-900/10'}
                    ${r.isFloorHit ? 'border-l-2 border-l-amber-500/60' : r.isAboveFloor ? 'border-l-2 border-l-orange-500/60' : ''}
                  `}
                >
                  <td className="p-2 text-left font-mono font-medium text-slate-200 border-r border-slate-700/50 sticky left-0 bg-slate-900/90">
                    {r.year}
                  </td>
                  <td className="p-2 text-right font-mono text-blue-200 border-r border-slate-700/30">
                    {r.tolledGross_m > 0 ? `£${fmt(r.tolledGross_m,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono text-red-300 border-r border-slate-700/30">
                    {r.tollFee_m > 0 ? `£${fmt(r.tollFee_m,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono font-medium text-blue-300 border-r-2 border-blue-500/30 bg-slate-800/20">
                    {r.tolledNet_m > 0 ? `£${fmt(r.tolledNet_m,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    {r.merchantHalf_m > 0 ? `£${fmt(r.merchantHalf_m,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono text-amber-300 border-r border-slate-700/30">
                    {r.floorTopUp_m > 0 ? `£${fmt(r.floorTopUp_m,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono text-orange-300 border-r border-slate-700/30">
                    {r.floorExcessFee_m > 0 ? `£${fmt(r.floorExcessFee_m,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono font-medium text-green-300 border-r-2 border-emerald-500/30 bg-slate-800/20">
                    £{fmt(r.merchantNet_m,2)}m
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-white border-r border-slate-700/30 bg-slate-800/30">
                    £{fmt(r.revenue,2)}m
                  </td>
                  <td className="p-2 text-right font-mono font-medium text-emerald-300 border-r-2 border-purple-500/30">
                    {fmt(r.impliedReturnNomPct,2)}%
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    £{fmt(r.ebitda,2)}m
                  </td>
                  <td className="p-2 text-right font-mono text-slate-200 border-r border-slate-700/30">
                    {r.interest > 0 ? `£${fmt(r.interest,2)}m` : '—'}
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-emerald-300">
                    £{fmt(r.fcf,2)}m
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        <div className="mt-4 flex flex-wrap gap-6 text-xs">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-blue-500/30 border border-blue-500/50 rounded"></div>
            <span className="text-slate-300">Toll revenue (contracted)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-amber-500/30 border border-amber-500/50 rounded"></div>
            <span className="text-slate-300">Floor triggered (merchant topped up)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-orange-500/30 border border-orange-500/50 rounded"></div>
            <span className="text-slate-300">Above floor (excess fee charged)</span>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
}