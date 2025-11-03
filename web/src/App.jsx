// web/src/App.jsx
import { useEffect, useMemo, useState } from "react";
import { Routes, Route, Link, useLocation } from "react-router-dom";
import "./index.css";
import SourceManager from "./components/SourceManager";
import ArticleList from "./components/ArticleList";
import TransactionsTable from "./components/TransactionsTable";
import AuthPanel from "./components/AuthPanel";
import OfftakeComparison from "./components/OfftakeComparison";
import Refurbly from "./components/Refurbly";                      // 👈 NEW
import { db, auth, onAuthStateChanged, signOutNow } from "./firebase";
import { collection, onSnapshot } from "firebase/firestore";

function Tile({ title, value, subtitle }) {
  return (
    <div className="tile">
      <div className="t">{title}</div>
      <div className="k mt-2">{value}</div>
      {subtitle ? <div className="t mt-2">{subtitle}</div> : null}
    </div>
  );
}

// Home page content extracted so we can route to OfftakeComparison
function Home({ user, lastScrape }) {
  return (
    <main className="container-xxl py-8 space-y-10">
      {/* If signed out, show auth panel first */}
      {!user && (
        <section className="card">
          <div className="section-title">Sign in</div>
          <AuthPanel />
        </section>
      )}

      {/* Transactions */}
      <section className="card">
        <div className="section-title">My Transaction Table</div>
        <TransactionsTable isSignedIn={!!user} />
      </section>

      {/* Sources + Articles */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <div className="card">
            <div className="section-title">Scraping Sources</div>
            <SourceManager />
          </div>
        </div>
        <div className="lg:col-span-2">
          <div className="card h-[70vh] flex flex-col">
            <div className="section-title">Latest BESS Articles</div>
            <div className="min-h-0 overflow-y-auto pr-2">
              <ArticleList />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const [tx, setTx] = useState([]);
  const [lastScrape, setLastScrape] = useState(null);
  const [user, setUser] = useState(null);
  const location = useLocation();

  // Check if we're on Refurbly page
  const isRefurblyPage = location.pathname === '/refurbly';

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => setUser(u || null));
    const u1 = onSnapshot(collection(db, "transactions"), (s) =>
      setTx(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(collection(db, "settings"), (s) => {
      const sc = s.docs.find((d) => d.id === "scrape");
      setLastScrape(sc?.data()?.lastScrapeAt?.toDate?.() ?? null);
    });
    return () => {
      unsubAuth?.();
      u1();
      u2();
    };
  }, []);

  const totals = useMemo(() => {
    const capacity = tx.reduce((sum, r) => sum + (Number(r.capacityMW) || 0), 0);
    const countries = new Set(tx.map((r) => r.country).filter(Boolean)).size;
    return { count: tx.length, capacity, countries };
  }, [tx]);

  return (
    <div className={
      isRefurblyPage
        ? "min-h-screen bg-white text-slate-900"      // light theme for Refurbly
        : "min-h-screen bg-[#0b1220] text-white"       // dark theme for BESS
    }>
      {/* Topbar - only show on non-Refurbly pages */}
      {!isRefurblyPage && (
        <div className="sticky top-0 z-30 border-b border-white/10 bg-ink/75 backdrop-blur">
          <div className="container-xxl py-4 flex items-center gap-4">
            <div className="h-9 w-9 rounded-xl grid place-items-center bg-emerald-900/40">
              <div className="h-3 w-3 rounded-full bg-emerald-400" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              BESS Transactions Tracker
            </h1>

            <div className="ml-4 text-xs text-white/60">
              {lastScrape ? `Last scrape: ${lastScrape.toLocaleString()}` : "No scrape yet"}
            </div>

            {/* Navigation links */}
            <div className="ml-6 flex gap-3">
              <Link
                to="/offtake-comparison"
                className="px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-sm"
              >
                Offtake Comparison
              </Link>
            </div>

            <div className="ml-auto flex items-center gap-3">
              {user ? (
                <>
                  <span className="text-xs text-white/70">{user.email}</span>
                  <button onClick={signOutNow} className="btn btn-ghost btn-xs">
                    Sign out
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Routes: Home, Offtake, and Refurbly */}
      <Routes>
        <Route path="/" element={<Home user={user} lastScrape={lastScrape} />} />
        <Route path="/offtake-comparison" element={<OfftakeComparison />} />
        <Route path="/refurbly" element={<Refurbly />} />
      </Routes>
    </div>
  );
}