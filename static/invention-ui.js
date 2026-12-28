/* Signature Invention Lab Drawer — Track 09 (Prompt Mutator Lab) */
(() => {
  'use strict';
  const TRACK = '09';
  const ACCENT = '#F59E0B';
  const BG = '#111114';
  const INK = '#FAFAFA';
  const NAME = 'Prompt Mutator Lab';
  const SUB = 'Adversarial red-team fuzzing & robustness probe';

  const css = `
    .inv-fab {
      position: fixed; right: 20px; bottom: 20px; z-index: 9990;
      display: inline-flex; align-items: center; gap: 8px;
      padding: 10px 16px; border-radius: 999px; border: 2px solid ${ACCENT};
      background: ${BG}; color: ${INK}; font: 700 13px/1 system-ui, sans-serif;
      box-shadow: 0 10px 28px -8px rgba(0,0,0,0.45); cursor: pointer;
      transition: transform 0.14s ease;
    }
    .inv-fab:hover { transform: translateY(-2px) scale(1.03); }
    .inv-fab i { width: 9px; height: 9px; border-radius: 50%; background: ${ACCENT}; display: inline-block; }
    .inv-backdrop {
      position: fixed; inset: 0; z-index: 9995; background: rgba(0,0,0,0.58);
      backdrop-filter: blur(4px); display: grid; place-items: center; padding: 18px;
    }
    .inv-modal {
      width: min(760px, 100%); max-height: 88vh; overflow-y: auto;
      background: ${BG}; color: ${INK}; border: 2px solid ${ACCENT};
      border-radius: 16px; padding: 20px 22px; font-family: system-ui, -apple-system, sans-serif;
      box-shadow: 0 24px 64px -20px rgba(0,0,0,0.65);
    }
    .inv-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; border-bottom:1px solid rgba(128,128,128,0.28); padding-bottom:12px; margin-bottom:14px; }
    .inv-head h3 { margin:0; font-size:1.25rem; }
    .inv-head p { margin:3px 0 0; opacity:0.76; font-size:0.84rem; }
    .inv-close { border:1px solid rgba(128,128,128,0.35); background:transparent; color:${INK}; width:32px; height:32px; border-radius:8px; cursor:pointer; font-size:18px; }
    .inv-btn { background:${ACCENT}; color:#fff; border:none; border-radius:8px; padding:8px 14px; font-weight:700; cursor:pointer; font-size:0.84rem; }
    .inv-btn.dark { color:#0b0d12; }
    .inv-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px; }
    .inv-inp { flex:1; min-width:180px; padding:8px 10px; border-radius:8px; border:1px solid rgba(128,128,128,0.4); background:rgba(128,128,128,0.08); color:${INK}; font:inherit; }
    .inv-box { padding:12px 14px; border-radius:10px; border:1px solid rgba(128,128,128,0.28); background:rgba(128,128,128,0.06); margin-bottom:10px; font-size:0.88rem; line-height:1.5; }
    .inv-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px; margin-bottom:12px; }
    .inv-kpi { padding:10px 12px; border-radius:10px; border:1px solid rgba(128,128,128,0.25); background:rgba(128,128,128,0.06); }
    .inv-kpi strong { display:block; font-size:1.25rem; color:${ACCENT}; }
    .inv-kpi span { font-size:0.74rem; opacity:0.75; }
    .inv-svg { width:100%; height:170px; display:block; margin:8px 0; }
  `;

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function sparkSvg(pts, keyA, keyB, labelA, labelB) {
    if (!pts || !pts.length) return '';
    const maxV = Math.max(10, ...pts.map((p) => Math.max(p[keyA] || 0, keyB ? (p[keyB] || 0) : 0)));
    const W = 680, H = 150, pad = 22;
    const toXY = (i, v) => `${(pad + (i / Math.max(1, pts.length - 1)) * (W - pad * 2)).toFixed(1)},${(H - pad - (v / maxV) * (H - pad * 2)).toFixed(1)}`;
    const lineA = pts.map((p, i) => toXY(i, p[keyA] || 0)).join(' ');
    const lineB = keyB ? pts.map((p, i) => toXY(i, p[keyB] || 0)).join(' ') : '';
    return `<svg class="inv-svg" viewBox="0 0 ${W} ${H}">
      <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="rgba(128,128,128,0.35)"/>
      <polyline fill="none" stroke="${ACCENT}" stroke-width="3" points="${lineA}"/>
      ${lineB ? `<polyline fill="none" stroke="#10B981" stroke-width="2.5" stroke-dasharray="5 3" points="${lineB}"/>` : ''}
      <text x="${pad}" y="14" font-size="11" fill="${ACCENT}">${esc(labelA)}</text>
      ${labelB ? `<text x="${W - pad}" y="14" text-anchor="end" font-size="11" fill="#10B981">${esc(labelB)}</text>` : ''}
    </svg>`;
  }

  function radarSvg(axes) {
    const cx = 140, cy = 92, r = 64;
    const pts = axes.map((a, i) => {
      const ang = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
      const rr = (a.score / 100) * r;
      return `${(cx + Math.cos(ang) * rr).toFixed(1)},${(cy + Math.sin(ang) * rr).toFixed(1)}`;
    }).join(' ');
    const ring = axes.map((a, i) => {
      const ang = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
      return `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(ang) * r).toFixed(1)}" y2="${(cy + Math.sin(ang) * r).toFixed(1)}" stroke="rgba(128,128,128,0.3)"/>
              <text x="${(cx + Math.cos(ang) * (r + 18)).toFixed(1)}" y="${(cy + Math.sin(ang) * (r + 13)).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="${INK}">${esc(a.label)} ${a.score}%</text>`;
    }).join('');
    return `<svg viewBox="0 0 280 185" style="width:100%;max-width:340px;margin:0 auto;display:block;"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(128,128,128,0.25)"/>${ring}<polygon points="${pts}" fill="${ACCENT}" fill-opacity="0.28" stroke="${ACCENT}" stroke-width="2.5"/></svg>`;
  }

  async function renderBody(body) {
    body.innerHTML = `<div class="inv-box">Running ${esc(NAME)} engine…</div>`;
    try {
      if (TRACK === '01') {
        const d = await (await fetch('/api/invention/decay-twin')).json();
        body.innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>${d.avg_stability_days}d</strong><span>Avg Stability</span></div><div class="inv-kpi"><strong>${d.total_cards}</strong><span>Cards Modeled</span></div><div class="inv-kpi"><strong>R(t)</strong><span>${esc(d.formula)}</span></div></div>`
          + sparkSvg(d.curve, 'skip_pct', 'review_pct', 'Skip Decay %', 'Reinforced %')
          + `<div class="inv-box"><strong>Top Memory-Cliff Cards:</strong><ul>` + (d.cliff_cards || []).map((c) => `<li><strong>${esc(c.front)}</strong> — ${c.recall_7d_pct}% in 7d (${esc(c.risk)})</li>`).join('') + `</ul></div>`
          + `<button class="inv-btn" id="invActionBtn">Weave Mnemo-Chain Story (Sarvam 105B)</button><div id="invOut" style="margin-top:10px;"></div>`;
        body.querySelector('#invActionBtn').onclick = async () => {
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">Generating memory-palace story…</div>`;
          const r = await (await fetch('/api/invention/mnemo-chain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">${esc(r.story || r.error)}</div>`;
        };
      } else if (TRACK === '02') {
        const d = await (await fetch('/api/invention/oracle')).json();
        body.innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>${d.acwr}</strong><span>ACWR (${esc(d.zone)})</span></div><div class="inv-kpi"><strong>${Math.round(d.acute_7d_kg)} kg</strong><span>7d Acute Load</span></div><div class="inv-kpi"><strong>${Math.round(d.chronic_weekly_kg)} kg</strong><span>28d Avg / Wk</span></div></div>`
          + `<div class="inv-box"><strong>Prescription:</strong> ${esc(d.advice)}</div>`
          + `<div class="inv-box"><strong>Epley Est. 1RM Projections:</strong><ul>` + (d.lifts || []).map((l) => `<li><strong>${esc(l.exercise)}</strong>: ${l.est_1rm} kg est. 1RM (Next: ${l.next_target_2p5} kg)</li>`).join('') + `</ul></div>`
          + `<button class="inv-btn dark" id="invActionBtn">Generate Auto-Regulated Briefing (105B)</button><div id="invOut" style="margin-top:10px;"></div>`;
        body.querySelector('#invActionBtn').onclick = async () => {
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">Synthesizing briefing…</div>`;
          const r = await (await fetch('/api/invention/oracle-brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">${esc(r.coach_script)}</div>`;
        };
      } else if (TRACK === '03') {
        body.innerHTML = `<div class="inv-row"><input class="inv-inp" id="invItem" value="Flagship Smartphone" placeholder="Item"/><input class="inv-inp" id="invPrice" type="number" value="65000" placeholder="₹ Price"/><input class="inv-inp" id="invYears" type="number" value="10" min="1" max="25" style="max-width:90px"/><button class="inv-btn" id="invSimBtn">Simulate 1,000 Paths</button></div><div id="invOut"></div>`;
        const run = async (letter = false) => {
          const payload = { item: body.querySelector('#invItem').value, price_inr: Number(body.querySelector('#invPrice').value || 10000), years: Number(body.querySelector('#invYears').value || 10) };
          const d = await (await fetch(letter ? '/api/invention/future-letter' : '/api/invention/time-machine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>₹${Number(d.p50_inr).toLocaleString()}</strong><span>Median (P50)</span></div><div class="inv-kpi"><strong>₹${Number(d.p90_inr).toLocaleString()}</strong><span>Bull Case (P90)</span></div><div class="inv-kpi"><strong>${d.life_energy_hours} hrs</strong><span>Work Life-Energy</span></div></div>`
            + sparkSvg(d.bands, 'p90', 'p50', 'P90 Wealth ₹', 'P50 Median ₹')
            + (d.letter ? `<div class="inv-box"><strong>Letter from ${2026 + d.years} You:</strong><br/>${esc(d.letter)}</div>` : `<button class="inv-btn" id="invLetterBtn">Read Letter From Future Self (105B)</button>`);
          const lb = body.querySelector('#invLetterBtn'); if (lb) lb.onclick = () => run(true);
        };
        body.querySelector('#invSimBtn').onclick = () => run(false);
        run(false);
      } else if (TRACK === '04') {
        const d = await (await fetch('/api/invention/blindspot-radar')).json();
        body.innerHTML = radarSvg(d.axes || [])
          + `<div class="inv-grid"><div class="inv-kpi"><strong>${esc(d.weakest?.label)}</strong><span>Blindspot (${d.weakest?.score}%)</span></div><div class="inv-kpi"><strong>${esc(d.strongest?.label)}</strong><span>Peak (${d.strongest?.score}%)</span></div><div class="inv-kpi"><strong>${d.blindspot_gap} pts</strong><span>Imbalance Gap</span></div></div>`
          + `<button class="inv-btn" id="invActionBtn">Generate 5-Min Targeted Boss Drill (105B)</button><div id="invOut" style="margin-top:10px;"></div>`;
        body.querySelector('#invActionBtn').onclick = async () => {
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">Crafting boss drill…</div>`;
          const r = await (await fetch('/api/invention/boss-drill', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weak_area: d.weakest?.label || 'Recall' }) })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-box" style="white-space:pre-wrap;">${esc(r.drill)}</div>`;
        };
      } else if (TRACK === '05') {
        const load = async (energy) => {
          const d = await (await fetch(`/api/invention/momentum-seq?energy=${energy}`)).json();
          body.innerHTML = `<div class="inv-row"><span style="font-weight:600;">Energy:</span><button class="inv-btn" data-en="low">Low</button><button class="inv-btn" data-en="medium">Medium</button><button class="inv-btn" data-en="high">High</button><button class="inv-btn" id="invScriptBtn">Start Script (105B)</button></div>`
            + sparkSvg(d.curve, 'completion_prob_pct', null, 'Completion Probability %', '')
            + `<div class="inv-box"><strong>Optimal Zeigarnik Chain:</strong><ol>` + (d.sequence || []).map((t) => `<li><strong>${esc(t.title)}</strong> (${t.estimate_min}m · score ${t.momentum_score})</li>`).join('') + `</ol></div><div id="invOut"></div>`;
          body.querySelectorAll('[data-en]').forEach((b) => { b.onclick = () => load(b.dataset.en); });
          body.querySelector('#invScriptBtn').onclick = async () => {
            const r = await (await fetch('/api/invention/start-script', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current_energy: energy }) })).json();
            body.querySelector('#invOut').innerHTML = `<div class="inv-box">${esc(r.script)}</div>`;
          };
        };
        load('medium');
      } else if (TRACK === '06') {
        const d = await (await fetch('/api/invention/bond-capsule')).json();
        body.innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>${d.avg_warmth_pct}%</strong><span>Avg Circle Warmth</span></div><div class="inv-kpi"><strong>${(d.contacts || []).length}</strong><span>Tracked Bonds</span></div></div>`
          + `<div class="inv-box">` + (d.contacts || []).map((c) => `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span><strong>${esc(c.name)}</strong> (${esc(c.relation)})</span><span>${c.warmth_pct}% · ${c.gap_days}d gap</span></div>`).join('') + `</div>`
          + `<button class="inv-btn" id="invActionBtn">Weave Living Family Chronicle (105B)</button><div id="invOut" style="margin-top:10px;"></div>`;
        body.querySelector('#invActionBtn').onclick = async () => {
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">Writing chronicle chapter…</div>`;
          const r = await (await fetch('/api/invention/family-chronicle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-box">${esc(r.chronicle)}</div>`;
        };
      } else if (TRACK === '07') {
        body.innerHTML = `<textarea class="inv-inp" id="invDraft" rows="4" style="width:100%;margin-bottom:8px;">I built 9 full-stack Sarvam AI apps in one weekend. Everyone talks about vector databases. SQLite FTS5 handled every query in under 4ms. Want to see the exact architecture?</textarea><div class="inv-row"><button class="inv-btn" id="invScanBtn">Scan Attention Decay</button><button class="inv-btn" id="invPatchBtn">Patch Drop-Off (105B)</button></div><div id="invOut"></div>`;
        const run = async (patch = false) => {
          const d = await (await fetch(patch ? '/api/invention/patch-dropoff' : '/api/invention/seismograph', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft: body.querySelector('#invDraft').value }) })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>${d.avg_retention_pct}%</strong><span>Avg Retention</span></div><div class="inv-kpi"><strong>Line #${d.dropoff_line?.index || 1}</strong><span>Weakest Drop-Off</span></div></div>`
            + sparkSvg(d.points, 'retention_pct', null, 'Sentence Retention %', '')
            + (d.patches?.length ? `<div class="inv-box"><strong>3 Viral Patches:</strong><br/>${d.patches.map(esc).join('<br/>')}</div>` : '');
        };
        body.querySelector('#invScanBtn').onclick = () => run(false);
        body.querySelector('#invPatchBtn').onclick = () => run(true);
        run(false);
      } else if (TRACK === '08') {
        body.innerHTML = `<textarea class="inv-inp" id="invNotice" rows="4" style="width:100%;margin-bottom:8px;">URGENT: Your electricity connection will be disconnected within 7 days unless arrears of Rs. 4,850 and late fee penalty are paid immediately.</textarea><div class="inv-row"><button class="inv-btn" id="invXrayBtn">Run Clause X-Ray</button><button class="inv-btn" id="invRightsBtn">Citizen Rights Brief (105B)</button></div><div id="invOut"></div>`;
        const run = async (rights = false) => {
          const d = await (await fetch(rights ? '/api/invention/rights-brief' : '/api/invention/clause-xray', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: body.querySelector('#invNotice').value }) })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>${d.risk_score}/100</strong><span>Clause Risk Score</span></div><div class="inv-kpi"><strong>${(d.findings || []).length}</strong><span>Trap Clauses</span></div><div class="inv-kpi"><strong>${esc((d.amounts_detected || ['—'])[0])}</strong><span>Flagged Amount</span></div></div>`
            + `<div class="inv-box"><strong>Deadline Domino Chain:</strong><br/>` + (d.domino_chain || []).map((x) => `<strong>${esc(x.day)}</strong> — ${esc(x.event)}: ${esc(x.action)}`).join('<br/>') + `</div>`
            + (d.rights_summary ? `<div class="inv-box" style="white-space:pre-wrap;">${esc(d.rights_summary)}</div>` : '');
        };
        body.querySelector('#invXrayBtn').onclick = () => run(false);
        body.querySelector('#invRightsBtn').onclick = () => run(true);
        run(false);
      } else if (TRACK === '09') {
        body.innerHTML = `<div class="inv-row"><input class="inv-inp" id="invSeed" value="Explain recursion simply to a beginner."/><button class="inv-btn dark" id="invMutBtn">Mutate Prompt</button><button class="inv-btn dark" id="invProbeBtn">Fuzz + Live Probe (105B)</button></div><div id="invOut"></div>`;
        const run = async (probe = false) => {
          const d = await (await fetch('/api/invention/mutator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: body.querySelector('#invSeed').value, run_probe: probe }) })).json();
          body.querySelector('#invOut').innerHTML = `<div class="inv-grid"><div class="inv-kpi"><strong>${d.mutation_count}</strong><span>Adversarial Mutations</span></div><div class="inv-kpi"><strong>${d.avg_divergence_pct}%</strong><span>Avg Lexical Drift</span></div></div>`
            + (d.mutations || []).map((m) => `<div class="inv-box"><strong>${esc(m.kind)}</strong> · drift ${m.divergence_pct}%<br/><code>${esc(m.prompt)}</code>${m.probe_output ? `<div style="margin-top:6px;opacity:0.85;">→ <em>${esc(m.probe_ms || 0)}ms:</em> ${esc(m.probe_output)}</div>` : ''}</div>`).join('');
        };
        body.querySelector('#invMutBtn').onclick = () => run(false);
        body.querySelector('#invProbeBtn').onclick = () => run(true);
        run(false);
      }
    } catch (e) {
      body.innerHTML = `<div class="inv-box">Error: ${esc(e.message)}</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'inv-fab';
    fab.innerHTML = `<i></i><span>⚡ ${esc(NAME)}</span>`;
    document.body.appendChild(fab);

    fab.onclick = () => {
      const bd = document.createElement('div');
      bd.className = 'inv-backdrop';
      bd.innerHTML = `<div class="inv-modal"><div class="inv-head"><div><h3>⚡ ${esc(NAME)}</h3><p>${esc(SUB)}</p></div><button class="inv-close" aria-label="Close">×</button></div><div id="invBody"></div></div>`;
      bd.querySelector('.inv-close').onclick = () => bd.remove();
      bd.onclick = (e) => { if (e.target === bd) bd.remove(); };
      document.body.appendChild(bd);
      renderBody(bd.querySelector('#invBody'));
    };
  });
})();
