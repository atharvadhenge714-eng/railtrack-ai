/* ═══════════════════════════════════════════════════════════
   RAILTRACK AI — Report Defect Page
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ── State ───────────────────────────────────────────────
  let selectedFile = null;
  let analysisResult = null;
  let currentLocation = { lat: null, lng: null, accuracy: null };
  let reportMap = null;
  let reportMarker = null;

  // ── DOM Elements ────────────────────────────────────────
  const imageInput = document.getElementById('image-input');
  const uploadArea = document.getElementById('upload-area');
  const imagePreview = document.getElementById('image-preview');
  const previewImg = document.getElementById('preview-img');
  const removeImageBtn = document.getElementById('remove-image');
  const getLocationBtn = document.getElementById('get-location-btn');
  const locationDisplay = document.getElementById('location-display');
  const latValue = document.getElementById('lat-value');
  const lngValue = document.getElementById('lng-value');
  const accValue = document.getElementById('acc-value');
  const manualLocation = document.getElementById('manual-location');
  const manualLat = document.getElementById('manual-lat');
  const manualLng = document.getElementById('manual-lng');
  const description = document.getElementById('description');
  const analyzeBtn = document.getElementById('analyze-btn');
  const loading = document.getElementById('loading');
  const analysisResultEl = document.getElementById('analysis-result');
  const submitBtn = document.getElementById('submit-btn');
  const successCard = document.getElementById('success-card');
  const reportMapEl = document.getElementById('report-map');

  // ── Image Upload ────────────────────────────────────────
  imageInput.addEventListener('change', handleImageSelect);

  // Drag & drop
  uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
  });
  uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
  });
  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
      imageInput.files = e.dataTransfer.files;
      handleImageSelect();
    }
  });

  function handleImageSelect() {
    const file = imageInput.files[0];
    if (!file) return;

    const ext = file.name.toLowerCase().split('.').pop();
    if (!['jpg', 'jpeg', 'png'].includes(ext)) {
      alert('Please select a JPG, JPEG, or PNG image.');
      return;
    }

    selectedFile = file;
    const reader = new FileReader();
    reader.onload = (e) => {
      previewImg.src = e.target.result;
      imagePreview.classList.add('visible');
      uploadArea.style.display = 'none';
      updateAnalyzeButton();
    };
    reader.readAsDataURL(file);
  }

  removeImageBtn.addEventListener('click', () => {
    selectedFile = null;
    analysisResult = null;
    imageInput.value = '';
    previewImg.src = '';
    imagePreview.classList.remove('visible');
    uploadArea.style.display = '';
    analysisResultEl.classList.remove('visible');
    submitBtn.style.display = 'none';
    updateAnalyzeButton();
  });

  // ── GPS Location ────────────────────────────────────────
  getLocationBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showManualEntry('Geolocation is not supported by your browser.');
      return;
    }

    getLocationBtn.disabled = true;
    getLocationBtn.innerHTML = '<span class="icon">⏳</span> Getting Location...';

    navigator.geolocation.getCurrentPosition(
      (position) => {
        currentLocation = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy
        };

        latValue.textContent = currentLocation.lat.toFixed(4);
        lngValue.textContent = currentLocation.lng.toFixed(4);
        accValue.textContent = `±${Math.round(currentLocation.accuracy)} m`;
        locationDisplay.style.display = '';

        getLocationBtn.innerHTML = '<span class="icon">✅</span> Location Acquired';
        getLocationBtn.disabled = false;

        // Show map
        showLocationMap(currentLocation.lat, currentLocation.lng);
      },
      (error) => {
        let msg = 'Unable to get location.';
        if (error.code === 1) msg = 'Location permission denied.';
        showManualEntry(msg);
        getLocationBtn.innerHTML = '<span class="icon">📍</span> Get Current Location';
        getLocationBtn.disabled = false;
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });

  function showManualEntry(message) {
    manualLocation.style.display = '';
    alert(message + ' You can enter coordinates manually.');
  }

  // Listen for manual location changes
  manualLat.addEventListener('input', updateManualLocation);
  manualLng.addEventListener('input', updateManualLocation);

  function updateManualLocation() {
    const lat = parseFloat(manualLat.value);
    const lng = parseFloat(manualLng.value);
    if (!isNaN(lat) && !isNaN(lng)) {
      currentLocation = { lat, lng, accuracy: null };
      latValue.textContent = lat.toFixed(4);
      lngValue.textContent = lng.toFixed(4);
      accValue.textContent = 'Manual';
      locationDisplay.style.display = '';
      showLocationMap(lat, lng);
    }
  }

  function showLocationMap(lat, lng) {
    reportMapEl.style.display = '';
    if (!reportMap) {
      reportMap = L.map('report-map').setView([lat, lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(reportMap);
    } else {
      reportMap.setView([lat, lng], 15);
    }

    if (reportMarker) reportMap.removeLayer(reportMarker);
    reportMarker = L.marker([lat, lng]).addTo(reportMap);
    // Force map to re-render
    setTimeout(() => reportMap.invalidateSize(), 200);
  }

  // ── Analyze ─────────────────────────────────────────────
  function updateAnalyzeButton() {
    analyzeBtn.disabled = !selectedFile;
  }

  analyzeBtn.addEventListener('click', async () => {
    if (!selectedFile) return;

    // Reset previous results
    analysisResultEl.classList.remove('visible');
    submitBtn.style.display = 'none';
    loading.classList.add('visible');
    analyzeBtn.disabled = true;

    try {
      const formData = new FormData();
      formData.append('image', selectedFile);

      const response = await fetch('/api/analyze', {
        method: 'POST',
        body: formData
      });

      if (!response.ok) throw new Error('Analysis failed');

      analysisResult = await response.json();
      displayResult(analysisResult);
    } catch (error) {
      console.error('Analysis error:', error);
      alert('Analysis failed. Please try again.');
    } finally {
      loading.classList.remove('visible');
      analyzeBtn.disabled = false;
    }
  });

  function displayResult(result) {
    // Defect name
    document.getElementById('result-defect').textContent = result.defect_type;

    // Confidence
    document.getElementById('result-confidence').textContent = `${result.confidence}%`;

    // Severity badge
    const sevContainer = document.getElementById('result-severity-badge');
    const sevClass = result.severity.toLowerCase();
    sevContainer.innerHTML = `<span class="severity-badge ${sevClass}"><span class="severity-dot"></span>${result.severity}</span>`;

    // Risk score with color
    const riskEl = document.getElementById('result-risk');
    riskEl.textContent = `${result.risk_score}/100`;
    riskEl.className = 'metric-value';
    if (result.risk_score >= 80) riskEl.classList.add('risk-critical');
    else if (result.risk_score >= 60) riskEl.classList.add('risk-high');
    else if (result.risk_score >= 40) riskEl.classList.add('risk-medium');
    else riskEl.classList.add('risk-low');

    // Result icon
    const iconEl = document.getElementById('result-icon');
    iconEl.className = 'result-icon ' + sevClass;
    const icons = { 'Rail Crack': '🔴', 'Track Damage': '💥', 'Corrosion': '🟤', 'Pothole': '🕳️', 'Signal Issue': '🚦', 'Electrical Issue': '⚡', 'Structural Damage': '🏗️', 'Other': '⚠️' };
    iconEl.textContent = icons[result.defect_type] || '⚠️';

    // Recommended action
    document.getElementById('result-action').textContent = result.recommended_action;

    // Demo badge
    document.getElementById('demo-badge').style.display = result.demo_mode ? '' : 'none';

    // Show result
    analysisResultEl.classList.add('visible');
    submitBtn.style.display = '';
    analysisResultEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ── Submit Report ───────────────────────────────────────
  submitBtn.addEventListener('click', async () => {
    if (!analysisResult) return;

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="icon">⏳</span> Submitting...';

    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_url: analysisResult.image_url,
          defect_type: analysisResult.defect_type,
          confidence: analysisResult.confidence,
          severity: analysisResult.severity,
          risk_score: analysisResult.risk_score,
          recommended_action: analysisResult.recommended_action,
          latitude: currentLocation.lat,
          longitude: currentLocation.lng,
          accuracy: currentLocation.accuracy,
          description: description.value.trim()
        })
      });

      if (!response.ok) throw new Error('Failed to submit');

      const data = await response.json();

      // Hide form elements
      document.getElementById('upload-card').style.display = 'none';
      document.getElementById('location-card').style.display = 'none';
      document.querySelector('.card:has(#description)').style.display = 'none';
      analyzeBtn.style.display = 'none';
      analysisResultEl.style.display = 'none';
      submitBtn.style.display = 'none';

      // Show success
      document.getElementById('success-case-id').textContent = data.case_id;
      successCard.classList.add('visible');
      successCard.scrollIntoView({ behavior: 'smooth' });

    } catch (error) {
      console.error('Submit error:', error);
      alert('Failed to submit report. Please try again.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span class="icon">✅</span> SUBMIT REPORT';
    }
  });

})();
