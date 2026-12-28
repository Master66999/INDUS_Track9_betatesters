/* PrismBench Arena v2 — Pharmacy Rx Clinical Bench Strip (zero backend coupling) */
(() => {
  'use strict';

  function injectRxBenchStrip() {
    const nav = document.querySelector('nav.studio-nav');
    if (!nav || document.getElementById('rxBenchStrip')) return;
    const strip = document.createElement('div');
    strip.id = 'rxBenchStrip';
    strip.className = 'rx-bench-strip';
    strip.innerHTML = `
      <div class="rx-bench-card">
        <div class="rx-bench-left">
          <div class="rx-badge-sym" aria-hidden="true">℞</div>
          <div>
            <div class="rx-bench-kicker">Clinical Model Dispensary · Telemetry Label</div>
            <div class="rx-bench-title">PrismBench Arena — Controlled Evaluation &amp; Safety Assay</div>
          </div>
        </div>
        <div class="rx-bench-pills">
          <span class="rx-chip ok" id="rxBenchStatus">ASSAY: READY</span>
          <span class="rx-chip" id="rxBenchRuns">RUNS: 0</span>
          <span class="rx-chip" id="rxBenchLat">AVG LAT: -- ms</span>
          <span class="rx-chip" id="rxBenchBugs">FLAGS: 0</span>
        </div>
      </div>
    `;
    nav.insertAdjacentElement('afterend', strip);
  }

  function syncRxBench() {
    const runs = document.getElementById('kpiTotalRuns')?.textContent || '0';
    const lat = document.getElementById('kpiAvgLatency')?.textContent || '-- ms';
    const bugs = document.getElementById('kpiFlaggedBugs')?.textContent || '0';
    const rEl = document.getElementById('rxBenchRuns');
    const lEl = document.getElementById('rxBenchLat');
    const bEl = document.getElementById('rxBenchBugs');
    if (rEl) rEl.textContent = `RUNS: ${runs}`;
    if (lEl) lEl.textContent = `AVG LAT: ${lat}`;
    if (bEl) bEl.textContent = `FLAGS: ${bugs}`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectRxBenchStrip();
    syncRxBench();
    ['kpiTotalRuns', 'kpiAvgLatency', 'kpiFlaggedBugs'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(syncRxBench).observe(el, { childList: true, characterData: true, subtree: true });
    });
  });
})();
