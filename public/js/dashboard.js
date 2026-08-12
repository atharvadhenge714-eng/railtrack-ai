/* ═══════════════════════════════════════════════════════════
   RAILTRACK AI — Authority Dashboard
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  let dashMap = null;
  const markers = [];

  // ── Init ────────────────────────────────────────────────
  loadDashboard();

  async function loadDashboard() {
    await Promise.all([loadStats(), loadReports()]);
  }

  // ── Statistics ──────────────────────────────────────────
  async function loadStats() {
    try {
      const res = await fetch('/api/stats');
      const stats = await res.json();

      document.getElementById('stat-total').textContent = stats.total;
      document.getElementById('stat-open').textContent = stats.open;
      document.getElementById('stat-high-risk').textContent = stats.high_risk;
      document.getElementById('stat-resolved').textContent = stats.resolved;
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  }

  // ── Reports ─────────────────────────────────────────────
  async function loadReports() {
    try {
      const res = await fetch('/api/reports');
      const reports = await res.json();

      const tbody = document.getElementById('case-table-body');
      const empty = document.getElementById('empty-state');
      const tableContainer = document.getElementById('case-table-container');

      if (reports.length === 0) {
        tableContainer.style.display = 'none';
        empty.style.display = '';
        initMap(20.5937, 78.9629, 5); // Center on India
        return;
      }

      tableContainer.style.display = '';
      empty.style.display = 'none';
      tbody.innerHTML = '';

      // Build table rows
      reports.forEach(report => {
        const tr = document.createElement('tr');
        tr.id = `row-${report.case_id}`;
        tr.addEventListener('click', () => {
          window.location.href = `/case.html?id=${encodeURIComponent(report.case_id)}`;
        });

        const sevClass = report.severity.toLowerCase();
        const statusClass = getStatusClass(report.status);
        const locationText = report.latitude && report.longitude
          ? `${report.latitude.toFixed(2)}, ${report.longitude.toFixed(2)}`
          : 'N/A';

        tr.innerHTML = `
          <td><span class="case-id">${report.case_id}</span></td>
          <td><span class="defect-name">${report.defect_type}</span></td>
          <td><span class="severity-badge ${sevClass}"><span class="severity-dot"></span>${report.severity}</span></td>
          <td>${locationText}</td>
          <td><span class="status-badge ${statusClass}">${report.status}</span></td>
        `;
        tbody.appendChild(tr);
      });

      // Build map
      const reportsWithLocation = reports.filter(r => r.latitude && r.longitude);
      if (reportsWithLocation.length > 0) {
        const firstReport = reportsWithLocation[0];
        initMap(firstReport.latitude, firstReport.longitude, 10);
        reportsWithLocation.forEach(report => addMarker(report));
        // Fit bounds
        if (markers.length > 1) {
          const group = L.featureGroup(markers);
          dashMap.fitBounds(group.getBounds().pad(0.2));
        }
      } else {
        initMap(20.5937, 78.9629, 5);
      }

    } catch (err) {
      console.error('Failed to load reports:', err);
    }
  }

  // ── Map ─────────────────────────────────────────────────
  function initMap(lat, lng, zoom) {
    if (dashMap) return;
    dashMap = L.map('dashboard-map').setView([lat, lng], zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(dashMap);
    setTimeout(() => dashMap.invalidateSize(), 300);
  }

  function addMarker(report) {
    if (!dashMap) return;

    const sevColors = {
      'LOW': '#10B981',
      'MEDIUM': '#F59E0B',
      'HIGH': '#EF4444',
      'CRITICAL': '#DC2626'
    };

    const color = sevColors[report.severity] || '#3B82F6';

    const icon = L.divIcon({
      className: 'custom-marker',
      html: `<div style="
        width: 14px; height: 14px; border-radius: 50%;
        background: ${color}; border: 2px solid white;
        box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      "></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });

    const marker = L.marker([report.latitude, report.longitude], { icon }).addTo(dashMap);

    const statusClass = getStatusClass(report.status);
    marker.bindPopup(`
      <div class="map-popup-title">${report.case_id}</div>
      <div class="map-popup-defect">${report.defect_type}</div>
      <span class="severity-badge ${report.severity.toLowerCase()}" style="margin-top: 4px; display: inline-flex;">
        <span class="severity-dot"></span>${report.severity}
      </span>
      <span class="status-badge ${statusClass}" style="margin-left: 4px; display: inline-flex;">
        ${report.status}
      </span>
    `);

    marker.on('click', () => {
      window.location.href = `/case.html?id=${encodeURIComponent(report.case_id)}`;
    });

    markers.push(marker);
  }

  function getStatusClass(status) {
    switch (status) {
      case 'REPORTED': return 'reported';
      case 'IN PROGRESS': return 'in-progress';
      case 'RESOLVED': return 'resolved';
      default: return 'reported';
    }
  }

})();
