import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { XMLParser } from "npm:fast-xml-parser@4.5.0";

// Ordu yerel haber kaynaklarının RSS/Atom akışlarını okuyup news_articles tablosuna yazar.
// Gövde (isteğe bağlı): { force?: boolean, all?: boolean, source?: string }
//  force: son 5 dk içinde çekilmiş kaynakları da yeniden çek
//  all:   pasif (henüz doğrulanmamış) kaynakları da dene

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  cdataPropName: "#cdata",
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
});

const UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36 OrduHaber/1.0";

const CATEGORY_MAP: [RegExp, string][] = [
  [/asay[iı]ş|polis|jandarma|kaza|cinayet|yang[iı]n|adliye|g[uü]venlik/i, "Asayiş"],
  [/spor|futbol|basketbol|voleybol|52 ?orduspor|lig/i, "Spor"],
  [/ekonomi|esnaf|t[iı]caret|f[iı]nd[iı]k|tar[iı]m|borsa|i[sş] d[uü]nyas/i, "Ekonomi"],
  [/siyaset|politika|se[cç]im|belediye meclis/i, "Siyaset"],
  [/e[gğ]itim|okul|[uü]niversite/i, "Eğitim"],
  [/sa[gğ]l[iı]k|hastane/i, "Sağlık"],
  [/k[uü]lt[uü]r|sanat|etkinlik|magazin|cemiyet|ya[sş]am|seyahat|turizm/i, "Kültür-Sanat"],
  [/vefat|taziye|[oö]l[uü]m ilan/i, "Vefat"],
];

function normCategory(raw: string | undefined): string {
  if (!raw) return "Gündem";
  for (const [re, label] of CATEGORY_MAP) if (re.test(raw)) return label;
  return "Gündem";
}

function txt(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return txt(v[0]);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return txt(o["#cdata"] ?? o["#text"] ?? o["@href"] ?? "");
  }
  return "";
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", ndash: "–", mdash: "—" };
function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}

function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<br\s*\/?>(\s*)/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function absUrl(u: string, base: string): string | null {
  if (!u) return null;
  try {
    const url = new URL(decodeEntities(u.trim()), base);
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function pickImage(item: Record<string, unknown>, html: string, base: string): string | null {
  const cands: string[] = [];
  const push = (v: unknown) => {
    for (const x of Array.isArray(v) ? v : [v]) {
      if (x && typeof x === "object") {
        const o = x as Record<string, unknown>;
        const u = (o["@url"] ?? o["@href"] ?? o["#text"]) as string | undefined;
        const type = (o["@type"] ?? o["@medium"] ?? "") as string;
        if (u && (!type || /image/i.test(type))) cands.push(u);
      } else if (typeof x === "string") cands.push(x);
    }
  };
  push(item["enclosure"]);
  push(item["media:content"]);
  push(item["media:thumbnail"]);
  const group = item["media:group"] as Record<string, unknown> | undefined;
  if (group) { push(group["media:content"]); push(group["media:thumbnail"]); }
  push(item["image"]);
  push(item["ipimage"]);
  const m = html.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
  if (m) cands.push(m[1]);
  for (const c of cands) {
    const u = absUrl(c, base);
    if (u && !/\.(gif|svg)(\?|$)/i.test(u)) return u;
  }
  return null;
}

function parseDate(s: string): string {
  if (s) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      // Gelecek tarihli kayıtları şimdiye çek
      return (d.getTime() > Date.now() + 5 * 60_000 ? new Date() : d).toISOString();
    }
  }
  return new Date().toISOString();
}

async function fetchText(url: string): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
      redirect: "follow",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    const head = new TextDecoder("latin1").decode(buf.slice(0, 300));
    const ct = res.headers.get("content-type") ?? "";
    let charset = (ct.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/encoding=["']([\w-]+)["']/i)?.[1] ?? "utf-8").toLowerCase();
    if (charset === "iso-8859-9" || charset === "windows-1254") charset = "windows-1254";
    try { return new TextDecoder(charset).decode(buf); } catch { return new TextDecoder("utf-8").decode(buf); }
  } finally {
    clearTimeout(t);
  }
}

type Row = {
  source_id: string; guid: string; title: string; summary: string | null; content: string | null;
  link: string; image_url: string | null; category: string; author: string | null; published_at: string;
};

