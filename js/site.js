/* agls.uk public pages: menu, sign-in state, forms, events, people, articles, certificate check. */
import { sb, session, role, home, esc, fmtDate } from "./auth.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const qs = new URLSearchParams(location.search);

/* menu: phone toggle, and drop-downs that open on tap */
const mb = $("#mb"), nav = $("#nav");
mb?.addEventListener("click", () => { const o = nav.classList.toggle("open"); mb.setAttribute("aria-expanded", o); });
$$("nav.main > div > button").forEach(b => b.addEventListener("click", () => {
  const d = b.parentElement, o = !d.classList.contains("open");
  $$("nav.main > div.open").forEach(x => x.classList.remove("open"));
  d.classList.toggle("open", o); b.setAttribute("aria-expanded", o);
}));
document.addEventListener("click", ev => { if (!ev.target.closest("nav.main > div")) $$("nav.main > div.open").forEach(x => x.classList.remove("open")); });
document.addEventListener("keydown", ev => { if (ev.key === "Escape") $$("nav.main > div.open").forEach(x => x.classList.remove("open")); });

/* header: "My AGLS" once signed in */
session().then(async s => {
  if (!s) return;
  const a = $("[data-signin]"); if (!a) return;
  a.textContent = "My AGLS";
  try { const r = await role(); a.href = r ? home(r) : "/login.html"; } catch { a.href = "/login.html"; }
}).catch(() => {});

/* tiny, safe text formatter for articles and bios: paragraphs, ## headings, - lists, **bold**, [links](https://…) */
export function fmt(text) {
  const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, l, u) => `<a href="${u}" rel="noopener">${l}</a>`);
  return String(text || "").trim().split(/\n{2,}/).map(block => {
    const lines = block.split("\n");
    if (/^#{2,3} /.test(block)) return `<h${block.startsWith("###") ? 3 : 2}>${inline(block.replace(/^#+ /, ""))}</h${block.startsWith("###") ? 3 : 2}>`;
    if (lines.every(l => /^\s*[-*] /.test(l))) return `<ul>${lines.map(l => `<li>${inline(l.replace(/^\s*[-*] /, ""))}</li>`).join("")}</ul>`;
    if (lines.every(l => /^\s*\d+[.)] /.test(l))) return `<ol>${lines.map(l => `<li>${inline(l.replace(/^\s*\d+[.)] /, ""))}</li>`).join("")}</ol>`;
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
const safeUrl = u => /^(https:\/\/|\/(?!\/))/.test(u || "") ? u : "";
const initials = n => String(n || "").replace(/^Dr\.?\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const avatar = (p, big) => `<div class="mono${big ? " big" : ""}" aria-hidden="true">${safeUrl(p.photo_url) ? `<img src="${esc(p.photo_url)}" alt="">` : esc(initials(p.name))}</div>`;

/* enquiry forms */
$$("form[data-enquiry]").forEach(f => {
  const about = qs.get("about");
  if (about === "course" && f.elements.message && !f.elements.message.value) f.elements.message.value = "I would like a place on the AGLS online course.";
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const out = $(".msg", f), v = n => (f.elements[n]?.value || "").trim();
    out.hidden = false;
    if (v("name").length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) { out.className = "msg err"; out.textContent = "Please add your name and a valid email address."; return; }
    const b = $("button[type=submit]", f), label = b.textContent; b.disabled = true; b.textContent = "Sending…";
    const { error } = await sb.rpc("agls_submit_enquiry", {
      p_kind: f.dataset.enquiry, p_name: v("name"), p_email: v("email"), p_phone: v("phone"), p_organisation: v("organisation"),
      p_role: v("role"), p_country: v("country"), p_message: v("message"), p_event_id: v("event") ? Number(v("event")) : null, p_trap: v("website"),
    });
    b.disabled = false; b.textContent = label;
    if (error) { out.className = "msg err"; out.textContent = /Please|several|Too long|later/.test(error.message || "") ? error.message : "Sorry, that didn't send. Please try again."; return; }
    f.reset(); out.className = "msg ok"; out.textContent = f.dataset.thanks;
  });
});

