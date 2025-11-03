import { useState } from "react";
import { signIn, signUp } from "../firebase";

export default function AuthPanel() {
  const [mode, setMode] = useState("signin"); // 'signin' | 'signup'
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!email || !pw) return alert("Enter email & password");
    setBusy(true);
    try {
      if (mode === "signin") await signIn(email, pw);
      else await signUp(email, pw);
    } catch (e) {
      console.error(e);
      alert(e.message || "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4">
      <div className="flex items-center justify-between">
        <div className="font-semibold">
          {mode === "signin" ? "Sign in" : "Create an account"}
        </div>
        <button
          type="button"
          className="text-xs underline decoration-dotted"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? "Need an account?" : "Have an account?"}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <input
          type="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-md bg-black/30 border border-white/10 px-3 py-2 text-sm outline-none focus:border-white/20"
        />
        <input
          type="password"
          placeholder="Password (min 6 chars)"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          className="w-full rounded-md bg-black/30 border border-white/10 px-3 py-2 text-sm outline-none focus:border-white/20"
        />
        <button
          disabled={busy}
          className={`px-3 py-2 rounded-md text-sm ${
            busy ? "bg-white/10 cursor-wait" : "bg-emerald-600 hover:bg-emerald-500"
          }`}
        >
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Sign up"}
        </button>
      </form>
    </div>
  );
}
