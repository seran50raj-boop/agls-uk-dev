/* Admin editor: messages, articles and news, people, events, faculty and admins. */
import { sb, guard, esc, fmtDate } from "./auth.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const me = await guard(["admin"]);
const panel = $("#panel"), dlg = $("#dlg");
const opt = (list, v) => list.map(([k, l]) => `<option value="${esc(k)}"${String(v ?? "") === k ? " selected" : ""}>${esc(l)}</option>`).join("");
const slugify = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

const SECTIONS = [["", "None"], ["clinical", "Clinical geriatric medicine"], ["specialist", "Specialist disciplines"], ["education", "Education"], ["research", "Research"], ["families", "Older people and families"], ["advocacy", "Advocacy"], ["news", "News"]];
const POST_KINDS = [["news", "News"], ["article", "Article"], ["publication", "Publication"], ["resource", "Resource (file or link)"], ["topic", "Topic page text"]];
const PLACES = [["directors", "Course Directors"], ["technical", "Technical Director"], ["simulation", "Simulation subject experts"], ["geriatric", "Geriatric Medicine experts"], ["emergency", "Emergency Medicine experts"], ["ethics", "Ethics in the Elderly"], ["techcontrib", "Technical contributors"]];
const GROUPS = [["leadership", "Leadership"], ["contributor", "Subject expert or contributor"], ["faculty", "Faculty"], ["team", "Technical team"]];
const EV_KINDS = [["provider", "AGLS Provider course"], ["instructor", "AGLS Instructor course"], ["online", "Online course"], ["webinar", "Webinar"], ["grandround", "Grand round"], ["conference", "Conference"], ["workshop", "Workshop"], ["other", "Other event"]];
const EV_STATUS = [["announced", "Announced"], ["open", "Places open"], ["full", "Full · waiting list"], ["closed", "Closed"]];
const ENQ_STATUS = [["new", "New"], ["in progress", "In progress"], ["replied", "Replied"], ["closed", "Closed"]];
const ENQ_KIND = { contact: "Contact", institution: "Institution", collaborate: "Collaboration", join: "Join AGLS", event: "Event interest", workshop: "Workshop", faculty: "Faculty" };

/* one form builder for every editor: [name, label, type, options] */
function field([n, label, type = "text", extra], v) {
  const val = v ?? "";
  if (type === "textarea") return `<label>${esc(label)}<textarea name="${n}" id="e-${n}" rows="${extra || 5}">${esc(val)}</textarea></label>`;
  if (type === "select") return `<label>${esc(label)}<select name="${n}" id="e-${n}">${opt(extra, val)}</select></label>`;
  if (type === "check") return `<label class="inline"><input type="checkbox" name="${n}" id="e-${n}"${v ? " checked" : ""}> ${esc(label)}</label>`;
  if (type === "photo") return `<label>${esc(label)}<input name="${n}" id="e-${n}" value="${esc(val)}" placeholder="https://… or upload below"></label><label>Upload a photo or file (JPEG, PNG, WebP or PDF, up to 10 MB)<input type="file" id="e-${n}-file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>`;
  return `<label>${esc(label)}<input name="${n}" id="e-${n}" type="${type}" value="${esc(val)}"${extra ? ` ${extra}` : ""}></label>`;
}
function edit({ title, fields, row = {}, onSave, onDelete, note = "" }) {
  $("#dlg-t").textContent = title;
  $("#dlg-b").innerHTML = (note ? `<p class="note">${note}</p>` : "") + fields.map(f => field(f, row[f[0]])).join("") + `<p class="msg err" id="dlg-err" hidden></p>`;
  $("#dlg-del").hidden = !onDelete; $("#dlg-del").textContent = "Delete"; $("#dlg-del").dataset.armed = "";
  $("#dlg-del").onclick = async () => {
    const b = $("#dlg-del"); if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Click again to delete"; return; }
    await onDelete(); dlg.close(); render();
  };
  $$("input[type=file]", dlg).forEach(inp => inp.addEventListener("change", async () => {
    const f = inp.files[0]; if (!f) return;
    const target = $(`#${inp.id.replace(/-file$/, "")}`), path = `${Date.now()}-${slugify(f.name.replace(/\.[^.]+$/, ""))}.${(f.name.split(".").pop() || "bin").toLowerCase()}`;
    target.value = "Uploading…";
    const { error } = await sb.storage.from("agls-public").upload(path, f, { contentType: f.type, upsert: false });
    target.value = error ? "" : sb.storage.from("agls-public").getPublicUrl(path).data.publicUrl;
    if (error) fail("Upload failed: " + error.message);
  }));
  $("#dlg-f").onsubmit = async ev => {
    if (ev.submitter?.value !== "save") return;
    ev.preventDefault();
    const out = {};
    for (const [n, , type] of fields) {
      const el = $(`#e-${n}`); if (!el) continue;
      out[n] = type === "check" ? el.checked : type === "number" ? (el.value === "" ? null : Number(el.value)) : (el.value.trim() || null);
    }
    const err = await onSave(out);
    if (err) return fail(err.message || String(err));
    dlg.close(); render();
  };
  dlg.showModal();
}
const fail = m => { const e = $("#dlg-err"); e.hidden = false; e.textContent = /duplicate|unique/i.test(m) ? "That web address (slug) is already used. Change it." : /slug_check|check constraint/i.test(m) ? "The web address may use only lowercase letters, numbers and hyphens." : m; };

