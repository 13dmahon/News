// src/components/SourceManager.jsx
import { useEffect, useState } from "react";
import { collection, addDoc, onSnapshot, deleteDoc, doc } from "firebase/firestore";
import { db } from "../firebase";

export default function SourceManager() {
  const [sources, setSources] = useState([]);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "sources"), (snap) => {
      setSources(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  async function add() {
    if (!url.trim()) return;
    setLoading(true);
    try {
      await addDoc(collection(db, "sources"), {
        url: url.trim(),
        enabled: true,
        type: "rss",
        createdAt: new Date(),
      });
      setUrl("");
    } catch (err) {
      console.error("Error adding source:", err);
      alert("Failed to add website.");
    } finally {
      setLoading(false);
    }
  }

  async function remove(id) {
    if (!confirm("Delete this source?")) return;
    try {
      await deleteDoc(doc(db, "sources", id));
    } catch (err) {
      console.error("Delete failed:", err);
      alert("Failed to delete.");
    }
  }

  async function runRefresh() {
    setLoading(true);
    try {
      // Call your HTTP function directly (correct for onRequest functions)
      const r = await fetch(
        "https://europe-west2-news-e6cbb.cloudfunctions.net/scrapeUpdate",
        { method: "POST" }
      );
      const data = await r.json().catch(() => ({}));
      setStats(data);
      alert(
        `Update complete.\nSince: ${data?.since ?? "—"}\nAdded: ${data?.added ?? 0}\nEnriched: ${data?.enriched ?? 0}`
      );
    } catch (err) {
      console.error("Scrape error:", err);
      alert("Scrape failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-slate-900/60 backdrop-blur rounded-xl shadow-lg border border-white/10">
      {/* always-visible header with buttons */}
      <div className="flex items-center justify-between p-4 border-b border-white/10">
        <h2 className="text-lg font-semibold text-white">Scraping Sources</h2>
        <div className="flex gap-2">
          <button
            className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg px-4 py-2"
            onClick={runRefresh}
            disabled={loading}
          >
            {loading ? "Running…" : "🔄 Refresh"}
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex gap-2">
          <input
            className="flex-1 bg-slate-800 text-white rounded-lg px-3 py-2 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            placeholder="https://example.com/feed"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg px-4 py-2"
            onClick={add}
            disabled={loading}
          >
            {loading ? "Adding…" : "Add Website"}
          </button>
        </div>

        <ul className="divide-y divide-slate-700">
          {sources.length === 0 ? (
            <li className="text-sm text-white/50 py-2">No sources added yet.</li>
          ) : (
            sources.map((s) => (
              <li key={s.id} className="flex justify-between items-center py-2 text-white">
                <span className="truncate flex-1">{s.url}</span>
                <button
                  onClick={() => remove(s.id)}
                  className="text-red-400 hover:text-red-300 font-medium"
                >
                  Delete
                </button>
              </li>
            ))
          )}
        </ul>

        {stats ? (
          <div className="text-xs text-white/60">
            Last refresh: {stats.since ?? "—"} · Added {stats.added ?? 0} · Enriched {stats.enriched ?? 0}
          </div>
        ) : null}
      </div>
    </div>
  );
}
