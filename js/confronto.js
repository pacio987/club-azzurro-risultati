// Pagina "Confronto": tra atleti (Season Best per anno di più atleti nella stessa specialità)
// e tra stagioni (tutti i risultati validi di un atleta, stagione per stagione, lungo l'anno).
// Legge tutto l'archivio (vista "tutto"), così si possono confrontare anche atleti fuori dal Club Azzurro.
// Si usano solo i risultati validi per PB/SB (esclusi vento irregolare e prestazioni non valide);
// le gare indoor sono una specialità a parte (es. "indoor lungo"), anche quando nell'archivio il salto è scritto "lungo".
(function () {
  "use strict";
  // il sito giovanile imposta window.CONFIG_CONFRONTO con la sua vista e la sua copia di riserva
  const CFG = Object.assign({
    url: "https://script.google.com/macros/s/AKfycbxVwnzo-EBqHz3-ewydbLcv3H0gSx8UgqMK9Ora1BZufA3v58sn9DY_5AN5Lv0di-BZ8Q/exec?p=dati&vista=tutto",
    riserva: "record-gare-riserva.json",
    linkTutti: true
  }, window.CONFIG_CONFRONTO || {});
  const COLORI = ["#257de0", "#f47230", "#00b894", "#f2a600"];
  const MAX = 4;
  const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  const $ = id => document.getElementById(id);

  let R = [];            // risultati validi
  let ATLETI = {};       // id -> {id, nome, sesso, anno, classi:Set}
  const stato = { modo: "atleti", spec: "", ids: [], atleta: "", stagioni: [] };

  function leggiUrl() {
    const p = new URLSearchParams(location.search);
    stato.modo = p.get("modo") === "stagioni" ? "stagioni" : "atleti";
    stato.spec = p.get("spec") || "";
    stato.ids = (p.get("atleti") || "").split(",").filter(Boolean).slice(0, MAX);
    stato.atleta = p.get("atleta") || "";
    stato.stagioni = (p.get("stagioni") || "").split(",").filter(Boolean).slice(0, MAX);
    stato.nome = p.get("nome") || "";   // dal pulsante "Confronta" della pagina dell'atleta
  }
  // atleta indicato per nome: si cerca il suo codice e si sceglie la specialità con più gare
  function risolviNome() {
    if (!stato.nome) return;
    const id = Object.keys(ATLETI).find(k => ATLETI[k].nome === stato.nome);
    stato.nome = "";
    if (!id) return;
    const n = {}; R.filter(r => r.id === id && !/^indoor\b/.test(r.spec)).forEach(r => { n[r.spec] = (n[r.spec] || 0) + 1; });
    const spec = Object.keys(n).sort((a, b) => n[b] - n[a] || confrontaSpecialita(a, b))[0];
    stato.atleta = id; if (spec) stato.spec = spec;
    if (stato.modo === "atleti") stato.ids = [id];
  }
  function scriviUrl() {
    const p = new URLSearchParams();
    p.set("modo", stato.modo);
    if (stato.spec) p.set("spec", stato.spec);
    if (stato.modo === "atleti" && stato.ids.length) p.set("atleti", stato.ids.join(","));
    if (stato.modo === "stagioni" && stato.atleta) p.set("atleta", stato.atleta);
    if (stato.modo === "stagioni" && stato.stagioni.length) p.set("stagioni", stato.stagioni.join(","));
    history.replaceState(null, "", "?" + p.toString());
  }

  // come nel pannello: in una gara indoor tutto è indoor; in una gara "misto" (corse indoor e lanci
  // all'aperto, come gli Italiani indoor con gli Invernali di lanci) sono indoor anche i salti
  function specChiave(spec, ambiente) {
    if (/^indoor\b/.test(spec)) return spec;
    if (ambiente === "indoor" || (ambiente === "misto" && /^(lungo|alto|triplo)$/.test(spec))) return "indoor " + spec;
    return spec;
  }
  function nella(spec) {
    const m = spec.match(/^(indoor )?(.*)$/), base = m[2], ind = m[1] ? " indoor" : "";
    if (/^\d+ m$/.test(base)) return "nei " + base + ind;
    return (/^[aeiou]/i.test(base) ? "nell'" : "nel ") + base + ind;
  }
  const eTempo = spec => /\d+ m\b/.test(spec);
  const meglio = (spec, a, b) => eTempo(spec) ? a < b : a > b;
  const fmt = (v, spec) => formatRisultato(v, eTempo(spec) ? "tempo" : "misura");
  const anno = d => +(String(d).match(/\d{4}$/) || [0])[0];
  function giornoAnno(d) {
    const m = String(d).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return 0;
    return (Date.UTC(+m[3], +m[2] - 1, +m[1]) - Date.UTC(+m[3], 0, 1)) / 864e5;
  }

  async function avvia() {
    leggiUrl();
    let dati;
    try { dati = await caricaJSON(CFG.url, CFG.riserva); }
    catch (e) { renderState($("risultato"), ERROR_MSG, true); return; }
    const C = {}; dati.colonneRisultati.forEach((c, i) => { C[c] = i; });
    Object.keys(dati.atleti).forEach(id => {
      const a = dati.atleti[id];
      ATLETI[id] = { id, nome: nomeSito(a[0]), anno: a[1], sesso: a[2], classi: new Set() };
    });
    dati.risultati.forEach(r => {
      if (!r[C.valido]) return;
      const v = parseFloat(String(r[C.num]).replace(",", "."));
      const a = ATLETI[r[C.idAtleta]];
      if (isNaN(v) || !a) return;
      const m = dati.manifestazioni[r[C.idMan]] || [];
      const spec = specChiave(r[C.specialita], m[4]);
      if (r[C.classe]) a.classi.add(r[C.classe]);
      R.push({ id: a.id, spec, v, data: r[C.data], anno: anno(r[C.data]), giorno: giornoAnno(r[C.data]),
        gara: m[0] || "", luogo: m[3] || "", classe: r[C.classe] || "", vento: r[C.vento] });
    });
    $("aggiornato").textContent = dati.generato ? "Dati dell'archivio aggiornati al " + dati.generato + "." : "";
    risolviNome();
    preparaControlli();
    disegnaTutto();
  }

  // ---------------------------------------------------------------- controlli
  function specialitaDi(filtro) {
    const s = new Set(R.filter(filtro || (() => true)).map(r => r.spec));
    return [...s].sort(confrontaSpecialita);
  }
  function opzioni(sel, valori, vuoto, scelto, etichetta) {
    sel.innerHTML = (vuoto ? `<option value="">${vuoto}</option>` : "") +
      valori.map(v => `<option value="${escapeHtml(v)}"${v === scelto ? " selected" : ""}>${escapeHtml(etichetta ? etichetta(v) : v)}</option>`).join("");
  }
  function nomeConClasse(id) {
    const a = ATLETI[id];
    return a.nome + (a.classi.size ? " (" + [...a.classi].sort().join(", ") + ")" : "");
  }

  function preparaControlli() {
    // passando da una vista all'altra si porta dietro l'atleta e la specialità
    $("tAtleti").onclick = () => {
      if (stato.modo === "atleti") return;
      stato.modo = "atleti";
      if (stato.atleta && stato.ids.indexOf(stato.atleta) < 0 && stato.ids.length < MAX) stato.ids.unshift(stato.atleta);
      stato.ids = stato.ids.filter(id => R.some(r => r.id === id && r.spec === stato.spec));
      disegnaTutto();
    };
    $("tStagioni").onclick = () => {
      if (stato.modo === "stagioni") return;
      stato.modo = "stagioni";
      if (stato.ids.length) { stato.atleta = stato.ids[0]; stato.stagioni = []; }
      disegnaTutto();
    };
    $("spec").onchange = e => { stato.spec = e.target.value; if (stato.modo === "atleti") stato.ids = stato.ids.filter(id => R.some(r => r.id === id && r.spec === stato.spec)); disegnaTutto(); };
    $("aggiungi").onchange = e => {
      const id = e.target.value; e.target.value = "";
      if (id && stato.ids.indexOf(id) < 0 && stato.ids.length < MAX) stato.ids.push(id);
      disegnaTutto();
    };
    $("atleta").onchange = e => {
      stato.atleta = e.target.value; stato.stagioni = [];
      const specs = specialitaDi(r => r.id === stato.atleta);
      if (specs.indexOf(stato.spec) < 0) stato.spec = specs[0] || "";
      disegnaTutto();
    };
    $("scelte").addEventListener("click", e => {
      const b = e.target.closest("button[data-id]");
      if (!b) return;
      stato.ids = stato.ids.filter(x => x !== b.dataset.id); disegnaTutto();
    });
    $("stagioniBox").addEventListener("change", e => {
      if (!e.target.matches("input")) return;
      stato.stagioni = [...$("stagioniBox").querySelectorAll("input:checked")].map(i => i.value).slice(0, MAX);
      disegnaTutto();
    });
    window.addEventListener("resize", () => { clearTimeout(window._rz); window._rz = setTimeout(disegnaGrafico, 150); });
  }

  function aggiornaControlli() {
    $("tAtleti").classList.toggle("on", stato.modo === "atleti");
    $("tStagioni").classList.toggle("on", stato.modo === "stagioni");
    $("ctrlAtleti").hidden = stato.modo !== "atleti";
    $("ctrlStagioni").hidden = stato.modo !== "stagioni";
    if (stato.modo === "atleti") {
      opzioni($("spec"), specialitaDi(), "Scegli la specialità…", stato.spec);
      const conSpec = [...new Set(R.filter(r => r.spec === stato.spec).map(r => r.id))]
        .filter(id => stato.ids.indexOf(id) < 0)
        .sort((a, b) => ATLETI[a].nome.localeCompare(ATLETI[b].nome, "it"));
      const sel = $("aggiungi");
      sel.disabled = !stato.spec || stato.ids.length >= MAX;
      opzioni(sel, conSpec, !stato.spec ? "Prima scegli la specialità" : stato.ids.length >= MAX ? "Massimo " + MAX + " atleti" : "Aggiungi un atleta…", "", nomeConClasse);
      $("scelte").innerHTML = stato.ids.map((id, i) =>
        `<span class="chip"><i style="background:${COLORI[i]}"></i>${escapeHtml(nomeConClasse(id))}<button type="button" data-id="${id}" aria-label="Togli ${escapeHtml(ATLETI[id].nome)}">×</button></span>`).join("");
    } else {
      const ids = [...new Set(R.map(r => r.id))].sort((a, b) => ATLETI[a].nome.localeCompare(ATLETI[b].nome, "it"));
      opzioni($("atleta"), ids, "Scegli l'atleta…", stato.atleta, nomeConClasse);
      const specs = stato.atleta ? specialitaDi(r => r.id === stato.atleta) : [];
      opzioni($("spec2"), specs, stato.atleta ? "" : "Prima scegli l'atleta", stato.spec);
      $("spec2").disabled = !stato.atleta;
      $("spec2").onchange = e => { stato.spec = e.target.value; stato.stagioni = []; disegnaTutto(); };
      const anni = [...new Set(R.filter(r => r.id === stato.atleta && r.spec === stato.spec).map(r => r.anno))].sort((a, b) => b - a);
      if (!stato.stagioni.length) stato.stagioni = anni.slice(0, 2).map(String);
      $("stagioniBox").innerHTML = anni.length ? "<span class='lbl'>Stagioni (fino a " + MAX + "):</span>" + anni.map(a => {
        const on = stato.stagioni.indexOf(String(a)) >= 0;
        const i = stato.stagioni.slice().sort().indexOf(String(a));
        return `<label class="anno${on ? " on" : ""}"><input type="checkbox" value="${a}"${on ? " checked" : ""}${!on && stato.stagioni.length >= MAX ? " disabled" : ""}>${on ? `<i style="background:${COLORI[i]}"></i>` : ""}${a}</label>`;
      }).join("") : "";
    }
  }

  // ---------------------------------------------------------------- dati del confronto
  function serieAtleti() {
    return stato.ids.map((id, i) => {
      const lista = R.filter(r => r.id === id && r.spec === stato.spec);
      const perAnno = {};
      lista.forEach(r => { if (!perAnno[r.anno] || meglio(stato.spec, r.v, perAnno[r.anno].v)) perAnno[r.anno] = r; });
      const punti = Object.keys(perAnno).sort().map(a => Object.assign({ x: +a }, perAnno[a], { n: lista.filter(r => r.anno === +a).length }));
      return { etichetta: ATLETI[id].nome, colore: COLORI[i], punti, tutti: lista };
    });
  }
  function serieStagioni() {
    const anni = stato.stagioni.slice().sort();
    return anni.map((a, i) => {
      const lista = R.filter(r => r.id === stato.atleta && r.spec === stato.spec && r.anno === +a)
        .sort((p, q) => p.giorno - q.giorno);
      let sb = null; lista.forEach(r => { if (!sb || meglio(stato.spec, r.v, sb.v)) sb = r; });
      return { etichetta: a, colore: COLORI[i], punti: lista.map(r => Object.assign({ x: r.giorno, sb: r === sb }, r)), sb };
    });
  }

  // ---------------------------------------------------------------- grafico
  function passoNumero(ampiezza) {
    const base = Math.pow(10, Math.floor(Math.log10(ampiezza / 4 || 1)));
    for (const k of [1, 2, 2.5, 5, 10]) if (ampiezza / (k * base) <= 5) return k * base;
    return 10 * base;
  }
  function disegnaGrafico() {
    const box = $("grafico");
    const serie = (stato.modo === "atleti" ? serieAtleti() : serieStagioni()).filter(s => s.punti.length);
    if (!serie.length) { box.innerHTML = ""; return; }
    const spec = stato.spec, tempo = eTempo(spec);
    const W = Math.max(300, box.clientWidth), stretto = W < 560;
    const H = stretto ? 250 : 320, L = 58, Rm = 18, T = 14, B = 30;
    const tutti = serie.flatMap(s => s.punti);
    let vMin = Math.min(...tutti.map(p => p.v)), vMax = Math.max(...tutti.map(p => p.v));
    if (vMin === vMax) { vMin -= tempo ? 0.5 : 0.25; vMax += tempo ? 0.5 : 0.25; }
    const passo = passoNumero(vMax - vMin);
    const y0 = Math.floor(vMin / passo) * passo, y1 = Math.ceil(vMax / passo) * passo;
    // il risultato migliore sta sempre in alto: per le corse l'asse è rovesciato
    const Y = v => tempo ? T + (v - y0) / (y1 - y0) * (H - T - B) : T + (y1 - v) / (y1 - y0) * (H - T - B);
    let x0, x1, X, assex = "";
    if (stato.modo === "atleti") {
      x0 = Math.min(...tutti.map(p => p.x)); x1 = Math.max(...tutti.map(p => p.x));
      X = x => x0 === x1 ? (L + W - Rm) / 2 : L + (x - x0) / (x1 - x0) * (W - L - Rm);
      const pa = stretto && x1 - x0 > 6 ? 2 : 1;
      for (let a = x0; a <= x1; a += pa) assex += `<text x="${X(a)}" y="${H - 8}" text-anchor="middle" class="sb-asse">${a}</text>`;
    } else {
      x0 = 0; x1 = 365;
      X = x => L + x / 365 * (W - L - Rm);
      MESI.forEach((m, i) => {
        const g = (Date.UTC(2001, i, 1) - Date.UTC(2001, 0, 1)) / 864e5;
        assex += `<line x1="${X(g)}" x2="${X(g)}" y1="${T}" y2="${H - B}" stroke="#f1efea"/>`;
        if (!stretto || i % 2 === 0) assex += `<text x="${X(g + 15)}" y="${H - 8}" text-anchor="middle" class="sb-asse">${m}</text>`;
      });
    }
    let s = assex;
    for (let v = y0; v <= y1 + passo / 1000; v += passo) {
      s += `<line x1="${L}" x2="${W - Rm}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ecebe6"/>` +
        `<text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" class="sb-asse">${fmt(v, spec)}</text>`;
    }
    const punti = [];
    serie.forEach(se => {
      if (se.punti.length > 1) s += `<polyline fill="none" stroke="${se.colore}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${se.punti.map(p => X(p.x) + "," + Y(p.v)).join(" ")}"/>`;
      se.punti.forEach(p => {
        const cx = X(p.x), cy = Y(p.v);
        punti.push({ cx, cy, p, se });
        s += p.sb ? `<circle cx="${cx}" cy="${cy}" r="7" fill="#fff" stroke="${se.colore}" stroke-width="2.5"/><circle cx="${cx}" cy="${cy}" r="3" fill="${se.colore}"/>`
          : `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${se.colore}" stroke="#fff" stroke-width="2"/>`;
      });
    });
    box.innerHTML = `<div class="sb-box"><svg width="${W}" height="${H}" role="img" aria-label="Grafico del confronto">${s}</svg><div class="sb-tip" hidden></div></div>`;
    const svg = box.querySelector("svg"), tip = box.querySelector(".sb-tip");
    function mostra(ev) {
      const rr = svg.getBoundingClientRect();
      const mx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - rr.left, my = (ev.touches ? ev.touches[0].clientY : ev.clientY) - rr.top;
      let vicino = null, d0 = 24 * 24;
      punti.forEach(q => { const d = (q.cx - mx) ** 2 + (q.cy - my) ** 2; if (d < d0) { d0 = d; vicino = q; } });
      if (!vicino) { tip.hidden = true; return; }
      const p = vicino.p;
      const titolo = stato.modo === "atleti" ? `${escapeHtml(vicino.se.etichetta)} · SB ${p.anno}` : `${p.data}${p.sb ? " · SB " + p.anno : ""}`;
      const vento = p.vento !== "" && p.vento != null ? " (" + formatVento(p.vento) + ")" : "";
      tip.innerHTML = `<div><i class="swatch" style="background:${vicino.se.colore}"></i> <strong>${titolo}</strong></div>` +
        `<div class="sb-tip-riga">${fmt(p.v, spec)}${vento}${stato.modo === "atleti" ? " · " + p.data : ""}${p.classe ? " · " + escapeHtml(p.classe) : ""}</div>` +
        `<span class="sb-tip-luogo">${escapeHtml(p.gara)}${p.luogo ? ", " + escapeHtml(p.luogo) : ""}</span>` +
        (stato.modo === "atleti" ? `<span class="sb-tip-luogo">${p.n} ${p.n === 1 ? "gara valida" : "gare valide"} nella stagione</span>` : "");
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = Math.min(Math.max(0, vicino.cx - tw / 2), W - tw) + "px";
      tip.style.top = Math.max(0, vicino.cy - tip.offsetHeight - 12) + "px";
    }
    svg.addEventListener("mousemove", mostra);
    svg.addEventListener("touchstart", mostra, { passive: true });
    svg.addEventListener("mouseleave", () => { tip.hidden = true; });
  }

  // ---------------------------------------------------------------- tabelle
  function tabellaAtleti() {
    const serie = serieAtleti(), spec = stato.spec;
    const anni = [...new Set(serie.flatMap(s => s.punti.map(p => p.x)))].sort();
    let h = `<div class="table-wrap"><table><thead><tr><th>Atleta</th><th>PB</th>${anni.map(a => `<th class="num-col">SB ${a}</th>`).join("")}</tr></thead><tbody>`;
    serie.forEach(se => {
      let pb = null; se.tutti.forEach(r => { if (!pb || meglio(spec, r.v, pb.v)) pb = r; });
      const migliore = {};
      h += `<tr><td><i class="swatch" style="background:${se.colore}"></i> <a href="${linkToAtleta(se.etichetta, CFG.linkTutti)}">${escapeHtml(se.etichetta)}</a></td>` +
        `<td class="num-cell">${pb ? fmt(pb.v, spec) + `<span class="dett">${pb.data}</span>` : "—"}</td>` +
        anni.map(a => { const p = se.punti.find(q => q.x === a); return `<td class="num-cell">${p ? fmt(p.v, spec) + `<span class="dett">${p.n} ${p.n === 1 ? "gara" : "gare"}</span>` : "—"}</td>`; }).join("") + "</tr>";
    });
    return h + "</tbody></table></div>";
  }
  function tabellaStagioni() {
    const serie = serieStagioni(), spec = stato.spec;
    let h = `<div class="table-wrap"><table><thead><tr><th>Stagione</th><th class="num-col">Gare valide</th><th class="num-col">SB</th><th>Quando e dove</th><th class="num-col">Media</th><th class="num-col">Prima gara</th><th class="num-col">Ultima gara</th></tr></thead><tbody>`;
    serie.forEach(se => {
      const v = se.punti.map(p => p.v), media = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      const primo = se.punti[0], ultimo = se.punti[se.punti.length - 1];
      h += `<tr><td><i class="swatch" style="background:${se.colore}"></i> <strong>${se.etichetta}</strong></td><td class="num-cell">${v.length}</td>` +
        `<td class="num-cell">${se.sb ? fmt(se.sb.v, spec) : "—"}</td><td class="wrap">${se.sb ? se.sb.data + " · " + escapeHtml(se.sb.gara) + (se.sb.luogo ? ", " + escapeHtml(se.sb.luogo) : "") : ""}</td>` +
        `<td class="num-cell">${media != null ? fmt(media, spec) : "—"}</td>` +
        `<td class="num-cell">${primo ? fmt(primo.v, spec) + `<span class="dett">${primo.data}</span>` : "—"}</td>` +
        `<td class="num-cell">${ultimo ? fmt(ultimo.v, spec) + `<span class="dett">${ultimo.data}</span>` : "—"}</td></tr>`;
    });
    return h + "</tbody></table></div>";
  }

  function disegnaTutto() {
    aggiornaControlli();
    scriviUrl();
    const out = $("risultato");
    const pronto = stato.modo === "atleti" ? stato.spec && stato.ids.length : stato.atleta && stato.spec && stato.stagioni.length;
    if (!pronto) {
      out.innerHTML = `<p class="state-msg">${stato.modo === "atleti" ? "Scegli una specialità e poi fino a " + MAX + " atleti da mettere a confronto." : "Scegli un atleta, la specialità e le stagioni da mettere a confronto."}</p>`;
      $("grafico").innerHTML = "";
      return;
    }
    const sotto = stato.modo === "atleti"
      ? `Season Best di ogni stagione ${escapeHtml(nella(stato.spec))}. ${eTempo(stato.spec) ? "Per le corse l'asse è rovesciato: " : ""}più in alto = risultato migliore.`
      : `Tutti i risultati validi di ${escapeHtml(ATLETI[stato.atleta].nome)} ${escapeHtml(nella(stato.spec))}, stagione per stagione, nel corso dell'anno; il cerchio grande è il Season Best. Più in alto = risultato migliore.`;
    $("sottoGrafico").innerHTML = sotto;
    out.innerHTML = stato.modo === "atleti" ? tabellaAtleti() : tabellaStagioni();
    disegnaGrafico();
  }

  document.addEventListener("DOMContentLoaded", avvia);
})();
