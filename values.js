// Game directory and value lists (uses $, esc, say, db, admin, page from index.html)
let game = null;
const DEMAND = ["Unknown","Very low","Low","Medium","High","Very high"];
const num = n => n == null ? "No value yet" : Number(n).toLocaleString();
const pct = i => i.previous_value > 0 && i.value != null ? (i.value - i.previous_value) / i.previous_value * 100 : 0;
const pic = url => url ? `<img src="${esc(url)}" alt="" width="56" height="56" style="object-fit:contain">` : "";

async function upload(file){
  if(!file) return null;
  const path = crypto.randomUUID() + "." + file.type.split("/")[1];
  const { error } = await db.storage.from("images").upload(path, file);
  if(error) throw error;
  return db.storage.from("images").getPublicUrl(path).data.publicUrl;
}
const fileInput = id => `<label>Image (PNG, JPG or WebP, max 2 MB)<input id="${id}" type="file" accept="image/png,image/jpeg,image/webp"></label>`;

async function gamesPage(v){
  if(game) return itemsPage(v);
  const { data, error } = await db.from("games").select().order("name");
  if(page !== "games" || game) return;
  if(error) return say(error.message);
  v.innerHTML = `<h2>Games</h2><input id="q" type="search" placeholder="Search games" aria-label="Search games"><div id="list"></div>
    ${admin ? `<form class="card" id="add"><h3>Add a game, or set an icon</h3>
    <label>Game name (an existing name updates its icon)<input id="name" minlength="2" maxlength="60" required></label>${fileInput("icon")}<button>Save game</button></form>` : ""}`;
  const draw = () => {
    $("list").innerHTML = data.filter(g => g.name.toLowerCase().includes($("q").value.toLowerCase())).map(g =>
      `<div class="card row">${pic(g.icon_url)}<span style="flex:1">${esc(g.name)}${g.enabled ? "" : " (hidden)"}</span>
      <button data-open="${g.id}">Values</button>${admin ? `<button class="quiet" data-hide="${g.id}">${g.enabled ? "Hide" : "Show"}</button>` : ""}</div>`).join("")
      || `<p class="mute">No games found.</p>`;
    $("list").querySelectorAll("button").forEach(b => b.onclick = async () => {
      const g = data.find(x => x.id == (b.dataset.open || b.dataset.hide));
      if(b.dataset.open){ game = g; return go("games"); }
      const { error } = await db.from("games").update({ enabled: !g.enabled }).eq("id", g.id);
      error ? say(error.message) : go("games");
    });
  };
  $("q").oninput = draw; draw();
  if(admin) $("add").onsubmit = async e => {
    e.preventDefault();
    try {
      const name = $("name").value.trim(), icon = await upload($("icon").files[0]);
      const old = data.find(g => g.name.toLowerCase() === name.toLowerCase());
      const row = icon ? { icon_url: icon } : {};
      const { error } = old ? await db.from("games").update(row).eq("id", old.id)
        : await db.from("games").insert({ name, ...row });
      if(error) throw error;
      go("games");
    } catch(err){ say(err.message); }
  };
}