function parseFeed(xml: string, sourceId: string, base: string): Row[] {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error("RSS değil");
  const doc = parser.parse(xml);
  const channel = doc?.rss?.channel ?? doc?.["rdf:RDF"];
  const raw = channel?.item ?? doc?.["rdf:RDF"]?.item ?? doc?.feed?.entry ?? [];
  const items: Record<string, unknown>[] = Array.isArray(raw) ? raw : [raw];
  const rows: Row[] = [];
  for (const it of items.slice(0, 40)) {
    const title = stripHtml(txt(it.title));
    let link = txt(it.link);
    if (Array.isArray(it.link)) {
      const alt = (it.link as Record<string, string>[]).find((l) => !l["@rel"] || l["@rel"] === "alternate");
      link = alt?.["@href"] ?? link;
    }
    const linkAbs = absUrl(link, base);
    if (!title || !linkAbs) continue;
    const html = txt(it["content:encoded"]) || txt(it.content) || txt(it.description) || txt(it.summary);
    const descHtml = txt(it.description) || txt(it.summary) || html;
    let summary = stripHtml(descHtml);
    if (summary.length > 400) summary = summary.slice(0, 397).trimEnd() + "…";
    const body = stripHtml(html);
    const cats = Array.isArray(it.category) ? it.category.map(txt).join(" ") : txt(it.category);
    rows.push({
      source_id: sourceId,
      guid: (txt(it.guid) || txt(it.id) || linkAbs).slice(0, 500),
      title: title.slice(0, 300),
      summary: summary || null,
      content: body.length > summary.replace(/…$/, "").length + 40 ? body.slice(0, 20000) : null,
      link: linkAbs,
      image_url: pickImage(it, html, base),
      category: normCategory(`${cats} ${linkAbs}`),
      author: stripHtml(txt(it["dc:creator"]) || txt((it.author as Record<string, unknown>)?.name) || txt(it.author)) || null,
      published_at: parseDate(txt(it.pubDate) || txt(it["dc:date"]) || txt(it.published) || txt(it.updated)),
    });
  }
  // Aynı guid iki kez gelirse tekilleştir
  return [...new Map(rows.map((r) => [r.guid, r])).values()];
}

Deno.serve(async (req) => {
  let body: { force?: boolean; all?: boolean; source?: string } = {};
  try { body = await req.json(); } catch { /* boş gövde */ }

  // force / all / source yalnızca yöneticiye açık; diğer çağrılar normal (5 dk sınırlı) güncellemedir
  if (body.force || body.all || body.source) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await supabase.auth.getUser(token);
    const { data: adm } = u?.user
      ? await supabase.from("news_admins").select("user_id").eq("user_id", u.user.id).maybeSingle()
      : { data: null };
    if (!adm) return Response.json({ error: "Bu işlem için yönetici girişi gerekir" }, { status: 403 });
  }

  let q = supabase.from("news_sources").select("id, feed_url, site_url, last_fetched_at, is_active");
  if (body.source) q = q.eq("id", body.source);
  else if (!body.all) q = q.eq("is_active", true);
  const { data: sources, error } = await q;
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const fresh = Date.now() - 5 * 60_000;
  const todo = (sources ?? []).filter((s) => body.force || !s.last_fetched_at || new Date(s.last_fetched_at).getTime() < fresh);

  const results = await Promise.all(todo.map(async (s) => {
    const now = new Date().toISOString();
    try {
      const xml = await fetchText(s.feed_url);
      const rows = parseFeed(xml, s.id, s.site_url);
      if (rows.length) {
        const { error: upErr } = await supabase.from("news_articles").upsert(rows, { onConflict: "source_id,guid", ignoreDuplicates: false });
        if (upErr) throw new Error(upErr.message);
      }
      await supabase.from("news_sources").update({ last_fetched_at: now, last_ok_at: rows.length ? now : undefined, last_error: rows.length ? null : "Akışta haber yok" }).eq("id", s.id);
      return { id: s.id, ok: rows.length > 0, count: rows.length, withImage: rows.filter((r) => r.image_url).length };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await supabase.from("news_sources").update({ last_fetched_at: now, last_error: msg.slice(0, 300) }).eq("id", s.id);
      return { id: s.id, ok: false, error: msg };
    }
  }));

  // 45 günden eski haberleri temizle
  await supabase.from("news_articles").delete().lt("published_at", new Date(Date.now() - 45 * 86400_000).toISOString());

  return Response.json({ refreshed: results.length, skipped: (sources?.length ?? 0) - todo.length, results });
});
