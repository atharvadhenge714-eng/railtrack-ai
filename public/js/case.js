/* ═══════════════════════════════════════════════════════════
   RAILTRACK AI — Case Details Page
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ── Get Case ID from URL ────────────────────────────────
  const params = new URLSearchParams(window.location.search);
  const caseId = params.get('id');

  if (!caseId) {
    window.location.href = '/dashboard.html';
    return;
  }

  let caseMap = null;
  let currentReport = null;

  // ── Load Case ───────────────────────────────────────────
  loadCase();

  async function loadCase() {
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(caseId)}`);
      if (!res.ok) throw new Error('Not found');
      currentReport = await res.json();
      renderCase(currentReport);
    } catch (err) {
      console.error('Failed to load case:', err);
      alert('Case not found.');
      window.location.href = '/dashboard.html';
    }
  }

  function renderCase(r) {
    // Title
    document.title = `${r.case_id} — RailTrack AI`;
    document.getElementById('case-id').textContent = r.case_id;
    document.getElementById('case-time').textContent = formatDate(r.created_at);

    // Status badge
    const statusClass = getStatusClass(r.status);
    document.getElementById('case-status-badge').innerHTML =
      `<span class="status-badge ${statusClass}">${r.status}</span>`;

    // Image
    document.getElementById('case-image').src = r.image_path;

    // AI Result
    document.getElementById('case-defect').textContent = r.defect_type;
    document.getElementById('case-confidence').textContent = `${r.confidence}%`;

    // Severity
    const sevClass = r.severity.toLowerCase();
    document.getElementById('case-severity-badge').innerHTML =
      `<span class="severity-badge ${sevClass}"><span class="severity-dot"></span>${r.severity}</span>`;

    // Risk
    const riskEl = document.getElementById('case-risk');
    riskEl.textContent = `${r.risk_score}/100`;
    riskEl.className = 'metric-value';
    if (r.risk_score >= 80) riskEl.classList.add('risk-critical');
    else if (r.risk_score >= 60) riskEl.classList.add('risk-high');
    else if (r.risk_score >= 40) riskEl.classList.add('risk-medium');
    else riskEl.classList.add('risk-low');

    // Result icon
    const iconEl = document.getElementById('case-result-icon');
    iconEl.className = 'result-icon ' + sevClass;
    const icons = { 'Rail Crack': '🔴', 'Track Damage': '💥', 'Corrosion': '🟤', 'Pothole': '🕳️', 'Signal Issue': '🚦', 'Electrical Issue': '⚡', 'Structural Damage': '🏗️', 'Other': '⚠️' };
    iconEl.textContent = icons[r.defect_type] || '⚠️';

    // Action
    document.getElementById('case-action').textContent = r.recommended_action;

    // Details
    document.getElementById('case-description').textContent = r.description || 'No description provided';
    document.getElementById('case-created').textContent = formatDate(r.created_at);

    // Location
    if (r.latitude && r.longitude) {
      document.getElementById('case-lat').textContent = r.latitude.toFixed(4);
      document.getElementById('case-lng').textContent = r.longitude.toFixed(4);
      document.getElementById('case-acc').textContent = r.accuracy ? `±${Math.round(r.accuracy)} m` : 'N/A';

      // Map
      if (!caseMap) {
        caseMap = L.map('case-map').setView([r.latitude, r.longitude], 15);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap contributors',
          maxZoom: 19
        }).addTo(caseMap);
        setTimeout(() => caseMap.invalidateSize(), 300);
      }

      L.marker([r.latitude, r.longitude]).addTo(caseMap)
        .bindPopup(`
          <div class="map-popup-title">${r.case_id}</div>
          <div class="map-popup-defect">${r.defect_type}</div>
          <span class="severity-badge ${sevClass}" style="display: inline-flex;">
            <span class="severity-dot"></span>${r.severity}
          </span>
        `)
        .openPopup();
    } else {
      document.getElementById('case-lat').textContent = 'N/A';
      document.getElementById('case-lng').textContent = 'N/A';
      document.getElementById('case-acc').textContent = 'N/A';
      document.getElementById('case-map').innerHTML = '<div style="padding: 40px; text-align: center; color: var(--text-muted);">No location data available</div>';
    }

    // Status workflow buttons
    updateStatusButtons(r.status);
  }

  // ── Status Workflow ─────────────────────────────────────
  const statusBtns = document.querySelectorAll('.status-btn');

  statusBtns.forEach(btn => {
    btn.addEventListener('click', async () => {
      const newStatus = btn.dataset.status;
      if (newStatus === currentReport.status) return;

      btn.disabled = true;
      try {
        const res = await fetch(`/api/reports/${encodeURIComponent(caseId)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus })
        });

        if (!res.ok) throw new Error('Update failed');

        currentReport.status = newStatus;
        updateStatusButtons(newStatus);

        // Update header badge
        const statusClass = getStatusClass(newStatus);
        document.getElementById('case-status-badge').innerHTML =
          `<span class="status-badge ${statusClass}">${newStatus}</span>`;

      } catch (err) {
        console.error('Status update error:', err);
        alert('Failed to update status.');
      } finally {
        btn.disabled = false;
      }
    });
  });

  function updateStatusButtons(currentStatus) {
    statusBtns.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.status === currentStatus);
    });
  }

  // ── Helpers ─────────────────────────────────────────────
  function getStatusClass(status) {
    switch (status) {
      case 'REPORTED': return 'reported';
      case 'IN PROGRESS': return 'in-progress';
      case 'RESOLVED': return 'resolved';
      default: return 'reported';
    }
  }

  function formatDate(dateStr) {
    if (!dateStr) return 'N/A';
    const date = new Date(dateStr + 'Z');
    return date.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true
    });
  }

})();
