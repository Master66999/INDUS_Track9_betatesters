/* PrismBench Arena v2 — Suites, Diff Lab, Leaderboard/Analytics, FTS5 Archive, Feedback & Command Palette */
(() => {
  'use strict';

  const ctx = () => window.PrismCtx;
  const FEEDBACK_TAGS = [
    'latency-spike', 'model-gated', 'json-failure', 'indic-nuance',
    'hallucination', 'reasoning-bug', 'tool-format', 'safety-edge', 'great-win',
  ];

  const studio = {
    diffMode: 'lines',
    lastDiff: null,
    archiveFilter: 'all',
    archiveRuns: [],
    selectedTags: new Set(),
    lastReport: null,
    savedReports: [],
    searchTimer: null,
    cmdTimer: null,
  };

  // ── Workspace 2: Torture-Test Suites & Batch Runner ─────────────────────────
  function renderSuites() {
    const { state, $, esc, toast, api, loadRunIntoArena, refreshOverview } = ctx();
    const grid = $('suiteCardsGrid');
    if (!grid) return;
    if (!state.suites.length) {
      grid.innerHTML = `<div class="judge-placeholder">No suites available. Create a custom suite to start batch testing.</div>`;
      return;
    }
    grid.innerHTML = state.suites
      .map(
        (s) => `
      <article class="suite-card">
        <div class="suite-card-head">
          <div>
            <span class="preset-tag">${esc(s.category)}</span>
            <h3 class="suite-name" style="margin-top:6px;">${esc(s.name)}</h3>
          </div>
          <span class="badge ${s.is_builtin ? 'badge-ok' : 'badge-custom'}">${s.is_builtin ? 'BUILT-IN' : 'CUSTOM'} · ${s.prompt_count}P</span>
        </div>
        <p class="suite-desc">${esc(s.description)}</p>
        <div class="suite-prompt-pills">
          ${(s.prompts || []).map((p) => `<span class="tier-tag">${esc(p.label)}</span>`).join('')}
        </div>
        <div class="suite-actions">
          <button type="button" class="btn-secondary" data-run-suite="${s.id}">▶ RUN BATCH (${state.selectedModels.size}M)</button>
          <button type="button" class="btn-micro" data-load-suite-first="${s.id}">LOAD #1 IN ARENA</button>
          ${!s.is_builtin ? `<button type="button" class="btn-micro danger" data-del-suite="${s.id}">DEL</button>` : ''}
        </div>
      </article>`
      )
      .join('');

    grid.querySelectorAll('[data-run-suite]').forEach((btn) => {
      btn.addEventListener('click', () => runBatchSuite(Number(btn.dataset.runSuite)));
    });
    grid.querySelectorAll('[data-load-suite-first]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = state.suites.find((x) => x.id === Number(btn.dataset.loadSuiteFirst));
        if (!s || !s.prompts?.length) return;
        const p = s.prompts[0];
        $('promptInput').value = p.prompt;
        $('systemPromptInput').value = p.system_prompt || '';
        ctx().switchView('arena');
        toast(`Loaded "${p.label}" from ${s.name}`, 'info');
      });
    });
    grid.querySelectorAll('[data-del-suite]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.delSuite);
        try {
          await api(`/api/suites/${id}`, { method: 'DELETE' });
          toast('Custom suite deleted', 'info');
          await refreshOverview();
          renderSuites();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  async function runBatchSuite(suiteId) {
    const { state, $, esc, toast, api, refreshOverview, loadRunIntoArena } = ctx();
    const models = Array.from(state.selectedModels);
    if (!models.length) {
      toast('Select at least one model in Live Arena first.', 'error');
      return;
    }
    const suite = state.suites.find((s) => s.id === suiteId);
    const panel = $('suiteRunnerPanel');
    panel.classList.remove('hidden');
    $('suiteRunnerTitle').textContent = `RUNNING: ${suite ? suite.name : `Suite #${suiteId}`}`;
    $('suiteRunnerMeta').textContent = `${models.length} models · executing batch...`;
    $('suiteRunDot').classList.add('dot-pulse');
    $('suiteMatrixContainer').innerHTML = `<div class="judge-placeholder">Dispatching multi-prompt suite across ${models.map((m) => `<code>${esc(m)}</code>`).join(', ')}...</div>`;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });

    try {
      const data = await api('/api/suite-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suite_id: suiteId,
          models,
          reasoning_effort: state.reasoningEffort,
          temperature: Number($('tempSlider').value),
          max_tokens: Number($('maxTokSlider').value),
        }),
      });
      $('suiteRunDot').classList.remove('dot-pulse');
      $('suiteRunnerTitle').textContent = `MATRIX: ${data.suite.name}`;
      $('suiteRunnerMeta').textContent = `${data.runs_created} prompts × ${data.models.length} models persisted`;

      const headerCols = data.models.map((m) => {
        const ms = data.model_summary[m] || {};
        return `<th>${esc(m)}<br/><span class="mono-dim">${ms.pass_rate_pct ?? 0}% OK · ${Math.round(ms.avg_latency_ms || 0)}ms</span></th>`;
      }).join('');

      const bodyRows = data.matrix.map((row) => {
        const cells = data.models.map((m) => {
          const c = row.cells[m];
          if (!c) return '<td>—</td>';
          if (c.status !== 'ok') {
            return `<td class="matrix-cell-err">ERR ${esc(c.http_code || 'NET')}<br/>${Math.round(c.latency_ms)}ms</td>`;
          }
          if (c.json_valid === false) {
            return `<td class="matrix-cell-warn">JSON FAIL<br/>${Math.round(c.latency_ms)}ms</td>`;
          }
          return `<td class="matrix-cell-ok">OK${c.json_valid === true ? ' · JSON✓' : ''}<br/>${Math.round(c.latency_ms)}ms · ${c.tokens_per_sec}t/s</td>`;
        }).join('');
        return `<tr><td><strong>${esc(row.prompt_label)}</strong><br/><button type="button" class="link-btn" data-inspect-run="${row.run_db_id}">Open Run #${row.run_db_id}</button></td>${cells}</tr>`;
      }).join('');

      $('suiteMatrixContainer').innerHTML = `<div class="table-wrap"><table class="matrix-table"><thead><tr><th>Prompt</th>${headerCols}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
      $('suiteMatrixContainer').querySelectorAll('[data-inspect-run]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const run = await api(`/api/runs/${btn.dataset.inspectRun}`);
          loadRunIntoArena(run);
        });
      });
      await refreshOverview();
      toast(`Batch suite complete: ${data.runs_created} runs saved!`, 'ok');
    } catch (err) {
      $('suiteRunDot').classList.remove('dot-pulse');
      $('suiteMatrixContainer').innerHTML = `<div class="card-error-box">${esc(err.message)}</div>`;
      toast(err.message, 'error');
    }
  }

  function addSuitePromptRow(label = '', tag = 'CUSTOM', prompt = '') {
    const wrap = ctx().$('suitePromptRows');
    const div = document.createElement('div');
    div.className = 'suite-prompt-row';
    div.innerHTML = `
      <div class="suite-prompt-row-top">
        <input type="text" class="cyber-input sp-label" placeholder="Prompt label (e.g. Marathi Idiom)" value="${ctx().esc(label)}" />
        <input type="text" class="cyber-input sp-tag" style="max-width:120px" placeholder="TAG" value="${ctx().esc(tag)}" />
        <button type="button" class="btn-micro danger sp-rm">×</button>
      </div>
      <textarea class="cyber-textarea cyber-textarea-sm sp-text" rows="2" placeholder="Enter torture-test prompt...">${ctx().esc(prompt)}</textarea>
    `;
    div.querySelector('.sp-rm').addEventListener('click', () => div.remove());
    wrap.appendChild(div);
  }

  async function saveCustomSuite() {
    const { $, api, toast, refreshOverview } = ctx();
    const name = $('suiteNameInput').value.trim();
    const category = $('suiteCategoryInput').value.trim() || 'CUSTOM';
    const description = $('suiteDescInput').value.trim();
    const prompts = Array.from($('suitePromptRows').querySelectorAll('.suite-prompt-row')).map((row) => ({
      label: row.querySelector('.sp-label').value.trim() || 'Prompt',
      tag: row.querySelector('.sp-tag').value.trim() || category,
      prompt: row.querySelector('.sp-text').value.trim(),
    })).filter((p) => p.prompt);

    if (!name || !prompts.length) {
      toast('Provide a suite name and at least one prompt.', 'error');
      return;
    }
    try {
      await api('/api/suites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, category, prompts }),
      });
      $('suiteModal').classList.add('hidden');
      $('suiteNameInput').value = '';
      $('suiteDescInput').value = '';
      $('suitePromptRows').innerHTML = '';
      await refreshOverview();
      renderSuites();
      toast(`Created suite "${name}"`, 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ── Workspace 3: Side-by-Side Diff Lab ──────────────────────────────────────
  function populateDiffSelectors(preferredRunId = null) {
    const { state, $, esc } = ctx();
    const runSel = $('diffRunSelect');
    if (!runSel) return;
    if (!state.runs.length) {
      runSel.innerHTML = '<option value="">No runs yet</option>';
      return;
    }
    const targetId = preferredRunId || Number(runSel.value) || state.runs[0].id;
    runSel.innerHTML = state.runs
      .map((r) => `<option value="${r.id}" ${r.id === targetId ? 'selected' : ''}>#${r.id} · ${esc(r.name || r.run_id)} (${r.results?.length || 0}m)</option>`)
      .join('');
    populateDiffModelOptions();
  }

  function populateDiffModelOptions() {
    const { state, $, esc } = ctx();
    const runId = Number($('diffRunSelect').value);
    const run = state.runs.find((r) => r.id === runId);
    const okRes = (run?.results || []).filter((r) => r.status === 'ok');
    const opts = okRes.map((r, i) => `<option value="${r.id}">${esc(r.model)} (${Math.round(r.latency_ms)}ms${r.json_valid === true ? ' · JSON✓' : r.json_valid === false ? ' · JSON✗' : ''})</option>`).join('');
    $('diffLeftSelect').innerHTML = opts || '<option value="">No OK outputs</option>';
    $('diffRightSelect').innerHTML = opts || '<option value="">No OK outputs</option>';
    if (okRes.length >= 2) {
      $('diffLeftSelect').value = String(okRes[0].id);
      $('diffRightSelect').value = String(okRes[1].id);
    }
  }

  async function runDiff() {
    const { $, api, toast } = ctx();
    const leftId = Number($('diffLeftSelect').value);
    const rightId = Number($('diffRightSelect').value);
    if (!leftId || !rightId) {
      toast('Select two successful model outputs to compare.', 'error');
      return;
    }
    try {
      const data = await api(`/api/diff?left_id=${leftId}&right_id=${rightId}`);
      studio.lastDiff = data;
      renderDiff();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderDiff() {
    const { $, esc } = ctx();
    const d = studio.lastDiff;
    if (!d) return;
    const st = d.stats || {};
    const deltaSign = st.word_delta >= 0 ? '+' : '';
    $('diffMetricsStrip').innerHTML = `
      <span class="diff-stat-pill">WORD SIMILARITY <strong class="accent-cyan">${d.similarity_pct}%</strong></span>
      <span class="diff-stat-pill">CHAR SIMILARITY <strong class="accent-magenta">${d.char_similarity_pct}%</strong></span>
      <span class="diff-stat-pill">WORDS <strong>${st.left_words} → ${st.right_words} (${deltaSign}${st.word_delta})</strong></span>
      <span class="diff-stat-pill"><span class="accent-emerald">+${st.added_lines} lines</span> · <span class="accent-crimson">−${st.removed_lines} lines</span></span>
    `;

    const jc = d.json_check || {};
    if (jc.left_valid || jc.right_valid || jc.key_diff) {
      const kd = jc.key_diff;
      let html = `<div><strong>JSON VALIDATOR:</strong> Left: <span class="${jc.left_valid ? 'accent-emerald' : 'accent-crimson'}">${jc.left_valid ? 'VALID' : esc(jc.left_error || 'INVALID')}</span> · Right: <span class="${jc.right_valid ? 'accent-emerald' : 'accent-crimson'}">${jc.right_valid ? 'VALID' : esc(jc.right_error || 'INVALID')}</span></div>`;
      if (kd) {
        html += `<div style="margin-top:6px;">Shared keys: <code>${esc(kd.shared.join(', ') || 'none')}</code> · Only left: <code>${esc(kd.only_left.join(', ') || 'none')}</code> · Only right: <code>${esc(kd.only_right.join(', ') || 'none')}</code></div>`;
        if (kd.value_diffs?.length) {
          html += `<div style="margin-top:6px;"><strong>Value divergences (${kd.value_diffs.length}):</strong> ${kd.value_diffs.map((v) => `<code>${esc(v.key)}</code>: ${esc(JSON.stringify(v.left))} → ${esc(JSON.stringify(v.right))}`).join(' | ')}</div>`;
        }
      }
      $('diffJsonPanel').innerHTML = html;
      $('diffJsonPanel').classList.remove('hidden');
    } else {
      $('diffJsonPanel').classList.add('hidden');
    }

    if (studio.diffMode === 'words') {
      const stream = (d.word_ops || []).map((op) => {
        if (op.type === 'insert') return `<span class="tok-ins">${esc(op.text)}</span>`;
        if (op.type === 'delete') return `<span class="tok-del">${esc(op.text)}</span>`;
        return esc(op.text);
      }).join('');
      $('diffOutputContainer').innerHTML = `<div class="word-diff-stream">${stream}</div>`;
      return;
    }

    const rows = (d.line_ops || []).map((op) => {
      let lHtml = esc(op.left);
      let rHtml = esc(op.right);
      if (op.type === 'replace' && Array.isArray(op.word_ops)) {
        lHtml = op.word_ops.filter((w) => w.type !== 'insert').map((w) => w.type === 'delete' ? `<span class="tok-del">${esc(w.text)}</span>` : esc(w.text)).join('');
        rHtml = op.word_ops.filter((w) => w.type !== 'delete').map((w) => w.type === 'insert' ? `<span class="tok-ins">${esc(w.text)}</span>` : esc(w.text)).join('');
      }
      return `<tr class="diff-row-${op.type}">
        <td class="diff-ln">${op.left_no ?? ''}</td>
        <td class="diff-left">${lHtml}</td>
        <td class="diff-ln">${op.right_no ?? ''}</td>
        <td class="diff-right">${rHtml}</td>
      </tr>`;
    }).join('');
    $('diffOutputContainer').innerHTML = `<table class="diff-table"><thead><tr><th style="width:42px">#</th><th>${esc(d.left_label)}</th><th style="width:42px">#</th><th>${esc(d.right_label)}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ── Workspace 4: Leaderboard & Telemetry Analytics ──────────────────────────
  async function loadAnalytics() {
    const { $, esc, api, toast } = ctx();
    try {
      const data = await api('/api/analytics');
      const lb = data.leaderboard || [];
      $('leaderboardTableWrap').innerHTML = lb.length
        ? `<table class="lb-table">
            <thead><tr><th>#</th><th>MODEL ID</th><th>ELO</th><th>WIN RATE</th><th>AVG LAT</th><th>P95 LAT</th><th>TOK/S</th><th>ERR %</th><th>JSON %</th><th>BUGS</th></tr></thead>
            <tbody>${lb.map((m, i) => `
              <tr>
                <td>${i === 0 ? '👑' : i + 1}</td>
                <td><strong>${esc(m.model_id)}</strong></td>
                <td class="accent-gold"><strong>${m.elo}</strong></td>
                <td>${m.win_rate_pct}% (${m.wins}/${m.judged_appearances})</td>
                <td class="accent-cyan">${Math.round(m.avg_latency_ms)} ms</td>
                <td class="accent-magenta">${Math.round(m.p95_latency_ms)} ms</td>
                <td>${m.avg_tokens_per_sec}</td>
                <td class="${m.error_rate_pct > 0 ? 'accent-crimson' : 'accent-emerald'}">${m.error_rate_pct}%</td>
                <td>${m.json_pass_rate_pct === null ? '—' : `${m.json_pass_rate_pct}%`}</td>
                <td class="${m.flagged_bugs > 0 ? 'accent-crimson' : ''}">${m.flagged_bugs}</td>
              </tr>`).join('')}
            </tbody>
          </table>`
        : '<div class="judge-placeholder">No benchmark data yet.</div>';

      // SVG Avg vs P95 Latency Bar Chart
      renderDualBarSvg($('latencyChartWrap'), lb, 'avg_latency_ms', 'p95_latency_ms', 'ms', 'var(--cyan)', 'var(--magenta)');
      // SVG Tokens/sec Bar Chart
      renderSingleBarSvg($('tpsChartWrap'), lb, 'avg_tokens_per_sec', 't/s', 'var(--emerald)');

      // Error-rate cards
      const ecEntries = Object.entries(data.error_codes || {});
      $('errorBreakdownWrap').innerHTML = `
        <div class="err-card-grid">
          <div class="err-stat-card ${data.summary.total_errors ? 'has-err' : ''}">
            <div class="kpi-label">OVERALL ERR RATE</div>
            <div class="err-stat-big">${data.summary.error_rate_pct}%</div>
            <div class="mono-dim">${data.summary.total_errors} / ${data.summary.total_calls} calls</div>
          </div>
          ${ecEntries.length
            ? ecEntries.map(([code, cnt]) => `<div class="err-stat-card has-err"><div class="kpi-label">${esc(code)}</div><div class="err-stat-big">${cnt}</div><div class="mono-dim">isolated gate</div></div>`).join('')
            : `<div class="err-stat-card"><div class="kpi-label">HTTP GATES</div><div class="err-stat-big accent-emerald">0</div><div class="mono-dim">all clean</div></div>`}
        </div>`;

      // Judge split
      const js = data.judge_sources || {};
      const pCnt = js['sarvam-prism'] || 0;
      const fCnt = js['sarvam-105b-fallback'] || 0;
      const jTotal = Math.max(1, pCnt + fCnt);
      $('judgeSplitWrap').innerHTML = `
        <div class="mono-dim" style="display:flex;justify-content:space-between;">
          <span><strong class="accent-magenta">sarvam-prism:</strong> ${pCnt}</span>
          <span><strong class="accent-gold">105b-fallback:</strong> ${fCnt}</span>
        </div>
        <div class="judge-split-bar">
          <div class="judge-split-prism" style="width:${((pCnt / jTotal) * 100).toFixed(1)}%"></div>
          <div class="judge-split-fb" style="width:${((fCnt / jTotal) * 100).toFixed(1)}%"></div>
        </div>`;

      // 16-week eval activity heatmap
      const hm = data.heatmap || [];
      const activeDays = hm.filter((c) => c.count > 0).length;
      $('heatmapSummary').textContent = `${activeDays} active day${activeDays === 1 ? '' : 's'} / 112d`;
      $('heatmapGrid').innerHTML = hm
        .map((c) => `<div class="hm-cell lvl-${c.level}" title="${c.date}: ${c.count} run${c.count === 1 ? '' : 's'}"></div>`)
        .join('');
    } catch (err) {
      toast(`Analytics error: ${err.message}`, 'error');
    }
  }

  function renderDualBarSvg(container, rows, keyA, keyB, unit, colorA, colorB) {
    if (!rows.length) { container.innerHTML = '<div class="judge-placeholder">No data yet.</div>'; return; }
    const maxVal = Math.max(10, ...rows.map((r) => Math.max(Number(r[keyA] || 0), Number(r[keyB] || 0))));
    const rowH = 38;
    const h = rows.length * rowH + 16;
    const labelW = 165;
    const barMax = 290;
    const svgRows = rows.map((r, i) => {
      const y = i * rowH + 10;
      const wA = Math.max(2, (Number(r[keyA] || 0) / maxVal) * barMax);
      const wB = Math.max(2, (Number(r[keyB] || 0) / maxVal) * barMax);
      const lbl = r.model_id.length > 22 ? r.model_id.slice(0, 21) + '…' : r.model_id;
      return `
        <text x="4" y="${y + 16}" fill="var(--ink)" font-family="JetBrains Mono, monospace" font-size="11">${ctx().esc(lbl)}</text>
        <rect x="${labelW}" y="${y + 3}" width="${wA.toFixed(1)}" height="9" rx="3" fill="${colorA}" />
        <rect x="${labelW}" y="${y + 15}" width="${wB.toFixed(1)}" height="9" rx="3" fill="${colorB}" opacity="0.85" />
        <text x="${labelW + barMax + 8}" y="${y + 12}" fill="var(--ink-dim)" font-family="JetBrains Mono, monospace" font-size="10">${Math.round(r[keyA] || 0)} ${unit}</text>
        <text x="${labelW + barMax + 8}" y="${y + 24}" fill="var(--ink-muted)" font-family="JetBrains Mono, monospace" font-size="10">p95 ${Math.round(r[keyB] || 0)}</text>
      `;
    }).join('');
    container.innerHTML = `<svg viewBox="0 0 545 ${h}" width="100%" style="max-height:${Math.max(150, h)}px">${svgRows}</svg>`;
  }

  function renderSingleBarSvg(container, rows, key, unit, color) {
    if (!rows.length) { container.innerHTML = '<div class="judge-placeholder">No data yet.</div>'; return; }
    const maxVal = Math.max(1, ...rows.map((r) => Number(r[key] || 0)));
    const rowH = 34;
    const h = rows.length * rowH + 16;
    const labelW = 165;
    const barMax = 290;
    const svgRows = rows.map((r, i) => {
      const y = i * rowH + 10;
      const w = Math.max(2, (Number(r[key] || 0) / maxVal) * barMax);
      const lbl = r.model_id.length > 22 ? r.model_id.slice(0, 21) + '…' : r.model_id;
      return `
        <text x="4" y="${y + 17}" fill="var(--ink)" font-family="JetBrains Mono, monospace" font-size="11">${ctx().esc(lbl)}</text>
        <rect x="${labelW}" y="${y + 6}" width="${w.toFixed(1)}" height="14" rx="4" fill="${color}" />
        <text x="${labelW + barMax + 8}" y="${y + 17}" fill="var(--ink-dim)" font-family="JetBrains Mono, monospace" font-size="11">${r[key] || 0} ${unit}</text>
      `;
    }).join('');
    container.innerHTML = `<svg viewBox="0 0 545 ${h}" width="100%" style="max-height:${Math.max(150, h)}px">${svgRows}</svg>`;
  }

  // ── Workspace 5: Run History Archive (FTS5) ─────────────────────────────────
  function populateSuiteFilter() {
    const { state, $, esc } = ctx();
    const sel = $('archiveSuiteFilter');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">All Suites</option>` + state.suites.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    sel.value = prev;
  }

  async function loadArchive() {
    const { $, esc, api, toast, loadRunIntoArena, refreshOverview } = ctx();
    const q = $('archiveSearchInput').value.trim();
    const suiteId = $('archiveSuiteFilter').value;
    try {
      let runs = [];
      if (q) {
        const sdata = await api(`/api/search?q=${encodeURIComponent(q)}&limit=40`);
        const runIds = Array.from(new Set((sdata.results || []).map((r) => r.run_id).filter(Boolean)));
        const fetched = await Promise.all(runIds.slice(0, 20).map((id) => api(`/api/runs/${id}`).catch(() => null)));
        runs = fetched.filter(Boolean);
      } else {
        const params = new URLSearchParams({ limit: '80' });
        if (suiteId) params.set('suite_id', suiteId);
        if (studio.archiveFilter === 'flagged') params.set('flagged_only', 'true');
        if (studio.archiveFilter === 'errors') params.set('errors_only', 'true');
        const data = await api(`/api/runs?${params.toString()}`);
        runs = data.runs || [];
      }
      studio.archiveRuns = runs;
      $('archiveCountMeta').textContent = `${runs.length} run${runs.length === 1 ? '' : 's'}${q ? ` matching "${q}"` : ''}`;

      if (!runs.length) {
        $('archiveList').innerHTML = `<div class="judge-placeholder">No matching runs in SQLite archive.</div>`;
        return;
      }
      $('archiveList').innerHTML = runs.map((r) => {
        const winner = r.judge?.winner_pick?.choice;
        const dt = new Date(r.created_at || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        return `
        <article class="archive-item">
          <div class="archive-item-top">
            <span>${esc(r.run_id)} · ${esc(dt)}</span>
            <span>${r.results?.length || 0} models · avg ${Math.round(r.avg_latency_ms || 0)} ms</span>
          </div>
          <div class="archive-item-title">${esc(r.name || r.run_id)}</div>
          <div class="archive-item-prompt">${esc(r.prompt)}</div>
          <div class="archive-item-foot">
            <div class="card-badges">
              <span class="badge badge-ok">${r.ok_count} OK</span>
              ${r.error_count ? `<span class="badge badge-err">${r.error_count} ERR</span>` : ''}
              ${r.flagged_count ? `<span class="badge badge-bug">🐞 ${r.flagged_count} BUG</span>` : ''}
              ${winner ? `<span class="badge badge-winner">👑 ${esc(winner)}</span>` : ''}
            </div>
            <div class="archive-actions">
              <button type="button" class="btn-micro" data-arch-load="${r.id}">INSPECT</button>
              <button type="button" class="btn-micro" data-arch-diff="${r.id}">DIFF</button>
              <button type="button" class="btn-micro" data-arch-rerun="${r.id}">RE-RUN</button>
              <button type="button" class="btn-micro danger" data-arch-del="${r.id}">DEL</button>
            </div>
          </div>
        </article>`;
      }).join('');

      $('archiveList').querySelectorAll('[data-arch-load]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = studio.archiveRuns.find((x) => x.id === Number(b.dataset.archLoad));
          if (r) loadRunIntoArena(r);
        });
      });
      $('archiveList').querySelectorAll('[data-arch-diff]').forEach((b) => {
        b.addEventListener('click', () => openRunInDiff(Number(b.dataset.archDiff)));
      });
      $('archiveList').querySelectorAll('[data-arch-rerun]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = studio.archiveRuns.find((x) => x.id === Number(b.dataset.archRerun));
          if (!r) return;
          loadRunIntoArena(r);
          ctx().launchArenaRun();
        });
      });
      $('archiveList').querySelectorAll('[data-arch-del]').forEach((b) => {
        b.addEventListener('click', async () => {
          try {
            await api(`/api/runs/${b.dataset.archDel}`, { method: 'DELETE' });
            toast('Deleted run from SQLite archive', 'info');
            await refreshOverview();
            loadArchive();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ── Workspace 6: Sarvam Feedback Composer ───────────────────────────────────
  function renderFeedbackTags() {
    const wrap = ctx().$('feedbackTags');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const tag of FEEDBACK_TAGS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tag-pill${studio.selectedTags.has(tag) ? ' active' : ''}`;
      btn.textContent = `#${tag}`;
      btn.addEventListener('click', () => {
        if (studio.selectedTags.has(tag)) studio.selectedTags.delete(tag);
        else studio.selectedTags.add(tag);
        renderFeedbackTags();
      });
      wrap.appendChild(btn);
    }
  }

  async function loadFeedbackWorkspace() {
    const { state, $, esc, api, loadRunIntoArena, refreshOverview, toast } = ctx();
    $('fbRunsSummary').textContent = `${state.summary.total_runs || state.runs.length} SQLite runs included`;
    $('flaggedEvidenceCount').textContent = `${state.flaggedBugs.length} flagged`;
    $('flaggedEvidenceList').innerHTML = state.flaggedBugs.length
      ? state.flaggedBugs.map((b) => `
          <div class="evidence-item bug">
            <div><strong>${esc(b.model_id)}</strong> · <span>${esc(b.run_uid)}</span></div>
            <div style="margin-top:3px;">${esc(b.bug_note || b.error_msg || 'Flagged for review')}</div>
            <div class="evidence-item-actions"><button type="button" class="link-btn" data-open-bug-run="${b.run_id}">Open Run #${b.run_id}</button></div>
          </div>`).join('')
      : '<div class="mono-dim">No flagged bugs yet. Use 🐞 FLAG BUG on any card in Live Arena.</div>';

    $('flaggedEvidenceList').querySelectorAll('[data-open-bug-run]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const run = await api(`/api/runs/${btn.dataset.openBugRun}`);
        loadRunIntoArena(run);
      });
    });

    try {
      const data = await api('/api/feedback-reports');
      studio.savedReports = data.reports || [];
      $('savedReportsList').innerHTML = studio.savedReports.length
        ? studio.savedReports.map((rep) => `
            <div class="evidence-item">
              <div><strong>${esc(rep.title)}</strong></div>
              <div class="mono-dim">${esc(new Date(rep.created_at).toLocaleString())}</div>
              <div class="evidence-item-actions">
                <button type="button" class="btn-micro" data-rep-load="${rep.id}">PREVIEW</button>
                <a class="btn-micro" style="text-decoration:none" href="/api/export/markdown/${rep.id}">.MD</a>
                <button type="button" class="btn-micro danger" data-rep-del="${rep.id}">DEL</button>
              </div>
            </div>`).join('')
        : '<div class="mono-dim">No saved reports yet.</div>';

      $('savedReportsList').querySelectorAll('[data-rep-load]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rep = studio.savedReports.find((x) => x.id === Number(btn.dataset.repLoad));
          if (!rep) return;
          studio.lastReport = rep;
          $('reportPreview').textContent = rep.markdown;
          $('btnCopyReport').disabled = false;
          $('btnDownloadMd').disabled = false;
        });
      });
      $('savedReportsList').querySelectorAll('[data-rep-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api(`/api/feedback-reports/${btn.dataset.repDel}`, { method: 'DELETE' });
          toast('Deleted saved report', 'info');
          await refreshOverview();
          loadFeedbackWorkspace();
        });
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function generateFeedbackReport() {
    const { $, api, toast, refreshOverview } = ctx();
    try {
      const data = await api('/api/feedback-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: $('feedbackTitleInput').value.trim(),
          tester_notes: $('testerNotesInput').value.trim(),
          tags: Array.from(studio.selectedTags),
          save: true,
        }),
      });
      studio.lastReport = data;
      $('reportPreview').textContent = data.markdown || '';
      $('btnCopyReport').disabled = !data.markdown;
      $('btnDownloadMd').disabled = !data.markdown;
      await refreshOverview();
      loadFeedbackWorkspace();
      toast('Saved & generated Markdown feedback report!', 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ── ⌘K Command Palette (FTS5 Search) ────────────────────────────────────────
  function openCmd() {
    ctx().$('cmdModal').classList.remove('hidden');
    ctx().$('cmdInput').value = '';
    renderCmdDefaults();
    ctx().$('cmdInput').focus();
  }

  function closeCmd() {
    ctx().$('cmdModal').classList.add('hidden');
  }

  function renderCmdDefaults() {
    const { $, switchView, applyTheme, state } = ctx();
    const actions = [
      { label: '⚡ Switch to Live Arena Console', sub: 'Parallel runner & Prism Judge', run: () => switchView('arena') },
      { label: '▦ Open Torture-Test Suites & Batch Runner', sub: `${state.suites.length} suites available`, run: () => switchView('suites') },
      { label: '⇄ Open Side-by-Side Diff Lab', sub: 'Word/line diff & JSON validator', run: () => switchView('diff') },
      { label: '◈ View Leaderboard & Telemetry', sub: 'Elo, P95 latency SVG bars, 16w heatmap', run: () => switchView('analytics') },
      { label: '◷ Browse Run Archive (FTS5)', sub: 'Search all SQLite runs & errors', run: () => switchView('history') },
      { label: '▤ Open Sarvam Feedback Composer', sub: 'Generate Markdown report from flagged bugs', run: () => switchView('feedback') },
      { label: '◐ Toggle Obsidian Carbon / Clean Lab Paper Theme', sub: `Current: ${state.theme}`, run: () => applyTheme(state.theme === 'obsidian' ? 'paper' : 'obsidian', true) },
    ];
    $('cmdResults').innerHTML = '';
    actions.forEach((a) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-item';
      btn.innerHTML = `<div class="cmd-item-head"><span>${a.label}</span><span class="tier-tag">ACTION</span></div><div class="cmd-item-snip">${a.sub}</div>`;
      btn.addEventListener('click', () => { closeCmd(); a.run(); });
      $('cmdResults').appendChild(btn);
    });
  }

  async function runCmdSearch(q) {
    const { $, esc, api, loadRunIntoArena, switchView } = ctx();
    if (!q) { renderCmdDefaults(); return; }
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(q)}&limit=18`);
      const list = $('cmdResults');
      if (!data.results?.length) {
        list.innerHTML = `<div class="judge-placeholder">No FTS5 matches for "${esc(q)}".</div>`;
        return;
      }
      list.innerHTML = data.results.map((r, i) => {
        const snip = esc(r.snippet).replaceAll('[[', '<mark>').replaceAll(']]', '</mark>');
        return `<button type="button" class="cmd-item" data-cmd-idx="${i}">
          <div class="cmd-item-head"><span>${esc(r.title)}</span><span class="tier-tag">${esc(r.entity_type.toUpperCase())}</span></div>
          <div class="cmd-item-snip">${snip}</div>
        </button>`;
      }).join('');
      list.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = data.results[Number(btn.dataset.cmdIdx)];
          closeCmd();
          if (item.run_id) {
            const run = await api(`/api/runs/${item.run_id}`);
            loadRunIntoArena(run);
          } else if (item.entity_type === 'suite') {
            switchView('suites');
          } else if (item.entity_type === 'feedback') {
            switchView('feedback');
          }
        });
      });
    } catch {
      // ignore transient error
    }
  }

  function openRunInDiff(runId) {
    ctx().switchView('diff');
    populateDiffSelectors(runId);
    runDiff();
  }

  function bindStudioEvents() {
    const { $ } = ctx();
    $('btnOpenSuiteModal').addEventListener('click', () => {
      if (!$('suitePromptRows').children.length) addSuitePromptRow('', 'INDIC', '');
      $('suiteModal').classList.remove('hidden');
    });
    $('btnCloseSuiteModal').addEventListener('click', () => $('suiteModal').classList.add('hidden'));
    $('btnCancelSuiteModal').addEventListener('click', () => $('suiteModal').classList.add('hidden'));
    $('btnAddSuitePromptRow').addEventListener('click', () => addSuitePromptRow('', 'CUSTOM', ''));
    $('btnSaveCustomSuite').addEventListener('click', saveCustomSuite);

    $('diffRunSelect').addEventListener('change', populateDiffModelOptions);
    $('btnRunDiff').addEventListener('click', runDiff);
    document.querySelectorAll('#diffModeGroup .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        studio.diffMode = btn.dataset.mode;
        document.querySelectorAll('#diffModeGroup .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderDiff();
      });
    });

    $('btnRefreshAnalytics').addEventListener('click', loadAnalytics);

    $('archiveSearchInput').addEventListener('input', () => {
      clearTimeout(studio.searchTimer);
      studio.searchTimer = setTimeout(loadArchive, 180);
    });
    $('archiveSuiteFilter').addEventListener('change', loadArchive);
    document.querySelectorAll('#archiveFilterGroup .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        studio.archiveFilter = btn.dataset.filter;
        document.querySelectorAll('#archiveFilterGroup .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        loadArchive();
      });
    });

    $('btnGenerateReport').addEventListener('click', generateFeedbackReport);
    $('btnCopyReport').addEventListener('click', () => {
      if (!studio.lastReport?.markdown) return;
      navigator.clipboard.writeText(studio.lastReport.markdown).then(
        () => ctx().toast('Copied Markdown report', 'ok'),
        () => ctx().toast('Clipboard unavailable', 'error')
      );
    });
    $('btnDownloadMd').addEventListener('click', () => {
      if (studio.lastReport?.id) {
        window.location.href = `/api/export/markdown/${studio.lastReport.id}`;
      } else if (studio.lastReport?.markdown) {
        downloadFile(`prismbench-feedback-${Date.now()}.md`, studio.lastReport.markdown, 'text/markdown;charset=utf-8');
      }
    });
    $('btnDownloadJson').addEventListener('click', () => {
      const payload = {
        exported_at: new Date().toISOString(),
        tags: Array.from(studio.selectedTags),
        tester_notes: $('testerNotesInput').value,
        runs: ctx().state.runs,
        flagged_bugs: ctx().state.flaggedBugs,
      };
      downloadFile(`prismbench-runs-${Date.now()}.json`, JSON.stringify(payload, null, 2), 'application/json');
    });

    $('btnOpenCmd').addEventListener('click', openCmd);
    $('btnCloseCmd').addEventListener('click', closeCmd);
    $('cmdModal').addEventListener('click', (ev) => { if (ev.target === $('cmdModal')) closeCmd(); });
    $('cmdInput').addEventListener('input', () => {
      clearTimeout(studio.cmdTimer);
      const q = $('cmdInput').value.trim();
      studio.cmdTimer = setTimeout(() => runCmdSearch(q), 140);
    });
    document.addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        openCmd();
      } else if (ev.key === 'Escape') {
        closeCmd();
        $('flagModal').classList.add('hidden');
        $('suiteModal').classList.add('hidden');
      }
    });
  }

  window.PrismStudio = {
    init() {
      renderFeedbackTags();
      bindStudioEvents();
    },
    onDataRefreshed() {
      renderSuites();
      populateDiffSelectors();
      populateSuiteFilter();
      if (ctx().state.activeView === 'analytics') loadAnalytics();
      if (ctx().state.activeView === 'history') loadArchive();
      if (ctx().state.activeView === 'feedback') loadFeedbackWorkspace();
    },
    onViewActivated(view) {
      if (view === 'suites') renderSuites();
      else if (view === 'diff') { populateDiffSelectors(); if (!studio.lastDiff) runDiff(); }
      else if (view === 'analytics') loadAnalytics();
      else if (view === 'history') loadArchive();
      else if (view === 'feedback') loadFeedbackWorkspace();
    },
    openRunInDiff,
  };
})();
