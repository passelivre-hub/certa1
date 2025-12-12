let map;
let geoLayer;
let tipoChart;
let regiaoChart;

const MAP_RED = getComputedStyle(document.documentElement).getPropertyValue('--map-red').trim() || '#bf1e2e';
const MAP_GRAY = getComputedStyle(document.documentElement).getPropertyValue('--map-gray').trim() || '#c9cfd7';

const normalize = normalizeName;

function setMapStatus(msg) {
  const el = document.getElementById('map-status');
  if (el) el.textContent = msg || '';
}

function buildCharts(data) {
  const totalsType = computeTotalsByType(data);
  const totalsRegion = computeTotalsByRegion(data);

  const tipoLabels = ['Serviços', 'Recursos de TA', 'Open Day'];
  const tipoValues = [totalsType.servicos, totalsType.recursosTA, totalsType.openDay];

  const ctxTipo = document.getElementById('tipoChart').getContext('2d');
  if (tipoChart) tipoChart.destroy();
  tipoChart = new Chart(ctxTipo, {
    type: 'bar',
    data: {
      labels: tipoLabels,
      datasets: [{
        label: 'Quantidade',
        data: tipoValues,
        backgroundColor: ['#bf1e2e', '#d52b3a', '#8f1222'],
        borderWidth: 0,
        borderRadius: 10,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { precision: 0 } }
      }
    }
  });

  const regLabels = REGIOES;
  const regValues = regLabels.map((r) => totalsRegion[r] || 0);

  const ctxReg = document.getElementById('regiaoChart').getContext('2d');
  if (regiaoChart) regiaoChart.destroy();
  regiaoChart = new Chart(ctxReg, {
    type: 'bar',
    data: {
      labels: regLabels,
      datasets: [{
        label: 'Quantidade',
        data: regValues,
        backgroundColor: '#bf1e2e',
        borderWidth: 0,
        borderRadius: 10,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, minRotation: 0 } },
        y: { beginAtZero: true, ticks: { precision: 0 } }
      }
    }
  });

  const tipoLegend = document.getElementById('tipoLegend');
  if (tipoLegend) {
    const total = tipoValues.reduce((a, b) => a + b, 0);
    tipoLegend.innerHTML = `Total geral: <strong>${total.toLocaleString('pt-BR')}</strong>`;
  }
  const regLegend = document.getElementById('regiaoLegend');
  if (regLegend) {
    const total = regValues.reduce((a, b) => a + b, 0);
    regLegend.innerHTML = `Total nas regiões: <strong>${total.toLocaleString('pt-BR')}</strong>`;
  }
}

function featureStyleFactory(municipioGroups) {
  return function style(feature) {
    const name = feature?.properties?.name || feature?.properties?.NM_MUN || feature?.properties?.nome || '';
    const key = normalize(name);
    const total = municipioGroups[key]?.total || 0;
    return {
      color: '#ffffff',
      weight: 0.6,
      fillColor: total > 0 ? MAP_RED : MAP_GRAY,
      fillOpacity: 0.86,
    };
  };
}

function attachFeatureEventsFactory(municipioGroups) {
  return function onEachFeature(feature, layer) {
    const name = feature?.properties?.name || feature?.properties?.NM_MUN || feature?.properties?.nome || '';
    const key = normalize(name);

    layer.on({
      mouseover: (e) => {
        e.target.setStyle({ weight: 2, color: '#6b0f1a' });
        const tip = document.getElementById('map-tooltip');
        const total = municipioGroups[key]?.total || 0;
        tip.innerHTML = `<strong>${name}</strong><br/>Total de registros: ${total}`;
      },
      mouseout: (e) => {
        e.target.setStyle({ weight: 0.6, color: '#ffffff' });
        const tip = document.getElementById('map-tooltip');
        tip.innerHTML = 'Passe o mouse para ver o município<br />e clique para abrir detalhes.';
      },
      click: () => openPopupForMunicipio(layer, name, municipioGroups[key]),
    });
  };
}

function openPopupForMunicipio(layer, municipioName, group) {
  const reg = group?.regiao ? ` · ${group.regiao}` : '';
  const total = group?.total || 0;
  const rows = Array.isArray(group?.rows) ? group.rows : [];

  const items = rows
    .filter((r) => (r.instituicao || '').trim() || (r.servicos + r.recursosTA + r.openDay) > 0)
    .map((r) => {
      const inst = (r.instituicao || '').trim() || '(Instituição sem nome)';
      const s = toNonNegativeInt(r.servicos, 0);
      const ta = toNonNegativeInt(r.recursosTA, 0);
      const o = toNonNegativeInt(r.openDay, 0);
      return `
        <div class="popup-item">
          <strong>${escapeHtml(inst)}</strong>
          <div class="popup-metrics">
            <span class="badge">Serviços: ${s}</span>
            <span class="badge">TA: ${ta}</span>
            <span class="badge">Open Day: ${o}</span>
          </div>
        </div>
      `;
    })
    .join('');

  const content = `
    <div>
      <div class="popup-title">${escapeHtml(municipioName)}</div>
      <p class="popup-sub">Total de registros: <strong>${total}</strong>${escapeHtml(reg)}</p>
      ${items ? `<div class="popup-list">${items}</div>` : `<p class="muted">Sem instituições/quantidades cadastradas para este município.</p>`}
    </div>
  `;

  layer.bindPopup(content, { maxWidth: 420 }).openPopup();
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function init() {
  setMapStatus('Carregando dados...');
  const data = await loadOrInitInstituicoes();
  buildCharts(data);

  map = L.map('map').setView([-27.3, -50.9], 7);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
    minZoom: 6,
    maxZoom: 12,
  }).addTo(map);

  setMapStatus('Carregando municípios...');

  const municipioGroups = groupByMunicipio(data);

  fetch('sc_municipios.geojson')
    .then((res) => res.json())
    .then((geo) => {
      if (geoLayer) geoLayer.remove();
      geoLayer = L.geoJSON(geo, {
        style: featureStyleFactory(municipioGroups),
        onEachFeature: attachFeatureEventsFactory(municipioGroups),
      });
      geoLayer.addTo(map);
      setMapStatus('');
      setTimeout(() => map.invalidateSize(), 100);
    })
    .catch((err) => {
      console.error(err);
      setMapStatus('Não foi possível carregar o mapa. Verifique o arquivo sc_municipios.geojson.');
    });
}

document.addEventListener('DOMContentLoaded', init);
