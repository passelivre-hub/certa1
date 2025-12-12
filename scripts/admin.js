let rows = [];
let allMunicipios = [];

function setFeedback(msg) {
  const el = document.getElementById('admin-feedback');
  if (el) el.textContent = msg || '';
}

function buildTable() {
  const table = document.getElementById('inst-table');
  table.innerHTML = '';

  const header = document.createElement('tr');
  ['Município', 'Região', 'Nome da Instituição', 'Qt de Serviços', 'Qt de Recurso de TA', 'Qt de Open Day', 'Ações'].forEach((h) => {
    const th = document.createElement('th');
    th.textContent = h;
    header.appendChild(th);
  });
  table.appendChild(header);

  rows.forEach((row, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" value="${escapeHtml(row.municipio)}" data-field="municipio" data-index="${idx}"></td>
      <td>${buildRegiaoSelect(row.regiao, idx)}</td>
      <td><input type="text" value="${escapeHtml(row.instituicao)}" data-field="instituicao" data-index="${idx}"></td>
      <td><input type="number" min="0" value="${row.servicos}" data-field="servicos" data-index="${idx}"></td>
      <td><input type="number" min="0" value="${row.recursosTA}" data-field="recursosTA" data-index="${idx}"></td>
      <td><input type="number" min="0" value="${row.openDay}" data-field="openDay" data-index="${idx}"></td>
      <td><button class="secondary" data-action="delete" data-index="${idx}">Excluir</button></td>
    `;
    table.appendChild(tr);
  });

  table.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.index);
      const field = e.target.dataset.field;
      if (!rows[idx]) return;
      if (field === 'servicos' || field === 'recursosTA' || field === 'openDay') {
        rows[idx][field] = toNonNegativeInt(e.target.value, 0);
      } else {
        rows[idx][field] = String(e.target.value || '').trim();
      }
    });
  });

  table.querySelectorAll('button[data-action="delete"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = Number(e.target.dataset.index);
      rows.splice(idx, 1);
      saveInstituicoesData(rows);
      buildTable();
      setFeedback('Linha excluída.');
    });
  });
}

function buildRegiaoSelect(current, idx) {
  const options = [''].concat(REGIOES).map((r) => {
    const label = r || '—';
    const selected = r === current ? 'selected' : '';
    return `<option value="${escapeHtml(r)}" ${selected}>${escapeHtml(label)}</option>`;
  }).join('');
  return `<select data-field="regiao" data-index="${idx}">${options}</select>`;
}

function fillRegioesSelect() {
  const sel = document.getElementById('regiao-select');
  sel.innerHTML = '';
  REGIOES.forEach((r) => {
    const opt = document.createElement('option');
    opt.value = r;
    opt.textContent = r;
    sel.appendChild(opt);
  });
}

function fillMunicipiosSelect() {
  const sel = document.getElementById('municipio-select');
  sel.innerHTML = '';
  const first = document.createElement('option');
  first.value = '';
  first.textContent = 'Selecione...';
  sel.appendChild(first);

  allMunicipios.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    sel.appendChild(opt);
  });

  const other = document.createElement('option');
  other.value = '__OTHER__';
  other.textContent = 'Outro...';
  sel.appendChild(other);
}

async function loadAllMunicipiosFromGeoJSON() {
  try {
    const res = await fetch('sc_municipios.geojson');
    const geo = await res.json();
    const features = Array.isArray(geo.features) ? geo.features : [];
    const names = features
      .map((f) => f?.properties?.name || f?.properties?.NM_MUN || f?.properties?.nome)
      .filter(Boolean);
    allMunicipios = [...new Set(names)].sort((a, b) => normalizeName(a).localeCompare(normalizeName(b)));
  } catch (err) {
    console.warn('Não foi possível carregar lista de municípios do GeoJSON.', err);
    allMunicipios = [];
  }
}

function bindActions() {
  document.getElementById('reset-data-btn').addEventListener('click', async () => {
    rows = await initDefaultDataFromGeoJSON();
    buildTable();
    setFeedback('Dados restaurados para o padrão inicial.');
  });

  document.getElementById('save-data-btn').addEventListener('click', () => {
    saveInstituicoesData(rows);
    setFeedback('Informações salvas com sucesso.');
  });

  document.getElementById('add-row-btn').addEventListener('click', () => {
    const municipioSel = document.getElementById('municipio-select').value;
    const municipioOutro = document.getElementById('municipio-outro').value.trim();
    const municipio = municipioSel === '__OTHER__' ? municipioOutro : municipioSel;

    if (!municipio) return setFeedback('Informe o município.');
    const regiao = document.getElementById('regiao-select').value || '';
    const instituicao = document.getElementById('inst-input').value.trim();
    const servicos = toNonNegativeInt(document.getElementById('qt-servicos').value, 0);
    const recursosTA = toNonNegativeInt(document.getElementById('qt-ta').value, 0);
    const openDay = toNonNegativeInt(document.getElementById('qt-open').value, 0);

    rows.unshift(buildRow({ municipio, regiao, instituicao, servicos, recursosTA, openDay }));
    saveInstituicoesData(rows);
    buildTable();
    setFeedback('Linha adicionada.');

    document.getElementById('inst-input').value = '';
    document.getElementById('qt-servicos').value = '0';
    document.getElementById('qt-ta').value = '0';
    document.getElementById('qt-open').value = '0';
  });

  const municipioSelect = document.getElementById('municipio-select');
  municipioSelect.addEventListener('change', () => {
    const outro = document.getElementById('municipio-outro');
    if (municipioSelect.value === '__OTHER__') {
      outro.disabled = false;
      outro.focus();
    } else {
      outro.value = '';
      outro.disabled = true;
    }
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function initAdmin() {
  await loadAllMunicipiosFromGeoJSON();
  fillMunicipiosSelect();
  fillRegioesSelect();

  rows = await loadOrInitInstituicoes();
  buildTable();
  bindActions();

  const outro = document.getElementById('municipio-outro');
  outro.disabled = true;
  setFeedback('Pronto. Edite a tabela e clique em “Salvar alterações”.');
}

document.addEventListener('DOMContentLoaded', initAdmin);
