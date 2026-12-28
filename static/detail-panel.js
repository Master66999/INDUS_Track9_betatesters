/* PrismBench Arena v2 — Rich Above-the-Fold Clinical UI Details + Full Technical Dossier (Track 09) */
(() => {
  'use strict';

  const css = `
    .live-detail-grid {
      max-width: 1440px; margin: 14px auto 0; padding: 0 24px;
      display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px;
    }
    .ld-card {
      background: var(--surface, #fff); border: 1.5px solid var(--border, #CBE5DD);
      border-top: 3.5px solid var(--cyan, #0A7B61); border-radius: 12px;
      padding: 13px 15px; box-shadow: var(--shadow-xs, 0 1px 3px rgba(10,123,97,0.08));
      display: flex; flex-direction: column; gap: 5px;
    }
    .ld-card.sky { border-top-color: var(--magenta, #0284C7); }
    .ld-card.amber { border-top-color: var(--gold, #D97706); }
    .ld-card.emerald { border-top-color: var(--emerald, #059669); }
    .ld-kicker {
      font-family: var(--mono, monospace); font-size: 9.5px; font-weight: 700;
      letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted, #496D63);
    }
    .ld-value { font-family: var(--mono, monospace); font-size: 1.28rem; font-weight: 800; color: var(--ink, #0F2922); line-height: 1.15; }
    .ld-sub { font-size: 11.5px; color: var(--muted, #496D63); line-height: 1.4; }
    .ld-pills { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
    .ld-pill {
      font-family: var(--mono, monospace); font-size: 9.5px; font-weight: 600;
      padding: 2px 7px; border-radius: 999px;
      background: var(--surface-alt, #E7F4F0); border: 1px solid var(--border, #CBE5DD);
      color: var(--ink-soft, #1F443A);
    }
    .ld-pill.live { background: var(--cyan-soft, rgba(10,123,97,0.12)); color: var(--cyan, #0A7B61); border-color: rgba(10,123,97,0.3); }
    .ld-actions {
      max-width: 1440px; margin: 10px auto 0; padding: 0 24px;
      display: flex; gap: 8px; flex-wrap: wrap; align-items: center;
    }
    .ld-jump {
      border: 1px solid var(--border-strong, #9ED0C2); background: var(--surface, #fff); color: var(--cyan, #0A7B61);
      padding: 5px 12px; border-radius: 999px; font-size: 11.5px; font-weight: 700; cursor: pointer;
    }
    .ld-jump:hover { background: var(--cyan, #0A7B61); color: #fff; border-color: var(--cyan, #0A7B61); }
    .ld-jump.primary { background: var(--cyan, #0A7B61); color: #fff; border-color: var(--cyan, #0A7B61); }

    .dossier-wrap { max-width: 1440px; margin: 18px auto 64px; padding: 0 24px; }
    .dossier-shell {
      background: var(--surface, #fff); border: 1.5px solid var(--border, #CBE5DD);
      border-top: 4px solid var(--cyan, #0A7B61); border-radius: 14px;
      box-shadow: var(--shadow-sm, 0 6px 18px -8px rgba(10,123,97,0.18)); overflow: hidden;
    }
    .dossier-head {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 16px 20px; border-bottom: 1px solid var(--border, #CBE5DD);
    }
    .dossier-head h2 { margin: 0; font-size: 1.05rem; font-weight: 800; color: var(--ink, #0F2922); }
    .dossier-head p { margin: 2px 0 0; font-size: 12.5px; color: var(--muted, #496D63); }
    .dossier-tabs { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px 20px; background: var(--surface-alt, #E7F4F0); border-bottom: 1px solid var(--border, #CBE5DD); }
    .dtab {
      border: 1px solid var(--border-strong, #9ED0C2); background: var(--surface, #fff); color: var(--ink-soft, #1F443A);
      padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .dtab.active { background: var(--cyan, #0A7B61); color: #fff; border-color: var(--cyan, #0A7B61); }
    .dossier-body { padding: 18px 20px; }
    .dos-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .dos-card {
      padding: 14px; border-radius: 12px; border: 1px solid var(--border, #CBE5DD);
      background: var(--bg, #F2F9F7); display: flex; flex-direction: column; gap: 6px;
    }
    .dos-card strong { font-family: var(--mono, monospace); font-size: 12.5px; color: var(--ink, #0F2922); }
    .dos-badge {
      display: inline-block; width: fit-content; font-family: var(--mono, monospace);
      font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
      background: var(--cyan-soft, rgba(10,123,97,0.12)); color: var(--cyan, #0A7B61);
    }
    .dos-badge.sky { background: var(--magenta-soft, rgba(2,132,199,0.12)); color: var(--magenta, #0284C7); }
    .dos-badge.warn { background: var(--gold-soft, #FFFBEB); color: var(--gold, #D97706); }
    .dos-pre {
      margin: 8px 0 0; padding: 12px 14px; border-radius: 10px;
      background: var(--surface-alt, #E7F4F0); border: 1px solid var(--border, #CBE5DD);
      font-family: var(--mono, monospace); font-size: 11.5px; line-height: 1.55;
      overflow-x: auto; white-space: pre; color: var(--ink, #0F2922);
    }
    .dos-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .dos-table th { text-align: left; padding: 8px 10px; border-bottom: 1.5px solid var(--border-strong, #9ED0C2); font-family: var(--mono, monospace); font-size: 10.5px; color: var(--muted, #496D63); }
    .dos-table td { padding: 8px 10px; border-bottom: 1px solid var(--border, #CBE5DD); vertical-align: top; }
    .dos-kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .dos-kpi { padding: 10px 12px; border-radius: 10px; background: var(--bg, #F2F9F7); border: 1px solid var(--border, #CBE5DD); text-align: center; }
    .dos-kpi b { display: block; font-family: var(--mono, monospace); font-size: 1.25rem; color: var(--cyan, #0A7B61); }
    .dos-kpi span { font-size: 11px; color: var(--muted, #496D63); }
    .copy-mini { margin-left: auto; border: 1px solid var(--border-strong, #9ED0C2); background: var(--surface, #fff); color: var(--ink, #0F2922); border-radius: 999px; padding: 3px 10px; font-size: 11px; font-weight: 600; cursor: pointer; }
    .snippet-head { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-weight: 700; font-size: 12.5px; }
  `;

  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const ENDPOINTS = [
    ['GET', '/api/health', 'Live status, API key boolean, 7 catalog models, 8 torture presets, SQLite row counts'],
    ['GET', '/api/overview', 'Hydrates Arena, Suites, Archive, Custom Models & Feedback tabs'],
    ['POST', '/api/arena-run', 'Parallel ThreadPoolExecutor runner via chat.completions_v2 (latency, tokens, tok/s, reasoning trace, JSON check)'],
    ['POST', '/api/suite-run', 'Batch execution matrix across all prompts inside a torture-test suite'],
    ['POST', '/api/judge', 'Automated Sarvam Prism rubric judge (noul accuracy_pass, choice winner_pick, score indic_tier) + 105B fallback'],
    ['POST', '/api/diff', 'Synchronized line/word diff & RFC-8259 JSON key comparison between two outputs'],
    ['GET/POST/DEL', '/api/custom-models', 'Register/remove unreleased beta model IDs persisted in SQLite'],
    ['GET/POST/DEL', '/api/suites', 'Browse built-in or create custom multi-prompt eval suites'],
    ['POST', '/api/results/{id}/flag', 'Flag hallucinations, formatting bugs, or latency spikes (indexed in FTS5)'],
    ['POST', '/api/feedback-export', 'Compile paste-ready Markdown report with tables, errors & Prism tallies'],
    ['GET', '/api/analytics', 'Win-rate leaderboard, avg/p95 latency, tok/s, error-gate counts, 16-week eval heatmap'],
    ['GET', '/api/search?q=', 'SQLite FTS5 BM25 search across prompts, outputs, errors, suites & reports'],
    ['GET', '/api/export/csv', 'Download complete raw model_results telemetry matrix as CSV'],
    ['POST', '/api/invention/mutator', 'Adversarial Prompt Mutator: 5 red-team fuzz classes, Jaccard drift & live 105B probe'],
  ];

  const PY_SNIPPET = `from sarvamai import SarvamAI

client = SarvamAI(api_subscription_key="YOUR_SARVAM_API_KEY")

resp = client.chat.completions_v2(
    model="sarvam-105b",
    messages=[{"role": "user", "content": "Explain recursion in Hinglish with 1 analogy."}],
    reasoning_effort="medium",
    temperature=0.4,
    max_tokens=512,
)
print(resp.choices[0].message.content)`;

  const CURL_SNIPPET = `curl -X POST http://127.0.0.1:8009/api/arena-run \\
  -H "Content-Type: application/json" \\
  -d '{"prompt":"Return strictly valid JSON summarizing UPI.","models":["sarvam-105b","sarvam-105b-conversations"],"reasoning_effort":"low","temperature":0.3,"max_tokens":512}'`;

  const ERROR_GUIDE = [
    ['401 Unauthorized', 'Missing or invalid SARVAM_API_KEY', 'Check .env and restart app.py'],
    ['403 Forbidden', 'Beta model gated for this key tier', 'Use sarvam-105b / sarvam-105b-conversations'],
    ['404 Not Found', 'Unknown custom beta model ID', 'Verify spelling inside Beta Slot manager'],
    ['429 Rate Limit', 'Concurrent calls exceeded quota', 'Reduce simultaneous models or batch size'],
    ['Timeout / 502', 'Slow high-effort reasoning or drop', 'Lower max_tokens or reasoning_effort'],
  ];

  function copyText(txt, btn) {
    navigator.clipboard?.writeText(txt);
    const old = btn.textContent;
    btn.textContent = 'Copied ✓';
    setTimeout(() => (btn.textContent = old), 1400);
  }

  async function init() {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    let health = {};
    let analytics = {};
    try {
      [health, analytics] = await Promise.all([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/analytics').then((r) => r.json()),
      ]);
    } catch {}

    const counts = health.db_counts || {};
    const models = health.models || [];
    const presets = health.presets || [];
    const lb = analytics.leaderboard || [];
    const topModel = lb[0] || {};
    const totalResults = counts.model_results ?? 0;

    // 1. ABOVE-THE-FOLD LIVE DETAIL SUMMARY DECK
    const topDeck = document.createElement('section');
    topDeck.className = 'live-detail-grid';
    topDeck.id = 'liveDetailDeck';
    topDeck.innerHTML = `
      <div class="ld-card">
        <span class="ld-kicker">API &amp; Key Status</span>
        <span class="ld-value">${health.api_key_configured ? 'ACTIVE ✓' : 'KEY MISSING'}</span>
        <span class="ld-sub">Endpoint: <code>chat.completions_v2</code> + <code>sarvam-prism</code></span>
        <div class="ld-pills"><span class="ld-pill live">SQLite WAL</span><span class="ld-pill live">FTS5 Search</span><span class="ld-pill">Port 8009</span></div>
      </div>
      <div class="ld-card sky">
        <span class="ld-kicker">Model Catalog &amp; Beta Slots</span>
        <span class="ld-value">${models.length} Models</span>
        <span class="ld-sub">2 Sarvam Flagship + 5 Token Factory Beta + Custom Slot CRUD</span>
        <div class="ld-pills"><span class="ld-pill live">sarvam-105b</span><span class="ld-pill">glm5.3-flash</span><span class="ld-pill">gemma4</span><span class="ld-pill">qwen38-27b</span></div>
      </div>
      <div class="ld-card emerald">
        <span class="ld-kicker">Top Leaderboard Performer</span>
        <span class="ld-value">${esc(topModel.model_id ? topModel.model_id.slice(0, 18) : 'sarvam-105b')}</span>
        <span class="ld-sub">Win rate: <b>${topModel.win_rate_pct ?? '—'}%</b> · Avg lat: <b>${topModel.avg_latency_ms ?? '—'} ms</b></span>
        <div class="ld-pills"><span class="ld-pill live">${totalResults} results logged</span><span class="ld-pill">${counts.benchmark_runs ?? 0} runs</span></div>
      </div>
      <div class="ld-card amber">
        <span class="ld-kicker">Stress-Test Coverage</span>
        <span class="ld-value">${presets.length} Presets · ${counts.test_suites ?? 4} Suites</span>
        <span class="ld-sub">Hinglish, Tamil, Strict JSON, Paradox, Math, Safety, Tool Calls</span>
        <div class="ld-pills"><span class="ld-pill live">5 Fuzz Mutations</span><span class="ld-pill">${counts.feedback_reports ?? 0} reports</span></div>
      </div>
    `;

    // Quick-jump bar directly below the detail deck
    const jumpBar = document.createElement('div');
    jumpBar.className = 'ld-actions';
    jumpBar.innerHTML = `
      <span class="mono-dim" style="margin-right:4px;">QUICK INSPECT:</span>
      <button class="ld-jump primary" data-go-dt="models">Model Catalog &amp; DB</button>
      <button class="ld-jump" data-go-dt="presets">8 Torture Presets</button>
      <button class="ld-jump" data-go-dt="api">14 API Endpoints</button>
      <button class="ld-jump" data-go-dt="sdk">Python &amp; cURL SDK</button>
      <button class="ld-jump" data-go-dt="rubric">Scoring &amp; Error Matrix</button>
      <button class="ld-jump" id="openMutatorQuick">⚡ Open Prompt Mutator</button>
    `;

    const rxStrip = document.getElementById('rxBenchStrip');
    const navEl = document.querySelector('nav.studio-nav');
    const anchor = rxStrip || navEl;
    if (anchor) {
      anchor.insertAdjacentElement('afterend', topDeck);
      topDeck.insertAdjacentElement('afterend', jumpBar);
    }

    // 2. FULL 5-TAB TECHNICAL DOSSIER
    const wrap = document.createElement('section');
    wrap.className = 'dossier-wrap';
    wrap.id = 'clinicalDossier';
    wrap.innerHTML = `
      <div class="dossier-shell">
        <div class="dossier-head">
          <div>
            <h2>℞ Complete Technical Dossier &amp; Evaluation Reference</h2>
            <p>Full model catalog, live SQLite inventory, torture presets, API specs, SDK snippets, rubric formulas &amp; error diagnostics.</p>
          </div>
          <span class="dos-badge">${esc(health.version || 'v2.0.0')} · ${health.api_key_configured ? 'KEY ACTIVE' : 'KEY MISSING'}</span>
        </div>
        <div class="dossier-tabs">
          <button class="dtab active" data-dt="models">Model Catalog &amp; DB</button>
          <button class="dtab" data-dt="presets">8 Torture Presets</button>
          <button class="dtab" data-dt="api">API Reference (14)</button>
          <button class="dtab" data-dt="sdk">Python &amp; cURL SDK</button>
          <button class="dtab" data-dt="rubric">Scoring &amp; Error Matrix</button>
        </div>
        <div class="dossier-body" id="dossierBody"></div>
      </div>
    `;
    const main = document.querySelector('main.shell');
    if (main) main.insertAdjacentElement('afterend', wrap);
    else document.body.appendChild(wrap);

    const body = wrap.querySelector('#dossierBody');

    function renderTab(tab) {
      wrap.querySelectorAll('.dtab').forEach((b) => b.classList.toggle('active', b.dataset.dt === tab));
      if (tab === 'models') {
        const kpis = Object.entries(counts)
          .map(([k, v]) => `<div class="dos-kpi"><b>${esc(v)}</b><span>${esc(k.replace(/_/g, ' '))}</span></div>`)
          .join('');
        const cards = models
          .map((m) => `
            <div class="dos-card">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong>${esc(m.id)}</strong>
                <span class="dos-badge ${m.family === 'Sarvam' ? '' : 'sky'}">${esc(m.tier)}</span>
              </div>
              <div style="font-size:12.5px;color:var(--muted);">${esc(m.description)}</div>
              <div class="mono-dim">Family: ${esc(m.family)} · Default ON: ${m.default_checked ? 'Yes' : 'Optional'}</div>
            </div>`)
          .join('');
        body.innerHTML = `<div class="dos-kpi-row">${kpis}</div><div class="dos-grid">${cards}</div>`;
      } else if (tab === 'presets') {
        body.innerHTML = `<div class="dos-grid">${presets
          .map((p) => `
            <div class="dos-card">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${esc(p.label || p.name || p.id)}</strong>
                <span class="dos-badge warn">${esc(p.category || 'EVAL')}</span>
              </div>
              <div style="font-size:12.5px;color:var(--ink-soft);line-height:1.45;">${esc(p.prompt || '')}</div>
            </div>`)
          .join('')}</div>`;
      } else if (tab === 'api') {
        body.innerHTML = `<div style="overflow-x:auto;"><table class="dos-table"><thead><tr><th>METHOD</th><th>ENDPOINT</th><th>PURPOSE</th></tr></thead><tbody>${ENDPOINTS
          .map(([meth, path, desc]) => `<tr><td><span class="dos-badge">${esc(meth)}</span></td><td><code>${esc(path)}</code></td><td>${esc(desc)}</td></tr>`)
          .join('')}</tbody></table></div>`;
      } else if (tab === 'sdk') {
        body.innerHTML = `
          <div class="snippet-head"><span>Python SDK (<code>sarvamai</code> 0.1.52)</span><button class="copy-mini" id="cpPy">Copy</button></div>
          <pre class="dos-pre">${esc(PY_SNIPPET)}</pre>
          <div class="snippet-head"><span>cURL — Local Arena Run</span><button class="copy-mini" id="cpCurl">Copy</button></div>
          <pre class="dos-pre">${esc(CURL_SNIPPET)}</pre>
        `;
        body.querySelector('#cpPy').onclick = (e) => copyText(PY_SNIPPET, e.target);
        body.querySelector('#cpCurl').onclick = (e) => copyText(CURL_SNIPPET, e.target);
      } else if (tab === 'rubric') {
        body.innerHTML = `
          <div class="dos-grid" style="margin-bottom:14px;">
            <div class="dos-card"><strong>Prism Rubric Schema</strong><div style="font-size:12.5px;">• <b>accuracy_pass</b> (<code>noul</code>): calibrated yes/no probability.<br/>• <b>winner_pick</b> (<code>choice</code>): probability mass across compared models.<br/>• <b>indic_tier</b> (<code>score</code>): ordered scale [poor, fair, strong, exceptional].</div></div>
            <div class="dos-card"><strong>Telemetry Formulas</strong><div style="font-size:12.5px;">• <b>Throughput</b>: completion_tokens ÷ (latency_ms / 1000).<br/>• <b>Jaccard Drift</b>: 1 − |A ∩ B| ÷ |A ∪ B| across word sets.<br/>• <b>P95 Latency</b>: 95th percentile wall-clock duration per model.</div></div>
          </div>
          <table class="dos-table"><thead><tr><th>STATUS</th><th>LIKELY CAUSE</th><th>ACTION</th></tr></thead><tbody>${ERROR_GUIDE
            .map(([s, cause, fix]) => `<tr><td><span class="dos-badge warn">${esc(s)}</span></td><td>${esc(cause)}</td><td>${esc(fix)}</td></tr>`)
            .join('')}</tbody></table>
        `;
      }
    }

    wrap.querySelectorAll('.dtab').forEach((b) => (b.onclick = () => renderTab(b.dataset.dt)));
    jumpBar.querySelectorAll('[data-go-dt]').forEach((b) => {
      b.onclick = () => {
        renderTab(b.dataset.goDt);
        wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
    jumpBar.querySelector('#openMutatorQuick').onclick = () => {
      document.querySelector('.inv-fab')?.click();
    };
    renderTab('models');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
