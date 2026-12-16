// Record nelle gare: per ogni manifestazione i risultati che hanno stabilito un record.
// Le sigle vengono dalla colonna Note dell'archivio (RI e MP confermati nel pannello, RE e WR
// dalle pagine FIDAL o dal controllo mensile WPA) e dalla tabella dei record italiani attuali.
const URL_TUTTO = URL_DATI.replace(/vista=[a-z]+/, "vista=tutto");
const URL_RECORD = URL_DATI.replace(/\?.*$/, "?p=record");
const ORDINE_SIGLE = ["WR", "RE", "RI", "MP"];

const togliAccenti = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const cognomeDi = nome => togliAccenti(String(nome).split(/\s+/).filter(p => p === p.toUpperCase()).join(" ") || String(nome).split(" ")[0]).replace(/[^A-Z]/g, "");
function numeroDa(t) {
  const s = String(t || "").replace(/''/g, '"').trim(); let m;
  if ((m = s.match(/^(\d+)'(\d{1,2})"(\d{1,2})$/))) return +m[1] * 60 + +m[2] + +m[3] / 100;
  if ((m = s.match(/^(\d+)"(\d{1,2})$/))) return +m[1] + +m[2] / 100;
  const n = parseFloat(s.replace(",", ".")); return isNaN(n) ? null : n;
}
function nomeCognome(nome) {   // "CALCAGNI Carlo Fabio Marcello" -> "Carlo Fabio Marcello Calcagni"
  const p = String(nome || "").trim().split(/\s+/);
  const cog = p.filter(x => x === x.toUpperCase() && /[A-Z]/.test(x)), nomi = p.filter(x => !(x === x.toUpperCase() && /[A-Z]/.test(x)));
  return nomeSito([...nomi, ...cog].join(" "));
}

(async function () {
  const box = document.getElementById("content");
  let dati, rec = null;
  try { dati = await caricaJSON(URL_TUTTO, "record-gare-riserva.json"); }
  catch (e) { renderState(box, "Impossibile caricare i dati.", true); return; }
  try { rec = await caricaJSON(URL_RECORD, "record-gare-riserva.json"); } catch (e) { rec = null; }

  const C = {}; dati.colonneRisultati.forEach((c, i) => { C[c] = i; });

  // record italiani attuali: data + cognome + misura -> sigla (RI, oppure MP se è una migliore prestazione)
  const attuali = {};
  ((rec && rec.record) || []).forEach(r => {
    const n = numeroDa(r.prest); if (n == null || !r.data) return;
    attuali[r.data + "|" + cognomeDi(r.atleta) + "|" + n.toFixed(2)] = r.mp ? "MP" : "RI";
  });

  const perMan = {};
  dati.risultati.forEach(r => {
    const note = String(r[C.note] || "");
    const sigle = new Set(ORDINE_SIGLE.filter(s => new RegExp("(^|[^=A-Z])" + s + "\\b").test(note)));
    const n = parseFloat(String(r[C.num]).replace(",", "."));
    const k = r[C.data] + "|" + cognomeDi(r[C.nome]) + "|" + (isNaN(n) ? "" : n.toFixed(2));
    if (attuali[k]) sigle.add(attuali[k]);
    if (!sigle.size) return;
    const sigla = ORDINE_SIGLE.find(s => sigle.has(s));   // la più importante: un WR è anche RE e RI
    const a = dati.atleti[r[C.idAtleta]] || [];
    const m = dati.manifestazioni[r[C.idMan]] || [];
    const id = r[C.idMan];
    (perMan[id] = perMan[id] || { id, nome: m[0] || "", inizio: m[1] || r[C.data], fine: m[2] || "", luogo: m[3] || "", righe: [] }).righe.push({
      sigla, spec: r[C.specialita], classe: r[C.classe], sesso: a[2] || r[C.sesso], atleta: nomeCognome(a[0] || r[C.nome]),
      risultato: r[C.risultato], vento: r[C.vento], data: r[C.data]
    });
  });
  const ordData = t => { const x = String(t).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return x ? x[3] + x[2] + x[1] : ""; };
  const man = Object.values(perMan).sort((a, b) => ordData(b.inizio).localeCompare(ordData(a.inizio)));
  man.forEach(g => g.righe.sort((a, b) => ORDINE_SIGLE.indexOf(a.sigla) - ORDINE_SIGLE.indexOf(b.sigla) || confrontaSpecialita(a.spec, b.spec)));

  const fYear = document.getElementById("filter-year");
  [...new Set(man.map(g => String(g.inizio).slice(-4)))].sort().reverse().forEach(y => { const o = document.createElement("option"); o.value = o.textContent = y; fYear.appendChild(o); });

  const quando = g => g.fine && g.fine !== g.inizio ? g.inizio + " – " + g.fine : g.inizio;
  const riga = x => x.sigla + " " + x.spec + " " + x.classe + " " + x.sesso + " " + x.atleta + " " + x.risultato + (x.vento ? " (" + x.vento + ")" : "");

  function render() {
    const q = document.getElementById("search").value.trim().toLowerCase(), y = fYear.value;
    const vis = man.filter(g => (!y || String(g.inizio).endsWith(y)) && (!q || (g.nome + " " + g.luogo + " " + g.righe.map(x => x.atleta).join(" ")).toLowerCase().includes(q)));
    const nRec = vis.reduce((s, g) => s + g.righe.length, 0);
    document.getElementById("count").textContent = vis.length + (vis.length === 1 ? " manifestazione" : " manifestazioni") + " · " + nRec + " record";
    if (!vis.length) { renderState(box, "Nessun record con questi filtri."); return; }
    box.innerHTML = vis.map((g, i) => '<section class="man"><h2><a href="' + linkToGara(g.nome, g.inizio, g.id) + '">' + escapeHtml(g.nome) + '</a></h2>'
      + '<p class="dove">' + escapeHtml(g.luogo) + (g.luogo ? ", " : "") + escapeHtml(quando(g)) + ' &nbsp; <button class="copia" data-i="' + man.indexOf(g) + '">Copia testo</button></p><ul>'
      + g.righe.map(x => '<li><span class="sigla ' + x.sigla + '">' + x.sigla + '</span> ' + escapeHtml(x.spec + " " + x.classe + " " + x.sesso) + ' · <strong>' + escapeHtml(x.atleta) + '</strong> ' + escapeHtml(x.risultato)
        + (x.vento ? ' <span class="muted">(' + escapeHtml(x.vento) + ')</span>' : '') + (g.fine && g.fine !== g.inizio ? ' <span class="muted">· ' + escapeHtml(x.data) + '</span>' : '') + '</li>').join("")
      + '</ul></section>').join("");
    box.querySelectorAll(".copia").forEach(b => b.addEventListener("click", async () => {
      const g = man[+b.dataset.i];
      const testo = g.nome + " – " + g.luogo + ", " + quando(g) + "\n" + g.righe.map(riga).join("\n");
      try { await navigator.clipboard.writeText(testo); b.textContent = "Copiato"; } catch (e) { window.prompt("Copia il testo:", testo); }
      setTimeout(() => { b.textContent = "Copia testo"; }, 1500);
    }));
  }
  document.getElementById("search").addEventListener("input", render);
  fYear.addEventListener("change", render);
  render();
})();