async function itemsPage(v){
  const g = game;
  const { data, error } = await db.from("items").select().eq("game_id", g.id).order("name");
  if(page !== "games" || game !== g) return;
  if(error) return say(error.message);
  const opts = a => a.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join("");
  const box = "width:100%;padding:10px;margin:4px 0;border-radius:10px;background:var(--bg);color:var(--text);border:1px solid var(--line)";
  v.innerHTML = `<button class="quiet" id="back">All games</button><h2>${esc(g.name)} values</h2>
    <input id="q" type="search" placeholder="Search items" aria-label="Search items">
    <select id="sort" style="${box}" aria-label="Sort">${opts([["name","Name"],["high","Highest value"],["low","Lowest value"],["new","Recently updated"],["trend","Trending this week"]])}</select>
    <select id="rar" style="${box}" aria-label="Rarity">${opts([["","All rarities"], ...[...new Set(data.map(i => i.rarity).filter(Boolean))].map(r => [r, r])])}</select>
    <select id="dem" style="${box}" aria-label="Demand">${opts([["","All demand"], ...DEMAND.slice(1).map((d, n) => [n + 1, d])])}</select>
    <div id="list"></div>
    ${admin ? `<form class="card" id="item"><h3 id="title">Add item</h3>
    <label>Name<input id="name" maxlength="80" required></label>
    <label>Value<input id="val" type="number" min="0" step="any"></label>
    <label>Rarity<input id="rarity" maxlength="30"></label>
    <label>Demand<select id="demand" style="${box}">${opts(DEMAND.map((d, n) => [n || "", d]))}</select></label>
    ${fileInput("img")}<button>Save item</button></form>` : ""}`;
  $("back").onclick = () => { game = null; go("games"); };
  let editing = null;
  const draw = () => {
    const s = $("sort").value, week = Date.now() - 7 * 864e5;
    const rows = data.filter(i => i.name.toLowerCase().includes($("q").value.toLowerCase())
      && (!$("rar").value || i.rarity === $("rar").value) && (!$("dem").value || i.demand == $("dem").value)
      && (s !== "trend" || (Date.parse(i.updated_at) > week && pct(i))));
    if(s === "high") rows.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
    if(s === "low") rows.sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
    if(s === "new") rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    if(s === "trend") rows.sort((a, b) => Math.abs(pct(b)) - Math.abs(pct(a)));
    $("list").innerHTML = rows.map(i => `<div class="card"><div class="row">${pic(i.image_url)}
      <div style="flex:1"><h3 style="margin:0">${esc(i.name)}</h3><span class="mute">${esc(i.rarity || "No rarity")}. Demand: ${DEMAND[i.demand || 0]}</span></div>
      <strong>${num(i.value)}</strong></div>
      <p class="mute">Previous: ${i.previous_value == null ? "none" : num(i.previous_value)}. ${pct(i) > 0 ? "Up" : pct(i) < 0 ? "Down" : "No change"}${pct(i) ? " " + Math.abs(pct(i)).toFixed(1) + "%" : ""}</p>
      <button class="quiet" data-a="hist" data-id="${i.id}">History</button>
      ${admin ? `<button class="quiet" data-a="edit" data-id="${i.id}">Edit</button> <button class="quiet" data-a="del" data-id="${i.id}">Remove</button>` : ""}
      <div id="h${i.id}"></div></div>`).join("") || `<p class="mute">No items match.</p>`;
    $("list").querySelectorAll("button").forEach(b => b.onclick = async () => {
      const i = data.find(x => x.id == b.dataset.id);
      if(b.dataset.a === "edit"){
        editing = i; $("title").textContent = "Edit " + i.name;
        $("name").value = i.name; $("val").value = i.value ?? ""; $("rarity").value = i.rarity ?? ""; $("demand").value = i.demand ?? "";
        $("item").scrollIntoView();
      } else if(b.dataset.a === "del"){
        if(b.textContent !== "Tap again to remove") return b.textContent = "Tap again to remove";
        const { error } = await db.from("items").delete().eq("id", i.id);
        error ? say(error.message) : go("games");
      } else {
        const { data: h, error } = await db.from("value_history").select().eq("item_id", i.id).order("id", { ascending: false }).limit(20);
        if(error) return say(error.message);
        $("h" + i.id).innerHTML = h.map(x => `<p>${new Date(x.created_at).toLocaleDateString()}: ${num(x.value)}</p>`).join("") || `<p class="mute">No history yet.</p>`;
      }
    });
  };
  ["q","sort","rar","dem"].forEach(id => $(id).oninput = draw); draw();
  if(admin) $("item").onsubmit = async e => {
    e.preventDefault();
    try {
      const url = await upload($("img").files[0]);
      const row = { game_id: g.id, name: $("name").value.trim(), value: $("val").value === "" ? null : Number($("val").value),
        rarity: $("rarity").value.trim() || null, demand: Number($("demand").value) || null, ...(url ? { image_url: url } : {}) };
      const { error } = editing ? await db.from("items").update(row).eq("id", editing.id) : await db.from("items").insert(row);
      if(error) throw error;
      go("games");
    } catch(err){ say(err.message); }
  };
}