/* events */
const KIND = { provider: "AGLS Provider course", instructor: "AGLS Instructor course", online: "Online course", webinar: "Webinar", grandround: "Grand round", conference: "Conference", workshop: "Workshop", other: "Event" };
const STATUS = { open: "Places open", announced: "Announced", full: "Full · waiting list", closed: "Closed" };
const evBoxes = $$("[data-events]"), evSels = $$("select[name=event]");
if (evBoxes.length || evSels.length) {
  const { data } = await sb.from("agls_events").select("*").eq("published", true).order("starts_on", { ascending: true, nullsFirst: false });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const rows = (data || []).filter(r => !r.starts_on || new Date((r.ends_on || r.starts_on) + "T23:59:59") >= today);
  evSels.forEach(sel => {
    sel.innerHTML = `<option value="">Any future event</option>` + rows.filter(r => r.status === "open" || r.status === "announced")
      .map(r => `<option value="${r.id}">${esc(r.title)}${r.starts_on ? " · " + esc(fmtDate(r.starts_on)) : ""}</option>`).join("");
    const want = qs.get("event"); if (want) sel.value = want;
  });
  evBoxes.forEach(box => {
    const list = rows.slice(0, Number(box.dataset.limit) || 99);
    if (!list.length && box.hasAttribute("data-hide-empty")) { box.closest("section")?.setAttribute("hidden", ""); return; }
    box.closest("[data-section-if]")?.removeAttribute("hidden");
    if (!list.length) { box.innerHTML = `<article class="card"><h3>Dates to be announced</h3><p>No dates are published yet. <a href="/news.html#register">Register your interest</a> and we'll email you when places open.</p></article>`; return; }
    box.innerHTML = list.map(r => `<article class="card"><span class="tag${r.status === "closed" || r.status === "full" ? " grey" : ""}">${esc(STATUS[r.status] || "Announced")}</span>
      <h3>${esc(r.title)}</h3><p class="note">${esc(KIND[r.kind] || "Event")}${r.mode ? " · " + esc(r.mode) : ""}</p>
      <p><b>${r.starts_on ? esc(fmtDate(r.starts_on)) + (r.ends_on && r.ends_on !== r.starts_on ? " – " + esc(fmtDate(r.ends_on)) : "") : "Date to be confirmed"}</b>${r.city ? `<br>${esc(r.venue ? r.venue + ", " : "")}${esc(r.city)}` : ""}</p>
      ${r.summary ? `<p>${esc(r.summary)}</p>` : ""}
      ${r.status === "open" || r.status === "announced" ? `<a class="btn small teal" href="/news.html?event=${r.id}#register">Request a place</a>` : ""}</article>`).join("");
  });
}

/* posts lists */
const KINDS = { news: "News", article: "Article", publication: "Publication", resource: "Resource", topic: "Topic" };
const postLink = p => p.kind === "resource" && safeUrl(p.link_url) && !p.body ? p.link_url : `/article.html?s=${encodeURIComponent(p.slug)}`;
for (const box of $$("[data-posts]")) {
  const load = async () => {
    let q = sb.from("agls_posts").select("slug,kind,section,topic,title,summary,author,published_on,link_url,body").eq("published", true);
    const kinds = ($(box.dataset.kindsel || "#none")?.value || box.dataset.kind || "").split(",").filter(Boolean);
    if (kinds.length) q = q.in("kind", kinds);
    if (box.dataset.section) q = q.eq("section", box.dataset.section);
    if (box.dataset.topic) q = q.eq("topic", box.dataset.topic);
    const term = ($(box.dataset.search || "#none")?.value || "").trim().replace(/[%,()]/g, " ");
    if (term) q = q.or(`title.ilike.%${term}%,summary.ilike.%${term}%`);
    const { data } = await q.order("published_on", { ascending: false, nullsFirst: false }).limit(Number(box.dataset.limit) || 60);
    if (!data?.length) { box.innerHTML = `<p class="empty card">${esc(term ? "Nothing matches that search." : box.dataset.empty || "Nothing here yet.")}</p>`; return; }
    box.innerHTML = data.map(p => `<a class="list-item" href="${esc(postLink(p))}"><span class="pill">${esc(KINDS[p.kind] || "")}</span>
      <h3 style="margin-top:8px">${esc(p.title)}</h3>${p.summary ? `<p>${esc(p.summary)}</p>` : ""}
      <p class="note" style="margin-top:6px">${[p.author, p.published_on && fmtDate(p.published_on)].filter(Boolean).map(esc).join(" · ")}</p></a>`).join("");
  };
  load();
  let t; $(box.dataset.search || "#none")?.addEventListener("input", () => { clearTimeout(t); t = setTimeout(load, 250); });
  $(box.dataset.kindsel || "#none")?.addEventListener("change", load);
}

/* article page */
const art = $("#article");
if (art) {
  const s = qs.get("s") || "";
  const { data: p } = await sb.from("agls_posts").select("*").eq("slug", s).eq("published", true).maybeSingle();
  if (!p) { art.innerHTML = `<section class="phead band"><div class="in"><h1>Article not found</h1><p>It may have been moved or withdrawn.</p></div></section><section class="band"><div class="in"><a class="btn teal" href="/publications.html">All publications</a></div></section>`; }
  else {
    document.title = `${p.title} · AGLS`;
    const meta = [p.author && `Author: ${p.author}`, p.reviewer && `Clinical reviewer: ${p.reviewer}`, p.published_on && `Published ${fmtDate(p.published_on)}`, p.review_on && `Review due ${fmtDate(p.review_on)}`].filter(Boolean);
    art.innerHTML = `<section class="phead band"><div class="in"><p class="crumb"><a href="/publications.html">${esc(KINDS[p.kind] || "Article")}</a></p><h1>${esc(p.title)}</h1>${p.summary ? `<p>${esc(p.summary)}</p>` : ""}
      <div class="meta">${meta.map(m => `<span>${esc(m)}</span>`).join("")}</div></div></section>
      <section class="band"><div class="in"><article class="prose">${safeUrl(p.image_url) ? `<img src="${esc(p.image_url)}" alt="" style="border-radius:18px;margin-bottom:24px">` : ""}${fmt(p.body)}
      ${safeUrl(p.link_url) ? `<p><a class="btn teal" href="${esc(p.link_url)}" rel="noopener">Open the resource</a></p>` : ""}
      ${p.refs ? `<div class="refs"><b>References</b>\n${esc(p.refs)}</div>` : ""}
      ${["clinical", "specialist", "families"].includes(p.section) ? `<p class="notice" style="margin-top:28px">This is educational information, not individual medical advice.</p>` : ""}</article></div></section>`;
  }
}

