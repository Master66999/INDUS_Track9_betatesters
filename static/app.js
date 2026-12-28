/* PrismBench Arena v2 — Core Observatory Shell & Live Arena Console */
(() => {
  'use strict';

  const state = {
    activeView: 'arena',
    theme: localStorage.getItem('prismbench_theme') || 'obsidian',
    models: [],
    selectedModels: new Set(),
    presets: [],
    suites: [],
    runs: [],
    flaggedBugs: [],
    summary: {},
    activePresetId: null,
    reasoningEffort: 'none',
    currentRun: null,
    isRunning: false,
    tickerHandle: null,
    flagTarget: null,
    apiKeyConfigured: false,
  };

  const $ = (id) => document.getElementById(id);

  function esc(val) {
    return String(val ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function toast(msg, kind = 'info') {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = msg;
    $('toastContainer').appendChild(t);
    setTimeout(() => t.remove(), 3400);
  }

  async function api(url, opts = {}) {
    const resp = await fetch(url, opts);
    const isJson = (resp.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await resp.json() : await resp.text();
    if (!resp.ok) {
      const msg = (data && data.detail) || (data && data.error) || `HTTP ${resp.status}`;
      throw new Error(msg);
    }
    return data;
  }

  function applyTheme(theme, persist = false) {
    state.theme = theme === 'paper' ? 'paper' : 'obsidian';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('prismbench_theme', state.theme);
    $('themeIcon').textContent = state.theme === 'obsidian' ? '☀' : '☾';
    $('themeLabel').textContent = state.theme === 'obsidian' ? 'PAPER' : 'OBSIDIAN';
    if (persist) {
      api('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'theme', value: state.theme }),
      }).catch(() => {});
    }
  }

  function setStatusBanner(msg, isInfo = false) {
    const el = $('statusBanner');
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.toggle('info', isInfo);
    el.classList.remove('hidden');
  }

  function switchView(view) {
    state.activeView = view;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    document.querySelectorAll('.workspace-view').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `view-${view}`);
    });
    if (window.PrismStudio && typeof window.PrismStudio.onViewActivated === 'function') {
      window.PrismStudio.onViewActivated(view);
    }
  }

  function updateKPIs() {
    const s = state.summary || {};
    const totalRuns = s.total_runs ?? state.runs.length;
    $('kpiTotalRuns').textContent = String(totalRuns);
    $('kpiActiveModels').textContent = String(state.selectedModels.size);
    $('kpiFlaggedBugs').textContent = String(s.flagged_bugs ?? state.flaggedBugs.length);
    $('navSuitesCount').textContent = String(state.suites.length);
    $('navRunsCount').textContent = String(totalRuns);
    $('navBugsCount').textContent = String(s.flagged_bugs ?? state.flaggedBugs.length);

    if (s.avg_latency_ms > 0) {
      $('kpiAvgLatency').textContent = `${Math.round(s.avg_latency_ms)} / ${Math.round(s.p95_latency_ms || s.avg_latency_ms)} ms`;
    } else {
      $('kpiAvgLatency').textContent = '-- ms';
    }

    const badge = $('kpiKeyStatus');
    badge.textContent = state.apiKeyConfigured ? 'LIVE' : 'KEY MISSING';
    badge.className = `kpi-badge ${state.apiKeyConfigured ? 'ok' : 'missing'}`;
  }

  function updatePromptStats() {
    const txt = $('promptInput').value || '';
    const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    $('promptStats').textContent = `${txt.length} chars · ${words} words`;
  }

  function renderPresets() {
    const bar = $('presetBar');
    bar.innerHTML = '';
    for (const preset of state.presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-chip${state.activePresetId === preset.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="preset-tag">${esc(preset.tag)}</span><span>${esc(preset.label)}</span>`;
      btn.addEventListener('click', () => {
        state.activePresetId = preset.id;
        $('promptInput').value = preset.prompt;
        $('systemPromptInput').value = preset.system_prompt || '';
        $('activePresetTag').textContent = `PRESET: ${preset.label.toUpperCase()}`;
        $('activePresetTag').classList.remove('hidden');
        updatePromptStats();
        renderPresets();
      });
      bar.appendChild(btn);
    }
  }

  function renderModelChips() {
    const wrap = $('modelChips');
    wrap.innerHTML = '';
    for (const m of state.models) {
      const checked = state.selectedModels.has(m.id);
      const label = document.createElement('label');
      label.className = `model-chip${checked ? ' checked' : ''}${m.is_custom ? ' custom' : ''}`;
      label.title = m.description || m.id;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checked;
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedModels.add(m.id);
        else state.selectedModels.delete(m.id);
        renderModelChips();
        updateKPIs();
      });

      const dot = document.createElement('span');
      dot.className = 'chip-indicator';
      const name = document.createElement('span');
      name.textContent = m.label || m.id;
      const tier = document.createElement('span');
      const tl = String(m.tier || '').toLowerCase();
      tier.className = `tier-tag${m.is_custom ? ' custom-tag' : tl.includes('beta') ? ' beta' : ''}`;
      tier.textContent = m.is_custom ? 'CUSTOM' : m.tier;
      label.append(cb, dot, name, tier);

      if (m.is_custom) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'remove-custom-btn';
        rm.title = `Remove ${m.id}`;
        rm.textContent = '×';
        rm.addEventListener('click', async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          try {
            const data = await api(`/api/custom-models/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
            state.models = data.all_models || [];
            state.selectedModels.delete(m.id);
            renderModelChips();
            toast(`Removed beta slot: ${m.id}`, 'info');
          } catch (err) {
            toast(err.message, 'error');
          }
        });
        label.appendChild(rm);
      }
      wrap.appendChild(label);
    }
    updateKPIs();
  }

  async function addCustomModel() {
    const raw = $('customModelInput').value.trim();
    if (!raw) return;
    try {
      const data = await api('/api/custom-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: raw, display_name: raw, tier_note: 'beta-custom' }),
      });
      state.models = data.all_models || [];
      state.selectedModels.add(raw);
      $('customModelInput').value = '';
      renderModelChips();
      toast(`Saved beta model slot: ${raw}`, 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderLoadingCards(models) {
    const started = performance.now();
    $('arenaGrid').innerHTML = models
      .map(
        (mid, i) => `
      <article class="model-card loading">
        <div class="card-header">
          <div class="card-model-name">${esc(mid)}</div>
          <div class="card-badges"><span class="badge badge-custom" id="ticker-${i}">0.00s</span></div>
        </div>
        <div class="skeleton-body">
          <div class="skel-line" style="width:92%"></div>
          <div class="skel-line" style="width:74%"></div>
          <div class="skel-line" style="width:86%"></div>
          <div class="skel-line" style="width:52%"></div>
        </div>
      </article>`
      )
      .join('');
    if (state.tickerHandle) clearInterval(state.tickerHandle);
    state.tickerHandle = setInterval(() => {
      const elapsed = ((performance.now() - started) / 1000).toFixed(2);
      models.forEach((_, i) => {
        const node = $(`ticker-${i}`);
        if (node) node.textContent = `${elapsed}s`;
      });
    }, 80);
  }

  function stopTicker() {
    if (state.tickerHandle) {
      clearInterval(state.tickerHandle);
      state.tickerHandle = null;
    }
  }

  function openFlagModal(res, run) {
    state.flagTarget = { res, run };
    $('flagModalMeta').textContent = `${res.model} · Run ${run.run_id} (${res.status.toUpperCase()})`;
    $('flagNoteInput').value = res.bug_note || (res.status !== 'ok' ? `HTTP ${res.http_status || 'ERR'}: ${res.error || ''}` : '');
    $('flagModal').classList.remove('hidden');
    $('flagNoteInput').focus();
  }

  function closeFlagModal() {
    $('flagModal').classList.add('hidden');
    state.flagTarget = null;
  }

  async function saveFlag(flagged) {
    if (!state.flagTarget) return;
    const { res } = state.flagTarget;
    try {
      const updated = await api(`/api/results/${res.id}/flag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flagged_bug: flagged, bug_note: $('flagNoteInput').value.trim() }),
      });
      res.flagged_bug = updated.flagged_bug;
      res.bug_note = updated.bug_note;
      closeFlagModal();
      if (state.currentRun) renderArena(state.currentRun);
      await refreshOverview();
      toast(flagged ? `Flagged bug on ${res.model}` : `Cleared flag on ${res.model}`, flagged ? 'ok' : 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderArena(run) {
    if (!run || !Array.isArray(run.results) || !run.results.length) return;
    const winner = run.judge?.winner_pick?.choice || null;
    const customSet = new Set(state.models.filter((m) => m.is_custom).map((m) => m.id));
    $('arenaBatchMeta').textContent = `${run.run_id} · ${run.ok_count} OK / ${run.error_count} ERR · BATCH ${Math.round(run.batch_elapsed_ms)} ms · AVG ${Math.round(run.avg_latency_ms)} ms`;

    $('arenaGrid').innerHTML = run.results
      .map((res, idx) => {
        const isOk = res.status === 'ok';
        const isWinner = isOk && winner && res.model === winner;
        const isCustom = customSet.has(res.model);
        const u = res.usage || {};
        const badges = [];
        if (isWinner) badges.push('<span class="badge badge-winner">👑 WINNER</span>');
        if (res.flagged_bug) badges.push('<span class="badge badge-bug">🐞 FLAGGED</span>');
        if (isCustom) badges.push('<span class="badge badge-custom">CUSTOM</span>');
        if (isOk) {
          badges.push(`<span class="badge badge-ok">OK ${res.http_status || 200}</span>`);
          if (res.json_valid === true) badges.push('<span class="badge badge-json-ok">JSON VALID</span>');
          else if (res.json_valid === false) badges.push('<span class="badge badge-json-bad">JSON INVALID</span>');
        } else {
          badges.push(`<span class="badge badge-err">ERR ${res.http_status || 'NET'}</span>`);
        }

        const reasoningBlock = res.reasoning_content
          ? `<details class="reasoning-details">
               <summary>▸ REASONING TRACE (${res.reasoning_content.length} chars)</summary>
               <pre class="reasoning-pre">${esc(res.reasoning_content)}</pre>
             </details>`
          : '';

        const bodyHtml = isOk
          ? `${reasoningBlock}<div class="card-output${res.json_valid !== null ? ' is-mono' : ''}">${esc(res.text || '(empty response)')}</div>`
          : `<div class="card-error-box">
               <div><strong>${esc(res.http_status ? `HTTP ${res.http_status}` : 'REQUEST ERROR')}</strong>: ${esc(res.error || 'Unknown error')}</div>
               ${res.error_hint ? `<div class="card-error-hint">↳ ${esc(res.error_hint)}</div>` : ''}
             </div>`;

        const bugNoteHtml = res.flagged_bug && res.bug_note
          ? `<div class="bug-note-banner"><strong>BUG NOTE:</strong> ${esc(res.bug_note)}</div>`
          : '';

        const overlap = Number(res.word_overlap_pct || 0);
        const lenRatio = Number(res.length_ratio_pct || 0);

        return `
        <article class="model-card${isWinner ? ' winner' : ''}${isOk ? '' : ' error'}${res.flagged_bug ? ' flagged-card' : ''}">
          <div class="card-header">
            <div class="card-model-name">${esc(res.model)}</div>
            <div class="card-badges">${badges.join('')}</div>
          </div>
          <div class="card-telemetry">
            <div class="metric-box"><span class="metric-k">LATENCY</span><span class="metric-v accent-cyan">${Math.round(res.latency_ms || 0)} ms</span></div>
            <div class="metric-box"><span class="metric-k">TOKENS</span><span class="metric-v">${u.prompt_tokens || 0}/${u.completion_tokens || 0}/${u.total_tokens || 0}</span></div>
            <div class="metric-box"><span class="metric-k">SPEED</span><span class="metric-v accent-magenta">${res.tokens_per_sec || 0} t/s</span></div>
            <div class="metric-box"><span class="metric-k">FINISH</span><span class="metric-v">${esc(res.finish_reason || '--')}</span></div>
          </div>
          ${bodyHtml}
          ${bugNoteHtml}
          <div class="card-footer">
            <div class="spark-row"><span>OVERLAP</span><div class="spark-track"><div class="spark-fill spark-cyan" style="width:${Math.min(100, overlap)}%"></div></div><span>${overlap.toFixed(0)}%</span></div>
            <div class="spark-row"><span>REL LEN</span><div class="spark-track"><div class="spark-fill ${isWinner ? 'spark-gold' : 'spark-magenta'}" style="width:${Math.min(100, lenRatio)}%"></div></div><span>${res.word_count || 0}w</span></div>
            <div class="card-actions">
              ${isOk ? `<button type="button" class="btn-micro" data-copy-idx="${idx}">COPY</button>` : ''}
              <button type="button" class="btn-micro${res.flagged_bug ? ' flagged' : ' danger'}" data-flag-idx="${idx}">${res.flagged_bug ? 'EDIT FLAG' : '🐞 FLAG BUG'}</button>
            </div>
          </div>
        </article>`;
      })
      .join('');

    $('arenaGrid').querySelectorAll('[data-copy-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = run.results[Number(btn.dataset.copyIdx)];
        if (res) {
          navigator.clipboard.writeText(res.text || '').then(
            () => toast(`Copied ${res.model} output`, 'ok'),
            () => toast('Clipboard unavailable', 'error')
          );
        }
      });
    });

    $('arenaGrid').querySelectorAll('[data-flag-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = run.results[Number(btn.dataset.flagIdx)];
        if (res && res.id) openFlagModal(res, run);
      });
    });

    const okCount = run.results.filter((r) => r.status === 'ok' && r.text?.trim()).length;
    $('btnRerunJudge').disabled = okCount === 0;
    $('btnOpenRunInDiff').disabled = okCount < 2;
  }

  function renderJudgeLoading() {
    $('judgeEnginePill').textContent = 'SCORING...';
    $('judgeEnginePill').classList.remove('fallback');
    $('judgeBody').innerHTML = `<div class="judge-placeholder">Querying <code>sarvam-prism</code> calibrated rubric engine...</div>`;
  }

  function renderJudge(judge) {
    if (!judge) {
      $('judgeEnginePill').textContent = 'IDLE';
      $('judgeEnginePill').classList.remove('fallback');
      $('judgeLatencyMeta').textContent = '-- ms';
      $('judgeUsageMeta').textContent = 'in: -- / out: 0';
      $('judgeBody').innerHTML = `<div class="judge-placeholder">No Prism verdict attached to this run yet.</div>`;
      return;
    }

    const isFallback = Boolean(judge.fallback_used);
    $('judgeEnginePill').textContent = judge.engine || (isFallback ? 'sarvam-105b-fallback' : 'sarvam-prism');
    $('judgeEnginePill').classList.toggle('fallback', isFallback);
    $('judgeLatencyMeta').textContent = `${Math.round(judge.latency_ms || 0)} ms`;
    const ju = judge.usage || {};
    $('judgeUsageMeta').textContent = `in: ${ju.input_tokens || 0} / out: ${ju.output_tokens || 0}`;

    const win = judge.winner_pick || { choice: '--', confidence: 0, probabilities: {} };
    const winEntries = Object.entries(win.probabilities || {}).sort((a, b) => b[1] - a[1]);
    const accPct = Math.round(Number(judge.accuracy_pass || 0) * 1000) / 10;
    const accColor = accPct >= 75 ? 'var(--emerald)' : accPct >= 45 ? 'var(--gold)' : 'var(--crimson)';
    const nuance = judge.indic_nuance || { score: 0, max_score: 3, probabilities: {} };
    const tierOrder = ['poor', 'fair', 'strong', 'exceptional'];
    const tierColors = { poor: 'var(--crimson)', fair: 'var(--gold)', strong: 'var(--cyan)', exceptional: 'var(--emerald)' };

    const winnerBars = winEntries
      .map(([mid, p]) => {
        const pct = Math.max(0, Math.min(100, Number(p) * 100));
        const isTop = mid === win.choice;
        return `<div class="prob-row"><span class="prob-label" title="${esc(mid)}">${isTop ? '👑 ' : ''}${esc(mid)}</span><div class="prob-track"><div class="prob-fill ${isTop ? 'spark-gold' : 'spark-cyan'}" style="width:${pct.toFixed(1)}%"></div></div><span class="prob-pct">${pct.toFixed(1)}%</span></div>`;
      })
      .join('');

    const nuanceBars = tierOrder
      .map((tier) => {
        const p = Number((nuance.probabilities || {})[tier] || 0) * 100;
        return `<div class="prob-row"><span class="prob-label">${tier}</span><div class="prob-track"><div class="prob-fill" style="width:${Math.min(100, p).toFixed(1)}%;background:${tierColors[tier]}"></div></div><span class="prob-pct">${p.toFixed(1)}%</span></div>`;
      })
      .join('');

    $('judgeBody').innerHTML = `
      <div class="winner-banner">
        <div class="winner-left"><span class="winner-crown">👑</span><div><div class="winner-label">CALIBRATED WINNER PICK</div><div class="winner-name">${esc(win.choice)}</div></div></div>
        <div class="mono-dim">CONFIDENCE <strong class="accent-gold">${(Number(win.confidence || 0) * 100).toFixed(1)}%</strong></div>
      </div>
      <div class="judge-grid">
        <div class="judge-card"><div class="judge-card-title"><span>WINNER_PICK (CHOICE)</span><span>${winEntries.length} models</span></div>${winnerBars || '<div class="mono-dim">Single model run</div>'}</div>
        <div class="judge-card"><div class="judge-card-title"><span>ACCURACY_PASS (NOUL)</span><span>0–100%</span></div><div class="gauge-big" style="color:${accColor}">${accPct.toFixed(1)}%</div><div class="prob-track" style="height:10px;"><div class="prob-fill" style="width:${Math.min(100, accPct)}%;background:${accColor}"></div></div><div class="mono-dim" style="margin-top:8px;">${accPct >= 75 ? 'PASS — Strong accuracy & format adherence.' : accPct >= 45 ? 'MIXED — Inspect outputs carefully.' : 'FAIL — Notable errors detected.'}</div></div>
        <div class="judge-card"><div class="judge-card-title"><span>INDIC_NUANCE (SCORE)</span><span>${Number(nuance.score || 0).toFixed(2)} / ${Number(nuance.max_score || 3).toFixed(1)}</span></div>${nuanceBars}</div>
      </div>
      <div class="judge-notes">${esc(judge.notes || '')}</div>
      ${isFallback ? `<div class="fallback-notice">⚠ Prism fallback engaged (${esc(judge.fallback_reason || 'unavailable')}). Scored via Sarvam 105B JSON rubric.</div>` : ''}
    `;
  }

  async function runJudgeForCurrentRun() {
    if (!state.currentRun) return;
    const valid = (state.currentRun.results || [])
      .filter((r) => r.status === 'ok' && r.text && r.text.trim())
      .map((r) => ({ model: r.model, text: r.text }));
    if (!valid.length) return;
    renderJudgeLoading();
    try {
      const verdict = await api('/api/judge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_id: state.currentRun.id, prompt: state.currentRun.prompt, responses: valid }),
      });
      state.currentRun.judge = verdict;
      renderJudge(verdict);
      renderArena(state.currentRun);
      await refreshOverview();
      toast(verdict.fallback_used ? 'Judged via Sarvam 105B fallback' : `Prism picked ${verdict.winner_pick.choice}`, 'ok');
    } catch (err) {
      $('judgeEnginePill').textContent = 'ERROR';
      $('judgeBody').innerHTML = `<div class="card-error-box">${esc(err.message)}</div>`;
      toast(err.message, 'error');
    }
  }

  async function launchArenaRun() {
    if (state.isRunning) return;
    const prompt = $('promptInput').value.trim();
    if (!prompt) {
      setStatusBanner('Enter a prompt or pick a torture-test preset first.');
      $('promptInput').focus();
      return;
    }
    const models = Array.from(state.selectedModels);
    if (!models.length) {
      setStatusBanner('Select at least one model (or add a custom beta model slot).');
      return;
    }

    state.isRunning = true;
    setStatusBanner('');
    $('btnRunArena').disabled = true;
    $('btnRerunJudge').disabled = true;
    $('btnRunLabel').textContent = 'RUNNING...';
    $('arenaDot').classList.add('dot-pulse');
    $('arenaBatchMeta').textContent = `DISPATCHING ${models.length} PARALLEL REQUESTS...`;
    renderLoadingCards(models);

    try {
      const data = await api('/api/arena-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          system_prompt: $('systemPromptInput').value.trim() || null,
          preset_id: state.activePresetId,
          models,
          reasoning_effort: state.reasoningEffort,
          temperature: Number($('tempSlider').value),
          max_tokens: Number($('maxTokSlider').value),
        }),
      });
      stopTicker();
      state.currentRun = data;
      renderArena(data);
      if ($('autoJudgeCheck').checked && data.ok_count > 0) {
        await runJudgeForCurrentRun();
      } else {
        renderJudge(null);
      }
      await refreshOverview();
      toast(`Arena run persisted: ${data.ok_count} OK, ${data.error_count} ERR`, data.error_count ? 'info' : 'ok');
    } catch (err) {
      stopTicker();
      setStatusBanner(err.message || 'Arena run failed.');
      $('arenaBatchMeta').textContent = 'RUN FAILED';
      toast(err.message || 'Arena error', 'error');
    } finally {
      state.isRunning = false;
      $('btnRunArena').disabled = false;
      $('btnRunLabel').textContent = '⚡ RUN ARENA';
      $('arenaDot').classList.remove('dot-pulse');
    }
  }

  function loadRunIntoArena(run, shouldScroll = true) {
    state.currentRun = run;
    $('promptInput').value = run.prompt || '';
    $('systemPromptInput').value = run.system_prompt || '';
    state.activePresetId = run.preset_id || null;
    if (run.params?.reasoning_effort) {
      state.reasoningEffort = run.params.reasoning_effort;
      document.querySelectorAll('#reasoningEffortGroup .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.effort === state.reasoningEffort);
      });
    }
    updatePromptStats();
    renderArena(run);
    renderJudge(run.judge || null);
    switchView('arena');
    if (shouldScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function refreshOverview() {
    const data = await api('/api/overview');
    state.apiKeyConfigured = Boolean(data.api_key_configured);
    state.models = data.models || [];
    state.presets = data.presets || [];
    state.suites = data.suites || [];
    state.runs = data.recent_runs || [];
    state.flaggedBugs = data.flagged_bugs || [];
    state.summary = data.summary || {};

    if (state.selectedModels.size === 0) {
      state.models.filter((m) => m.default_checked).forEach((m) => state.selectedModels.add(m.id));
    }
    if (data.settings?.theme && !localStorage.getItem('prismbench_theme')) {
      applyTheme(data.settings.theme, false);
    }
    updateKPIs();
    renderPresets();
    renderModelChips();
    if (!state.currentRun && state.runs.length) {
      loadRunIntoArena(state.runs[0], false);
    }
    if (window.PrismStudio && typeof window.PrismStudio.onDataRefreshed === 'function') {
      window.PrismStudio.onDataRefreshed();
    }
  }

  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    $('btnThemeToggle').addEventListener('click', () => {
      applyTheme(state.theme === 'obsidian' ? 'paper' : 'obsidian', true);
    });
    $('promptInput').addEventListener('input', () => {
      updatePromptStats();
      if (!state.presets.some((p) => p.prompt === $('promptInput').value)) {
        state.activePresetId = null;
        $('activePresetTag').classList.add('hidden');
        renderPresets();
      }
    });
    $('promptInput').addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        ev.preventDefault();
        launchArenaRun();
      }
    });
    $('btnToggleSystem').addEventListener('click', () => {
      const hidden = $('systemPromptWrap').classList.toggle('hidden');
      $('btnToggleSystem').textContent = hidden ? '+ SYSTEM PROMPT' : '− SYSTEM PROMPT';
    });
    $('btnSelectDefaults').addEventListener('click', () => {
      state.selectedModels = new Set(state.models.filter((m) => m.default_checked).map((m) => m.id));
      renderModelChips();
    });
    $('btnSelectAllModels').addEventListener('click', () => {
      state.selectedModels = new Set(state.models.map((m) => m.id));
      renderModelChips();
    });
    $('btnClearModels').addEventListener('click', () => {
      state.selectedModels.clear();
      renderModelChips();
    });
    $('btnAddCustomModel').addEventListener('click', addCustomModel);
    $('customModelInput').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        addCustomModel();
      }
    });
    document.querySelectorAll('#reasoningEffortGroup .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reasoningEffort = btn.dataset.effort;
        document.querySelectorAll('#reasoningEffortGroup .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
    $('tempSlider').addEventListener('input', () => { $('tempVal').textContent = Number($('tempSlider').value).toFixed(1); });
    $('maxTokSlider').addEventListener('input', () => { $('maxTokVal').textContent = $('maxTokSlider').value; });
    $('btnRunArena').addEventListener('click', launchArenaRun);
    $('btnRerunJudge').addEventListener('click', runJudgeForCurrentRun);
    $('btnOpenRunInDiff').addEventListener('click', () => {
      if (state.currentRun && window.PrismStudio) {
        window.PrismStudio.openRunInDiff(state.currentRun.id);
      }
    });
    $('btnCloseFlagModal').addEventListener('click', closeFlagModal);
    $('btnSaveFlagResult').addEventListener('click', () => saveFlag(true));
    $('btnUnflagResult').addEventListener('click', () => saveFlag(false));
  }

  window.PrismCtx = {
    state,
    $,
    esc,
    toast,
    api,
    switchView,
    applyTheme,
    loadRunIntoArena,
    refreshOverview,
    launchArenaRun,
  };

  async function init() {
    applyTheme(state.theme, false);
    bindEvents();
    if (window.PrismStudio && typeof window.PrismStudio.init === 'function') {
      window.PrismStudio.init();
    }
    try {
      await refreshOverview();
    } catch (err) {
      setStatusBanner(`Failed to connect to PrismBench API: ${err.message}`);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
