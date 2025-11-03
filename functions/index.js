/* functions/index.js */
import * as functions from "firebase-functions/v1";
import admin from "firebase-admin";
import Parser from "rss-parser";
import cors from "cors";
import * as cheerio from "cheerio";
import { getOpenAI } from "./lib/openaiClient.js";

admin.initializeApp();
const db = admin.firestore();
const corsHandler = cors({ origin: true });
const parser = new Parser();

/* ----------------------------- JSON helpers ----------------------------- */
function parseJsonSafe(text) {
  if (!text) return null;
  let t = String(text).trim();
  // strip ```json fences if present
  t = t.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  const s = t.indexOf("{");
  const e = t.lastIndexOf("}");
  if (s === -1 || e === -1 || e <= s) return null;
  try {
    return JSON.parse(t.slice(s, e + 1));
  } catch {
    return null;
  }
}

/* --------------------------- scraping helpers --------------------------- */
async function getScrapeWindow() {
  const ref = db.doc("settings/scrape");
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({ lastScrapeAt: null, defaultLookbackDays: 30 });
  }
  const data = snap.data() || {};
  if (data.lastScrapeAt) return { since: data.lastScrapeAt.toDate() };
  const days = data.defaultLookbackDays ?? 30;
  return { since: new Date(Date.now() - days * 86400000) };
}

async function tryParse(url) {
  const base = url.replace(/\/$/, "");
  const candidates = [url, base + "/feed", base + "/rss"];
  for (const u of candidates) {
    try {
      return await parser.parseURL(u);
    } catch {}
  }
  return null;
}

async function fetchRssFeed(url, sinceDate) {
  try {
    const feed = await tryParse(url);
    if (!feed) {
      console.warn("[RSS] Not an RSS feed:", url);
      return [];
    }
    const out = [];
    for (const i of feed.items || []) {
      const publishedAt = i.isoDate
        ? new Date(i.isoDate)
        : i.pubDate
        ? new Date(i.pubDate)
        : new Date();
      if (sinceDate && publishedAt < sinceDate) continue;
      out.push({
        url: i.link,
        title: i.title || "",
        summary: i.contentSnippet || i.content || "",
        publishedAt,
      });
    }
    return out;
  } catch (e) {
    console.error("[RSS] parse error for", url, e);
    return [];
  }
}

/* --------------------------- OpenAI enrichment -------------------------- */
async function enrichArticle({ title, summary, url }) {
  const client = getOpenAI();
  if (!client) return null;

  const prompt = `You are extracting finance details from news articles about utility-scale battery energy storage (BESS).
Return STRICT JSON (no preface), with this exact shape:

{
 "type": "Offtake" | "Finance" | "Acquisition" | null,
 "country": string | null,
 "amount": number | null,
 "currency": "USD" | "GBP" | "EUR" | "AUD" | "CAD" | "JPY" | "CNY" | "INR" | null,
 "capacityMW": number | null,
 "companies": string[],
 "people": [
   {"name": string, "role": string | null, "company": string | null, "email": string | null}
 ],
 "notes": string
}

Only infer from the provided text; do not hallucinate emails.

TITLE: ${title}
SUMMARY: ${summary}
URL: ${url}`;

  try {
    const r = await client.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 700,
    });
    const raw = r.choices?.[0]?.message?.content || "";
    return parseJsonSafe(raw) ?? null;
  } catch (e) {
    console.error("enrichArticle error:", e);
    return null;
  }
}

/* --------------------- PUBLIC CONTACTS (article/company) ---------------- */
const GENERIC_EMAIL_PREFIXES = [
  "info", "contact", "press", "media", "hello", "support",
  "office", "pr", "comms",
];
const CONTACT_PATHS = [
  "/contact", "/contacts", "/contact-us",
  "/about/contact", "/company/contact",
  "/media", "/press", "/pressroom", "/newsroom",
];

