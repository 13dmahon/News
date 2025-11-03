import { useEffect, useState } from "react";
import { db, addTxFromArticle } from "../firebase";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  limit,
} from "firebase/firestore";

function formatDate(ts) {
  try {
    if (!ts) return "";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString();
  } catch {
    return "";
  }
}

export default function ArticleList() {
  const [articles, setArticles] = useState([]);
  const [txByArticleId, setTxByArticleId] = useState(new Set());
  const [addingId, setAddingId] = useState(null);

  // 🔹 Load the latest scraped articles
  useEffect(() => {
    const q = query(
      collection(db, "articles"),
      orderBy("publishedAt", "desc"),
      limit(200)
    );
    const unsub = onSnapshot(q, (snap) => {
      setArticles(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  // 🔹 Track which articles already have transactions
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "transactions"), (snap) => {
      const ids = new Set();
      snap.forEach((d) => {
        const aId = d.data()?.articleId;
        if (aId) ids.add(aId);
      });
      setTxByArticleId(ids);
    });
    return () => unsub();
  }, []);

  // 🔹 Add an article to transactions table
  async function handleAdd(articleId) {
    try {
      setAddingId(articleId);
      await addTxFromArticle({ articleId }); // ✅ uses your callable wrapper
    } catch (err) {
      console.error("Error adding article:", err);
      alert("Failed to add to table.");
    } finally {
      setAddingId(null);
    }
  }

  return (
    <div className="bg-slate-900/60 backdrop-blur rounded-xl shadow-lg p-6 space-y-4 border border-white/10 h-[600px] overflow-y-auto">
      <h2 className="text-lg font-semibold text-white">Articles</h2>

      {articles.length === 0 ? (
        <p className="text-sm text-white/60">No articles found. Try refreshing sources.</p>
      ) : (
        <ul className="space-y-3">
          {articles.map((a) => {
            const alreadyAdded = txByArticleId.has(a.id);
            const isLoading = addingId === a.id;

            return (
              <li
                key={a.id}
                className="flex items-start justify-between gap-4 py-3 border-b border-white/5"
              >
                <div className="min-w-0">
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-white font-medium hover:text-emerald-300 underline decoration-emerald-400/40 underline-offset-2"
                  >
                    {a.title || "Untitled"}
                  </a>

                  <div className="text-xs text-white/50 mt-1">
                    {a.enrichment?.type ? `${a.enrichment.type} · ` : ""}
                    {formatDate(a.publishedAt)}
                  </div>

                  {a.summary && (
                    <p className="text-sm text-white/70 mt-1 line-clamp-2">
                      {a.summary}
                    </p>
                  )}
                </div>

                <div className="shrink-0">
                  {alreadyAdded ? (
                    <button
                      className="bg-emerald-700/30 text-emerald-300 font-medium rounded-lg px-3 py-1.5"
                      disabled
                    >
                      ✓ Added
                    </button>
                  ) : (
                    <button
                      onClick={() => handleAdd(a.id)}
                      disabled={isLoading}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg px-3 py-1.5"
                    >
                      {isLoading ? "Adding…" : "Add to Table"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
