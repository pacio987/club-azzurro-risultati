// Grafico dei Season Best per anno, nella pagina dell'atleta (sotto la tabella "Season Best per anno").
// Ogni linea è una specialità; il valore è la percentuale del PB in quella specialità
// (corse: PB / SB, salti e lanci: SB / PB), così la linea sale quando la prestazione migliora
// e specialità diverse stanno sullo stesso asse. Si disegna solo per le specialità con almeno
// due stagioni, al massimo quattro (quelle con più stagioni).
(function () {
  const COLORI = ["#257de0", "#f47230", "#00b894", "#f2a600"];
  const MAX_SERIE = 4;

  function percentuale(n) { return n.toFixed(1).replace(".", ","); }

  function preparaSerie(righe) {
    const perSpec = {};
    // solo specialità all'aperto: le indoor restano nella tabella ma non nel grafico
    righe.filter(r => !/^indoor\b/i.test(r.specialita)).forEach(r => { (perSpec[r.specialita] = perSpec[r.specialita] || []).push(r); });
    let specs = Object.keys(perSpec).filter(s => perSpec[s].length >= 2);
    specs.sort((a, b) => (perSpec[b].length - perSpec[a].length) || confrontaSpecialita(a, b));
    specs = specs.slice(0, MAX_SERIE).sort(confrontaSpecialita);
    return specs.map((s, i) => {
      const punti = perSpec[s].slice().sort((a, b) => a.anno.localeCompare(b.anno));
      const tempo = punti[0].tipo === "tempo";
      const valori = punti.map(p => p.valore);
      const pb = tempo ? Math.min(...valori) : Math.max(...valori);
      return {
        specialita: s, colore: COLORI[i], tipo: punti[0].tipo, pb,
        punti: punti.map(p => Object.assign({}, p, { anno: +p.anno, pct: tempo ? pb / p.valore * 100 : p.valore / pb * 100 }))
      };
    });
  }

  function passoAsse(ampiezza) {
    const passi = [1, 2, 4, 5, 10, 20, 25];
    return passi.find(p => ampiezza / p <= 5) || 50;
  }

  function disegna(box, serie) {
    const W = Math.max(300, box.clientWidth), stretto = W < 520;
    const H = stretto ? 230 : 280, L = 44, R = stretto ? 58 : 70, T = 12, B = 28;
    const anni = serie.flatMap(s => s.punti.map(p => p.anno));
    const a0 = Math.min(...anni), a1 = Math.max(...anni);
    const minPct = Math.min(...serie.flatMap(s => s.punti.map(p => p.pct)));
    const passo = passoAsse(100 - minPct);
    const y0 = Math.floor((minPct - 0.5) / passo) * passo;
    const X = a => a0 === a1 ? (L + W - R) / 2 : L + (a - a0) / (a1 - a0) * (W - L - R);
    const Y = p => T + (100 - p) / (100 - y0) * (H - T - B);
    let s = "";
    for (let p = y0; p <= 100.001; p += passo) {
      const pb = Math.abs(p - 100) < 0.001;
      s += `<line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" stroke="${pb ? "#b9b6ad" : "#ecebe6"}" ${pb ? 'stroke-dasharray="4 3"' : ""}/>`
        + `<text x="${L - 8}" y="${Y(p) + 4}" text-anchor="end" class="sb-asse">${pb ? "PB" : p + "%"}</text>`;
    }
    const passoAnni = stretto && a1 - a0 > 6 ? 2 : 1;
    for (let a = a0; a <= a1; a += passoAnni) s += `<text x="${X(a)}" y="${H - 8}" text-anchor="middle" class="sb-asse">${a}</text>`;
    const etichette = [];
    serie.forEach((se, i) => {
      s += `<polyline fill="none" stroke="${se.colore}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${se.punti.map(p => X(p.anno) + "," + Y(p.pct)).join(" ")}"/>`;
      se.punti.forEach((p, j) => {
        s += `<circle cx="${X(p.anno)}" cy="${Y(p.pct)}" r="4.5" fill="${se.colore}" stroke="#fff" stroke-width="2"/>`
          + `<circle class="sb-hit" data-s="${i}" data-p="${j}" cx="${X(p.anno)}" cy="${Y(p.pct)}" r="11" fill="transparent"/>`;
      });
      const ult = se.punti[se.punti.length - 1];
      etichette.push({ testo: se.specialita, x: X(ult.anno) + 9, y: Y(ult.pct) + 4 });
    });
    // etichette a fine linea: se due cadono sullo stesso anno e troppo vicine, si scostano
    etichette.sort((a, b) => a.y - b.y);
    etichette.forEach((e, i) => {
      const prec = etichette.slice(0, i).filter(x => Math.abs(x.x - e.x) < 1).pop();
      if (prec && e.y - prec.y < 14) e.y = prec.y + 14;
      s += `<text x="${e.x}" y="${e.y}" class="sb-etichetta">${escapeHtml(e.testo)}</text>`;
    });
    s += `<line class="sb-guida" pointer-events="none" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/>`;
    box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Season Best per anno, in percentuale del PB">${s}</svg><div class="sb-tip" hidden></div>`;

    const svg = box.querySelector("svg"), tip = box.querySelector(".sb-tip"), guida = box.querySelector(".sb-guida");
    function mostra(el) {
      const se = serie[+el.dataset.s], p = se.punti[+el.dataset.p];
      const cx = +el.getAttribute("cx"), cy = +el.getAttribute("cy");
      tip.innerHTML = `<strong>${escapeHtml(se.specialita)} · SB ${p.anno}</strong><br>`
        + `${escapeHtml(formatRisultato(String(p.valore), se.tipo))} · ${percentuale(p.pct)}% del PB (${escapeHtml(formatRisultato(String(se.pb), se.tipo))})<br>`
        + `${escapeHtml(p.luogo || "")}${p.luogo && p.data ? ", " : ""}${escapeHtml(p.data || "")}`;
      tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let left = cx + 14; if (left + w > W) left = cx - 14 - w; if (left < 0) left = 0;
      let top = cy + 12; if (top + h > H) top = cy - 12 - h;
      tip.style.left = left + "px"; tip.style.top = top + "px";
      guida.setAttribute("x1", cx); guida.setAttribute("x2", cx); guida.setAttribute("visibility", "visible");
    }
    function nascondi() { tip.hidden = true; guida.setAttribute("visibility", "hidden"); }
    svg.querySelectorAll(".sb-hit").forEach(c => {
      c.addEventListener("mouseenter", () => mostra(c));
      c.addEventListener("mouseleave", nascondi);
      c.addEventListener("click", e => { e.stopPropagation(); mostra(c); });
    });
    svg.addEventListener("click", nascondi);
  }

  // HTML del riquadro (titolo, spiegazione, legenda e spazio per il grafico): stringa vuota se non c'è niente da disegnare
  window.graficoSbHtml = function (righe) {
    const serie = preparaSerie(righe);
    if (!serie.length) return "";
    window._serieSb = serie;
    return '<div class="sb-grafico">'
      + '<p class="sb-sub">Ogni linea è una specialità; in alto il PB (100%): la linea sale quando la prestazione migliora. Passa sopra un punto per vedere prestazione, luogo e data.</p>'
      + '<div class="sb-legenda">' + serie.map(s => `<span><i style="background:${s.colore}"></i>${escapeHtml(s.specialita)}</span>`).join("") + "</div>"
      + '<div class="sb-box" id="sb-box"></div></div>';
  };

  // da chiamare dopo aver messo l'HTML nella pagina
  window.disegnaGraficoSb = function () {
    const box = document.getElementById("sb-box"), serie = window._serieSb;
    if (!box || !serie) return;
    disegna(box, serie);
    let attesa;
    window.addEventListener("resize", () => { clearTimeout(attesa); attesa = setTimeout(() => disegna(box, serie), 150); });
  };
})();