function isGenericEmail(email) {
  try {
    const local = email.split("@")[0].toLowerCase();
    return GENERIC_EMAIL_PREFIXES.some(
      (p) => local === p || local.startsWith(p + "+")
    );
  } catch {
    return false;
  }
}
function dedupeByEmail(list) {
  const seen = new Set();
  return list.filter((c) => {
    const key = (c.email || "").toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function originOf(u) {
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
}

async function extractContactsFromPage(url) {
  try {
    const resp = await fetch(url, { redirect: "follow" });
    if (!resp.ok) return [];
    const html = await resp.text();
    const $ = cheerio.load(html);

    const contacts = [];

    $('a[href^="mailto:"]').each((_, el) => {
      const href = ($(el).attr("href") || "").replace(/^mailto:/i, "");
      const email = href.split("?")[0].trim();
      if (!email) return;
      const label = ($(el).text() || $(el).parent().text() || "").trim();
      contacts.push({
        email,
        name: label && label.length <= 100 ? label : null,
        role: null,
        company: null,
        generic: isGenericEmail(email),
        source: "mailto",
        page: url,
      });
    });

    const raw = html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    raw.forEach((email) => {
      contacts.push({
        email: email.trim(),
        name: null,
        role: null,
        company: null,
        generic: isGenericEmail(email),
        source: "text",
        page: url,
      });
    });

    return dedupeByEmail(contacts);
  } catch (e) {
    console.warn("extractContactsFromPage failed:", url, e.message);
    return [];
  }
}

async function discoverCompanyOrigins(articleUrl) {
  try {
    const resp = await fetch(articleUrl, { redirect: "follow" });
    if (!resp.ok) return [];
    const html = await resp.text();
    const $ = cheerio.load(html);

    const articleOrigin = originOf(articleUrl);
    const domains = new Set();

    $("a[href]").each((_, el) => {
      const href = $(el).attr("href") || "";
      if (!/^https?:\/\//i.test(href)) return;
      const o = originOf(href);
      if (!o || o === articleOrigin) return;
      if (
        /twitter|x\.com|facebook|linkedin|youtube|instagram|cdn|google|apple|microsoft/i.test(o)
      ) return;
      domains.add(o);
    });

    return Array.from(domains).slice(0, 4);
  } catch {
    return [];
  }
}

async function crawlContactLikePages(origin) {
  const results = [];
  for (const path of CONTACT_PATHS) {
    const url = origin + path;
    const found = await extractContactsFromPage(url);
    if (found.length)
      results.push(...found.map((x) => ({ ...x, source: x.source || "contact-page" })));
  }
  return results;
}

async function gatherPublicContacts(articleUrl) {
  const fromArticle = await extractContactsFromPage(articleUrl);
  const companyOrigins = await discoverCompanyOrigins(articleUrl);

  let fromCompany = [];
  for (const o of companyOrigins) {
    const chunk = await crawlContactLikePages(o);
    if (chunk.length) fromCompany.push(...chunk);
  }

  return dedupeByEmail([...fromArticle, ...fromCompany]);
}

/* ---------- Find company website from name ---------- */
async function isRelevantEnergyCompany(url, companyName) {
  // Check if the website content is relevant to energy/battery/finance
  try {
    const resp = await fetch(url, { 
      redirect: "follow", 
      signal: AbortSignal.timeout(5000) 
    });
    if (!resp.ok) return false;
    
    const html = await resp.text();
    const text = html.toLowerCase();
    
    // Relevant keywords for BESS industry
    const keywords = [
      'energy', 'battery', 'batteries', 'storage', 'bess', 'power',
      'renewable', 'solar', 'grid', 'utility', 'electricity',
      'finance', 'investment', 'capital', 'fund', 'pension'
    ];
    
    // Company name should appear on the page
    const nameWords = companyName.toLowerCase().split(/\s+/);
    const hasCompanyName = nameWords.some(word => 
      word.length > 3 && text.includes(word)
    );
    
    // Check for industry keywords
    const keywordCount = keywords.filter(kw => text.includes(kw)).length;
    
    // Valid if: company name appears AND at least 2 industry keywords found
    return hasCompanyName && keywordCount >= 2;
  } catch (err) {
    return false;
  }
}

async function findCompanyWebsite(companyName) {
  // Clean company name: remove "Inc", "Ltd", "Corp", etc. but keep "Energy", "Power" for relevance check
  const cleanForDomain = companyName
    .toLowerCase()
    .replace(/\b(inc|ltd|llc|corp|corporation|limited|plc|gmbh)\b\.?/gi, "")
    .trim();
  
  // Try common domain patterns
  const slugs = [
    cleanForDomain.replace(/\s+/g, ""),           // "Global Power" -> "globalpower"
    cleanForDomain.replace(/\s+/g, "-"),          // "Global Power" -> "global-power"
    cleanForDomain.split(/\s+/)[0],               // "Global Power" -> "global"
    cleanForDomain.replace(/\s+/g, "") + "systems", // "Global Power" -> "globalpowersystems"
    cleanForDomain.replace(/\s+/g, "") + "group",   // "Global Power" -> "globalpowergroup"
  ];
  
  const tlds = [".com", ".co.uk", ".io", ".net", ".org", ".eu"];
  
  for (const slug of slugs) {
    for (const tld of tlds) {
      const domain = `https://${slug}${tld}`;
      try {
        const resp = await fetch(domain, { 
          redirect: "follow", 
          signal: AbortSignal.timeout(5000) 
        });
        if (resp.ok) {
          // Verify this is actually the right company
          const isRelevant = await isRelevantEnergyCompany(domain, companyName);
          if (isRelevant) {
            console.log(`✓ Found relevant website for ${companyName}: ${domain}`);
            return domain;
          } else {
            console.log(`✗ ${domain} exists but doesn't match ${companyName} or industry`);
          }
        }
      } catch (err) {
        // Timeout or network error, continue trying
      }
    }
  }
  
  console.warn(`✗ Could not find relevant website for: ${companyName}`);
  return null;
}

/* ---------------- HTTP: manual update (CORS + force) ------------------- */
export const scrapeUpdate = functions
  .region("europe-west2")
  .runWith({ secrets: ["OPENAI_API_KEY"], timeoutSeconds: 540, memory: "1GB" })
  .https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
      try {
        const force = req.query?.force === "1" || req.query?.force === "true";
        let since;
        if (force) since = new Date(Date.now() - 30 * 86400000);
        else since = (await getScrapeWindow()).since;

        const hasArticles = !(await db.collection("articles").limit(1).get()).empty;
        if (!hasArticles) since = new Date(Date.now() - 30 * 86400000);

        const sourcesSnap = await db
          .collection("sources")
          .where("enabled", "==", true)
          .get();

        const toProcess = [];
        for (const s of sourcesSnap.docs) {
          const { url, type = "rss" } = s.data();
          if (!url) continue;
          try {
            if (type === "rss") {
              const items = await fetchRssFeed(url, since);
              items.forEach((a) => toProcess.push({ ...a, sourceId: s.id }));
            }
          } catch (e) {
            console.error("source failed:", url, e);
          }
        }

        let added = 0, enriched = 0, backfilled = 0;

        for (const a of toProcess) {
          const existing = await db.collection("articles").where("url", "==", a.url).limit(1).get();
          if (existing.empty) {
            const ref = await db.collection("articles").add({
              ...a,
              createdAt: admin.firestore.FieldValue.serverTimestamp(),
              publishedAt: admin.firestore.Timestamp.fromDate(a.publishedAt),
            });
            added++;
            const enr = await enrichArticle(a);
            if (enr) {
              await ref.set({ enrichment: enr }, { merge: true });
              enriched++;
            }
          } else {
            const ref = existing.docs[0].ref;
            const data = existing.docs[0].data();
            if (!data.enrichment) {
              const enr = await enrichArticle(a);
              if (enr) {
                await ref.set({ enrichment: enr }, { merge: true });
                backfilled++;
              }
            }
          }
        }

        await db.doc("settings/scrape").set(
          { lastScrapeAt: admin.firestore.FieldValue.serverTimestamp() },
          { merge: true }
        );

        res.status(200).json({
          since: since.toISOString(),
          added, enriched, backfilled,
          sourcesChecked: sourcesSnap.size,
        });
      } catch (e) {
        console.error(e);
        res.status(500).json({ error: String(e) });
      }
    });
  });