/* tabs */
let tab = "enquiries";
$$(".tabs button").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; $$(".tabs button").forEach(x => x.setAttribute("aria-selected", x === b)); render(); }));
const head = (h, btn) => `<div class="toolbar"><h2 style="margin:0;font-size:28px;flex:1">${h}</h2>${btn ? `<button class="btn teal small" id="new" type="button">${btn}</button>` : ""}</div>`;
const table = (cols, body) => `<div class="tablewrap"><table class="t"><thead><tr>${cols.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
const none = (n, m) => `<tr><td colspan="${n}" class="empty">${m}</td></tr>`;

async function render() {
  panel.innerHTML = `<p class="empty">Loading…</p>`;
  try { await VIEWS[tab](); } catch (e) { panel.innerHTML = `<p class="msg err">Couldn't load this list. ${esc(e.message || "")}</p>`; }
}
const VIEWS = {
  async enquiries() {
    const { data, error } = await sb.from("agls_enquiries").select("*").order("created_at", { ascending: false }).limit(500); if (error) throw error;
    const filter = sessionStorage.getItem("agls-enq") || "open";
    const list = data.filter(r => filter === "all" || (filter === "open" ? r.status !== "closed" : r.status === filter));
    panel.innerHTML = head("Messages and applications") + `<div class="toolbar"><label style="flex:0 1 240px">Show<select id="ef">${opt([["open", "Not closed"], ["new", "New"], ["in progress", "In progress"], ["replied", "Replied"], ["closed", "Closed"], ["all", "All"]], filter)}</select></label><span class="note">${data.filter(r => r.status === "new").length} new</span></div>` +
      table(["Received", "From", "Type", "Message", "Status"], list.length ? list.map(r => `<tr>
        <td>${esc(fmtDate(r.created_at))}</td>
        <td><b>${esc(r.name)}</b><br><a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${[r.organisation, r.role, r.country].filter(Boolean).map(x => `<br><span class="note">${esc(x)}</span>`).join("")}</td>
        <td>${esc(ENQ_KIND[r.kind] || r.kind)}</td>
        <td style="max-width:420px;white-space:pre-line">${esc(r.message || "")}${r.notes ? `<br><span class="note">Note: ${esc(r.notes)}</span>` : ""}</td>
        <td><select data-st="${r.id}" aria-label="Status">${opt(ENQ_STATUS, r.status)}</select><br><button class="btn small line" data-note="${r.id}" style="margin-top:6px">Add note</button></td></tr>`).join("") : none(5, "No messages here."));
    $("#ef").onchange = e => { sessionStorage.setItem("agls-enq", e.target.value); render(); };
    $$("[data-st]").forEach(s => s.onchange = async () => { await sb.from("agls_enquiries").update({ status: s.value, handled_by: me.user.email }).eq("id", s.dataset.st); });
    $$("[data-note]").forEach(b => b.onclick = () => { const r = data.find(x => String(x.id) === b.dataset.note);
      edit({ title: `Note on ${r.name}'s message`, row: r, fields: [["notes", "Private note for admins", "textarea", 4]], onSave: async v => (await sb.from("agls_enquiries").update({ notes: v.notes, handled_by: me.user.email }).eq("id", r.id)).error }); });
  },
  async posts() {
    const { data, error } = await sb.from("agls_posts").select("*").order("updated_at", { ascending: false }); if (error) throw error;
    const F = [["title", "Title"], ["slug", "Web address (lowercase-with-hyphens; leave blank to make one from the title)"], ["kind", "Type", "select", POST_KINDS],
      ["section", "Section of the site", "select", SECTIONS], ["topic", "Topic page (optional)", "text", 'list="topic-list"'], ["summary", "One-line summary", "textarea", 2],
      ["body", "Text. Leave a blank line between paragraphs. ## for a heading, - for a bullet, **bold**, [link text](https://…)", "textarea", 14],
      ["author", "Author"], ["reviewer", "Clinical reviewer (required for clinical and family pages)"], ["refs", "References, one per line", "textarea", 4],
      ["link_url", "Link or file to open (resources)", "photo"], ["image_url", "Picture at the top (optional)", "photo"],
      ["published_on", "Publication date", "date"], ["review_on", "Review date", "date"], ["published", "Published (visible on the website)", "check"]];
    const save = id => async v => {
      v.slug = v.slug || slugify(v.title);
      if (v.published && ["clinical", "specialist", "families"].includes(v.section) && (!v.author || !v.reviewer || !v.review_on)) return { message: "Clinical and family pages need an author, a clinical reviewer and a review date before they are published." };
      if (v.published && !v.published_on) v.published_on = new Date().toLocaleDateString("en-CA");
      return (id ? await sb.from("agls_posts").update(v).eq("id", id) : await sb.from("agls_posts").insert(v)).error;
    };
    panel.innerHTML = head("Articles, news and resources", "New") + table(["Title", "Type", "Section", "Updated", "Status"], data.length ? data.map(p => `<tr>
      <td><a href="#" data-edit="${p.id}"><b>${esc(p.title)}</b></a><br><span class="note">/${esc(p.slug)}${p.topic ? ` · topic: ${esc(p.topic)}` : ""}</span></td>
      <td>${esc(p.kind)}</td><td>${esc(p.section || "")}</td><td>${esc(fmtDate(p.updated_at))}</td>
      <td>${p.published ? `<span class="pill ok">Published</span> <a href="/article.html?s=${encodeURIComponent(p.slug)}" target="_blank">View</a>` : `<span class="pill">Draft</span>`}</td></tr>`).join("") : none(5, "Nothing yet. Click New to write the first article or news item."));
    $("#new").onclick = () => edit({ title: "New article or news item", fields: F, row: { kind: "news" }, onSave: save(null) });
    $$("[data-edit]").forEach(a => a.onclick = ev => { ev.preventDefault(); const p = data.find(x => String(x.id) === a.dataset.edit);
      edit({ title: `Edit: ${p.title}`, fields: F, row: p, onSave: save(p.id), onDelete: () => sb.from("agls_posts").delete().eq("id", p.id) }); });
  },
  async people() {
    const { data, error } = await sb.from("agls_people").select("*").order("sort"); if (error) throw error;
    const F = [["name", "Name, as it should appear (e.g. Dr Asha Rao)"], ["slug", "Web address (leave blank to make one from the name)"], ["grp", "Group", "select", GROUPS],
      ["title", "Role or title"], ["qualifications", "Qualifications and designation"], ["photo_url", "Photograph", "photo"],
      ["bio", "Biography", "textarea", 6], ["interests", "Clinical and academic interests", "textarea", 3], ["publications", "Research and publications", "textarea", 4],
      ["teaching", "Teaching and professional contributions", "textarea", 3],
      ...PLACES.map(([k, label]) => ["pl_" + k, `Position in “${label}” (1 = first; leave blank if not in this list)`, "number"]),
      ["sort", "Order elsewhere on the site (lower comes first)", "number"], ["published", "Published (visible on the website)", "check"]];
    const withPlaces = p => ({ ...p, ...Object.fromEntries(PLACES.map(([k]) => ["pl_" + k, (p.places || {})[k] ?? ""])) });
    const save = id => async v => { v.slug = v.slug || slugify(v.name.replace(/^dr\.?\s+/i, ""));
      v.places = {}; PLACES.forEach(([k]) => { const n = v["pl_" + k]; delete v["pl_" + k]; if (n != null) v.places[k] = n; }); return (id ? await sb.from("agls_people").update(v).eq("id", id) : await sb.from("agls_people").insert(v)).error; };
    panel.innerHTML = head("People", "Add a person") + `<p class="note">Publish a profile only after the person has approved its wording and photograph.</p>` +
      table(["Name", "Group", "Title", "Profile", "Status"], data.map(p => `<tr><td><a href="#" data-edit="${p.id}"><b>${esc(p.name)}</b></a></td><td>${esc((GROUPS.find(g => g[0] === p.grp) || [])[1] || p.grp)}</td>
        <td>${esc(p.title || "")}</td><td>${p.bio ? "Written" : "Not yet"}${p.photo_url ? " · photo" : ""}</td><td>${p.published ? `<span class="pill ok">Published</span>` : `<span class="pill">Hidden</span>`}</td></tr>`).join("") || none(5, "No people yet."));
    $("#new").onclick = () => edit({ title: "Add a person", fields: F, row: { grp: "contributor", sort: 100 }, onSave: save(null) });
    $$("[data-edit]").forEach(a => a.onclick = ev => { ev.preventDefault(); const p = data.find(x => String(x.id) === a.dataset.edit);
      edit({ title: `Edit: ${p.name}`, fields: F, row: withPlaces(p), onSave: save(p.id), onDelete: () => sb.from("agls_people").delete().eq("id", p.id) }); });
  },
  async events() {
    const { data, error } = await sb.from("agls_events").select("*").order("starts_on", { ascending: false, nullsFirst: true }); if (error) throw error;
    const F = [["title", "Title"], ["kind", "Type", "select", EV_KINDS], ["status", "Status", "select", EV_STATUS], ["starts_on", "Start date", "date"], ["ends_on", "End date (if more than one day)", "date"],
      ["mode", "Format (in person, online, hybrid)"], ["venue", "Venue"], ["city", "City"], ["capacity", "Places", "number"], ["summary", "Short description", "textarea", 4], ["published", "Published (visible on the website)", "check"]];
    const { data: enq } = await sb.from("agls_enquiries").select("event_id").not("event_id", "is", null);
    const count = id => (enq || []).filter(x => x.event_id === id).length;
    const save = id => async v => (id ? await sb.from("agls_events").update(v).eq("id", id) : await sb.from("agls_events").insert(v)).error;
    panel.innerHTML = head("Events and courses", "New event") + table(["Event", "Dates", "Where", "Interest", "Status"], data.length ? data.map(r => `<tr>
      <td><a href="#" data-edit="${r.id}"><b>${esc(r.title)}</b></a><br><span class="note">${esc((EV_KINDS.find(k => k[0] === r.kind) || [])[1] || r.kind)}</span></td>
      <td>${r.starts_on ? esc(fmtDate(r.starts_on)) : "To be confirmed"}${r.ends_on && r.ends_on !== r.starts_on ? " – " + esc(fmtDate(r.ends_on)) : ""}</td>
      <td>${esc([r.mode, r.venue, r.city].filter(Boolean).join(" · "))}</td><td>${count(r.id)}${r.capacity ? ` / ${r.capacity}` : ""}</td>
      <td>${r.published ? `<span class="pill ok">${esc((EV_STATUS.find(s => s[0] === r.status) || [])[1] || r.status)}</span>` : `<span class="pill">Hidden</span>`}</td></tr>`).join("") : none(5, "No events yet."));
    $("#new").onclick = () => edit({ title: "New event", fields: F, row: { kind: "webinar", status: "announced", mode: "online" }, onSave: save(null) });
    $$("[data-edit]").forEach(a => a.onclick = ev => { ev.preventDefault(); const r = data.find(x => String(x.id) === a.dataset.edit);
      edit({ title: `Edit: ${r.title}`, fields: F, row: r, onSave: save(r.id), onDelete: () => sb.from("agls_events").delete().eq("id", r.id) }); });
  },
  async staff() {
    const { data, error } = await sb.from("agls_staff").select("*").order("role").order("name"); if (error) throw error;
    const F = [["email", "Email they sign in with", "email"], ["name", "Name"], ["title", "Title (optional)"], ["role", "Access", "select", [["faculty", "Faculty: approve learners, see progress"], ["admin", "Admin: everything, including this editor"]]], ["active", "Active", "check"]];
    const save = key => async v => { v.email = (v.email || "").toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return { message: "Enter a valid email." };
      if (key && key === me.user.email.toLowerCase() && (!v.active || v.role !== "admin")) return { message: "You can't remove your own admin access. Ask another admin." };
      return (key ? await sb.from("agls_staff").update(v).eq("email", key) : await sb.from("agls_staff").insert({ ...v, added_by: me.user.email })).error; };
    panel.innerHTML = head("Faculty and admins", "Add someone") + `<p class="note">People listed here can sign in with their email. Faculty can approve learners and follow their progress; admins can also edit the website.</p>` +
      table(["Name", "Email", "Access", "Status"], data.length ? data.map(s => `<tr><td><a href="#" data-edit="${esc(s.email)}"><b>${esc(s.name || s.email)}</b></a>${s.title ? `<br><span class="note">${esc(s.title)}</span>` : ""}</td>
        <td>${esc(s.email)}</td><td>${s.role === "admin" ? "Admin" : "Faculty"}</td><td>${s.active ? `<span class="pill ok">Active</span>` : `<span class="pill">Off</span>`}</td></tr>`).join("") : none(4, "No faculty or admins added yet."));
    $("#new").onclick = () => edit({ title: "Add faculty or admin", fields: F, row: { role: "faculty", active: true }, onSave: save(null) });
    $$("[data-edit]").forEach(a => a.onclick = ev => { ev.preventDefault(); const s = data.find(x => x.email === a.dataset.edit);
      edit({ title: `Edit: ${s.name || s.email}`, fields: F, row: s, onSave: save(s.email), onDelete: s.email === me.user.email.toLowerCase() ? null : () => sb.from("agls_staff").delete().eq("email", s.email) }); });
  },
};
if (me) render();
