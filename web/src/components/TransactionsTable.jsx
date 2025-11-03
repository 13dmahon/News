import { useEffect, useMemo, useState } from "react";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  deleteDoc,
  doc,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import * as XLSX from "xlsx";

const TYPE_OPTS = ["Acquisition", "Finance", "Offtake", "Other"];

function arrFromCSV(v) {
  if (!v) return [];
  return String(v)
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function csvFromArr(a) {
  if (!Array.isArray(a)) return "";
  return a.join(", ");
}

export default function TransactionsTable({ isSignedIn = true }) {
  const [rows, setRows] = useState([]);
  const [savingId, setSavingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [contactingId, setContactingId] = useState(null);

  const refreshContactsFn = useMemo(
    () => httpsCallable(functions, "refreshContactsForTransaction"),
    [functions]
  );

  useEffect(() => {
    const q = query(collection(db, "transactions"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) =>
      setRows(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => unsub();
  }, []);

  const saveField = async (id, field, raw) => {
    setSavingId(id);
    try {
      let value = raw;
      if (field === "companies" || field === "contacts") value = arrFromCSV(raw);

      await updateDoc(doc(db, "transactions", id), {
        [field]: value ?? null,
        updatedAt: new Date(),
      });
    } catch (e) {
      console.error("Save failed", e);
      alert("Failed to save change.");
    } finally {
      setSavingId(null);
    }
  };

  async function removeRow(id) {
    if (!confirm("Delete this transaction? This cannot be undone.")) return;
    setDeletingId(id);
    try {
      await deleteDoc(doc(db, "transactions", id));
    } catch (e) {
      console.error("Delete failed", e);
      alert("Failed to delete.");
    } finally {
      setDeletingId(null);
    }
  }

  async function findContacts(id) {
    if (!isSignedIn) {
      alert("Please sign in first to run contact discovery.");
      return;
    }
    try {
      setContactingId(id);
      const res = await refreshContactsFn({ id });
      const { added, total, reason } = res?.data || {};
      if (reason === "no-article-url") {
        alert("No article URL saved on this row — cannot discover contacts.");
        return;
      }
      alert(
        typeof added === "number"
          ? `Found ${added} new email(s). Total now: ${total}.`
          : "Contact refresh complete."
      );
    } catch (e) {
      console.error(e);
      alert("Contact discovery failed.");
    } finally {
      setContactingId(null);
    }
  }

  function exportToExcel() {
    // Prepare data for Excel
    const excelData = rows.map((r) => ({
      Title: r.title || "",
      URL: r.articleUrl || r.url || "",
      Type: r.type || "",
      Companies: csvFromArr(r.companies),
      Contacts: csvFromArr(r.contacts),
      Country: r.country || "",
      "Capacity (MW)": r.capacityMW || "",
      Amount: r.amount || "",
      Currency: r.currency || "",
      Notes: r.notes || "",
      Created: r.createdAt?.toDate?.().toLocaleString() || "",
    }));

    // Create worksheet
    const ws = XLSX.utils.json_to_sheet(excelData);

    // Set column widths
    ws["!cols"] = [
      { wch: 50 }, // Title
      { wch: 40 }, // URL
      { wch: 15 }, // Type
      { wch: 30 }, // Companies
      { wch: 40 }, // Contacts
      { wch: 15 }, // Country
      { wch: 12 }, // Capacity
      { wch: 15 }, // Amount
      { wch: 10 }, // Currency
      { wch: 50 }, // Notes
      { wch: 20 }, // Created
    ];

    // Create workbook
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Transactions");

    // Generate filename with current date
    const date = new Date().toISOString().split("T")[0];
    const filename = `BESS_Transactions_${date}.xlsx`;

    // Download
    XLSX.writeFile(wb, filename);
  }

  if (rows.length === 0) {
    return <div className="text-sm text-white/60">No transactions yet.</div>;
  }

  return (
    <div>
      {/* Export Button */}
      <div className="mb-4 flex justify-end">
        <button
          onClick={exportToExcel}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          Export to Excel
        </button>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-white/20">
              <th className="py-3 px-4 font-semibold text-white/90 min-w-[300px]">Title</th>
              <th className="py-3 px-4 font-semibold text-white/90 min-w-[120px]">Type</th>
              <th className="py-3 px-4 font-semibold text-white/90 min-w-[200px]">Companies</th>
              <th className="py-3 px-4 font-semibold text-white/90 min-w-[200px]">Contacts</th>
              <th className="py-3 px-4 font-semibold text-white/90 min-w-[300px]">Notes</th>
              <th className="py-3 px-4 font-semibold text-white/90 min-w-[180px]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const articleHref = r.articleUrl || r.url || "#";
              const companiesCsv = csvFromArr(r.companies);
              const contactsCsv = csvFromArr(r.contacts);

              return (
                <tr key={r.id} className="border-b border-white/10 hover:bg-white/5 transition-colors">
                  {/* Title */}
                  <td className="py-3 px-4 align-top">
                    <a
                      href={articleHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-300 hover:text-emerald-200 underline decoration-dotted break-words"
                      title={r.title || ""}
                    >
                      {r.title || "Untitled"}
                    </a>
                    {savingId === r.id && (
                      <div className="text-xs text-white/50 mt-1">Saving…</div>
                    )}
                  </td>

                  {/* Type */}
                  <td className="py-3 px-4 align-top">
                    <select
                      defaultValue={r.type || ""}
                      onChange={(e) => saveField(r.id, "type", e.target.value)}
                      className="w-full rounded-md bg-black/30 border border-white/10 px-2 py-1.5 text-sm outline-none focus:border-white/30"
                    >
                      <option value="">(pick)</option>
                      {TYPE_OPTS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* Companies */}
                  <td className="py-3 px-4 align-top">
                    <input
                      type="text"
                      defaultValue={companiesCsv}
                      placeholder="Company A, Company B"
                      onBlur={(e) => saveField(r.id, "companies", e.target.value)}
                      className="w-full rounded-md bg-black/30 border border-white/10 px-2 py-1.5 text-sm outline-none focus:border-white/30"
                    />
                  </td>

                  {/* Contacts */}
                  <td className="py-3 px-4 align-top">
                    <input
                      type="text"
                      defaultValue={contactsCsv}
                      placeholder="alice@co.com, bob@co.com"
                      onBlur={(e) => saveField(r.id, "contacts", e.target.value)}
                      className="w-full rounded-md bg-black/30 border border-white/10 px-2 py-1.5 text-sm outline-none focus:border-white/30"
                    />
                  </td>

                  {/* Notes */}
                  <td className="py-3 px-4 align-top">
                    <textarea
                      defaultValue={r.notes ?? ""}
                      onBlur={(e) => saveField(r.id, "notes", e.target.value)}
                      placeholder="Add notes..."
                      rows={2}
                      className="w-full rounded-md bg-black/30 border border-white/10 px-2 py-1.5 text-sm outline-none focus:border-white/30 resize-none"
                    />
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-4 align-top">
                    <div className="flex flex-col gap-2">
                      <button
                        onClick={() => findContacts(r.id)}
                        disabled={contactingId === r.id}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          contactingId === r.id
                            ? "bg-white/10 cursor-wait text-white/70"
                            : "bg-emerald-600 hover:bg-emerald-500 text-white"
                        }`}
                      >
                        {contactingId === r.id ? "Finding…" : "Find contacts"}
                      </button>

                      <button
                        onClick={() => removeRow(r.id)}
                        disabled={deletingId === r.id}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          deletingId === r.id
                            ? "bg-white/10 cursor-wait text-white/70"
                            : "bg-red-600/90 hover:bg-red-500 text-white"
                        }`}
                      >
                        {deletingId === r.id ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