/* people */
const peopleBoxes = $$("[data-people]"), personBox = $("#person");
if (peopleBoxes.length || personBox) {
  const { data: people } = await sb.from("agls_people").select("*").eq("published", true).order("sort");
  peopleBoxes.forEach(box => {
    const key = box.dataset.people;
    const inPlace = (people || []).filter(p => p.places && p.places[key] != null).sort((a, b) => a.places[key] - b.places[key]);
    const list = inPlace.length ? inPlace : (people || []).filter(p => p.grp === key);
    const h = box.previousElementSibling;
    if (h && h.tagName === "H2") h.hidden = !list.length && !box.dataset.empty;
    if (!list.length) { box.innerHTML = box.dataset.empty ? `<p class="empty">${esc(box.dataset.empty)}</p>` : ""; return; }
    box.innerHTML = box.dataset.style === "chips"
      ? list.map(p => `<a href="/person.html?p=${encodeURIComponent(p.slug)}">${esc(p.name)}</a>`).join("")
      : list.map(p => `<a class="person" href="/person.html?p=${encodeURIComponent(p.slug)}">${avatar(p)}<div><h3>${esc(p.name)}</h3><p>${esc(p.title || (p.grp === "contributor" ? "Contributor" : ""))}</p>${p.bio ? "" : `<p>Profile coming soon</p>`}</div></a>`).join("");
  });
  if (personBox) {
    const p = (people || []).find(x => x.slug === qs.get("p"));
    if (!p) personBox.innerHTML = `<section class="phead band"><div class="in"><h1>Profile not found</h1></div></section><section class="band"><div class="in"><a class="btn teal" href="/leadership.html">Leadership and subject experts</a></div></section>`;
    else {
      document.title = `${p.name} · AGLS`;
      const sec = (h, t) => t ? `<h2>${h}</h2>${fmt(t)}` : "";
      personBox.innerHTML = `<section class="phead band"><div class="in" style="display:flex;gap:28px;align-items:center;flex-wrap:wrap">${avatar(p, true)}<div><p class="crumb"><a href="/leadership.html">Leadership and subject experts</a></p><h1 style="margin:0">${esc(p.name)}</h1>${p.title ? `<p style="margin-top:8px">${esc(p.title)}</p>` : ""}${p.qualifications ? `<p class="meta">${esc(p.qualifications)}</p>` : ""}</div></div></section>
        <section class="band"><div class="in prose">${p.bio || p.interests || p.publications || p.teaching ? sec("About", p.bio) + sec("Clinical and academic interests", p.interests) + sec("Research and publications", p.publications) + sec("Teaching and professional contributions", p.teaching) : `<p class="empty card">This profile will be published once it has been approved.</p>`}</div></section>`;
    }
  }
}

/* certificate check */
const vf = $("#verify");
if (vf) {
  const out = $("#verify-out");
  const check = async code => {
    out.hidden = false; out.className = "msg info"; out.textContent = "Checking…";
    const { data, error } = await sb.rpc("agls_verify_certificate", { p_code: code });
    if (error) { out.className = "msg err"; out.textContent = "We couldn't check that just now. Please try again."; return; }
    if (!data) { out.className = "msg err"; out.innerHTML = `No AGLS certificate has the number <b>${esc(code)}</b>. Check it was typed exactly as printed.`; return; }
    out.className = "msg ok"; out.innerHTML = `<b>Valid.</b> Certificate <b>${esc(data.code)}</b> was issued to <b>${esc(data.name)}</b>${data.institution ? ` (${esc(data.institution)})` : ""} on ${esc(fmtDate(data.issued_at))} for completing the AGLS online course: Advanced Geriatric Life Support.`;
  };
  vf.addEventListener("submit", ev => { ev.preventDefault(); const c = vf.elements.code.value.trim(); if (c) check(c); });
  const c = qs.get("code"); if (c) { vf.elements.code.value = c; check(c); }
}

// Draw the line icons as they come into view
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const boxes = document.querySelectorAll('.door, .pillar');
  if (!boxes.length) return;
  boxes.forEach(b => b.querySelectorAll('svg *').forEach(el => el.setAttribute('pathLength', '1')));
  document.documentElement.classList.add('js-motion');
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }), { threshold: .35 });
  boxes.forEach(b => io.observe(b));
})();