/* --------------- Callable: add transaction from article --------------- */
export const createTransactionFromArticle = functions
  .region("europe-west2")
  .runWith({ secrets: ["OPENAI_API_KEY"], timeoutSeconds: 300, memory: "1GB" })
  .https.onCall(async (data, context) => {
    if (!context.auth)
      throw new functions.https.HttpsError("unauthenticated", "Sign in required");

    const { articleId } = data;
    const snap = await db.collection("articles").doc(articleId).get();
    if (!snap.exists)
      throw new functions.https.HttpsError("not-found", "Article not found");

    const a = snap.data();
    let enr = typeof a.enrichment === "string" ? JSON.parse(a.enrichment) : a.enrichment;
    if (!enr) {
      enr = (await enrichArticle(a)) || {};
      await snap.ref.set({ enrichment: enr }, { merge: true });
    }

    const contactEmails = Array.isArray(enr?.people)
      ? enr.people.map((p) => p?.email).filter(Boolean)
      : [];

    const tx = {
      articleId,
      articleUrl: a.url || null,
      title: a.title || "",
      type: enr?.type ?? null,
      country: enr?.country ?? null,
      amount: enr?.amount ?? null,
      currency: enr?.currency ?? null,
      capacityMW: enr?.capacityMW ?? null,
      companies: Array.isArray(enr?.companies) ? enr.companies : [],
      people: Array.isArray(enr?.people) ? enr.people : [],
      contacts: contactEmails,
      notes: enr?.notes ?? "",
      createdBy: context.auth.uid,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    const ref = await db.collection("transactions").add(tx);
    return { id: ref.id };
  });

/* ---------------- Find/refresh PUBLIC contacts for a transaction ------- */
export const refreshContactsForTransaction = functions
  .region("europe-west2")
  .runWith({ timeoutSeconds: 540, memory: "1GB" })
  .https.onCall(async (data) => {
    const { id } = data;
    if (!id)
      throw new functions.https.HttpsError("invalid-argument", "id required");

    const ref = db.collection("transactions").doc(id);
    const snap = await ref.get();
    if (!snap.exists)
      throw new functions.https.HttpsError("not-found", "Transaction not found");

    const tx = snap.data();
    
    // Get company names from transaction
    const companies = Array.isArray(tx.companies) ? tx.companies : [];
    let allContacts = [];

    // STRATEGY 1: Try to find company websites by name
    if (companies.length > 0) {
      console.log(`Searching for contacts from ${companies.length} companies:`, companies);
      
      for (const companyName of companies) {
        const website = await findCompanyWebsite(companyName);
        if (website) {
          const contacts = await crawlContactLikePages(website);
          if (contacts.length) {
            console.log(`Found ${contacts.length} contacts for ${companyName}`);
            allContacts.push(...contacts.map(c => ({ ...c, company: companyName })));
          }
        }
      }
    }

    // STRATEGY 2: Fallback to article scraping if we didn't find enough contacts
    if (allContacts.length === 0 && tx?.articleUrl) {
      console.log("No contacts found via company names, falling back to article scraping");
      const articleContacts = await gatherPublicContacts(tx.articleUrl);
      if (articleContacts.length) {
        console.log(`Found ${articleContacts.length} contacts from article`);
        allContacts.push(...articleContacts);
      }
    }

    const fresh = dedupeByEmail(allContacts);
    const existing = Array.isArray(tx.contacts) ? tx.contacts : [];
    const existingEmails = new Set(
      existing
        .map((e) => (typeof e === "string" ? e : e?.email))
        .filter(Boolean)
        .map((s) => s.toLowerCase())
    );

    const newEmails = [];
    for (const c of fresh) {
      const em = (c.email || "").toLowerCase();
      if (em && !existingEmails.has(em)) {
        newEmails.push(em);
        existingEmails.add(em);
      }
    }

    const merged = Array.from(existingEmails);
    await ref.set(
      {
        contacts: merged,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    
    return { 
      added: newEmails.length, 
      total: merged.length,
      companiesSearched: companies.length,
      method: allContacts.length > 0 ? (companies.length > 0 ? "company-names" : "article-fallback") : "none"
    };
  });

/* ---------------------- Callable: update & delete ---------------------- */
export const updateTransaction = functions
  .region("europe-west2")
  .https.onCall(async (data, context) => {
    if (!context.auth)
      throw new functions.https.HttpsError("unauthenticated", "Sign in required");
    const { id, patch } = data;
    if (!id || typeof patch !== "object")
      throw new functions.https.HttpsError("invalid-argument", "id + patch required");
    patch.updatedAt = admin.firestore.FieldValue.serverTimestamp();
    await db.collection("transactions").doc(id).set(patch, { merge: true });
    return { ok: true };
  });

export const deleteTransaction = functions
  .region("europe-west2")
  .https.onCall(async (data, context) => {
    if (!context.auth)
      throw new functions.https.HttpsError("unauthenticated", "Sign in required");
    const { id } = data;
    if (!id)
      throw new functions.https.HttpsError("invalid-argument", "id required");
    await db.collection("transactions").doc(id).delete();
    return { ok: true };
  });