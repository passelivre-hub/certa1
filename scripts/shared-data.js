// shared-data.js (CERTA)
// Dados ficam no navegador (localStorage) para uso em GitHub Pages sem backend.

const CERTA_STORAGE_KEY = 'certa-instituicoes-v1';

const REGIOES = [
  'Grande Florianópolis',
  'Norte',
  'Oeste',
  'Vale do Itajaí',
  'Sul',
  'Serra',
];

function normalizeName(str) {
  return (str || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .trim();
}

function toNonNegativeInt(value, fallback = 0) {
  const parsed = parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(parsed) ? Math.max(parsed, 0) : fallback;
}

function buildRow(partial) {
  const id = partial.id || `row_${Math.random().toString(16).slice(2)}_${Date.now()}`;
  return {
    id,
    municipio: (partial.municipio || '').trim(),
    regiao: (partial.regiao || '').trim(),
    instituicao: (partial.instituicao || '').trim(),
    servicos: toNonNegativeInt(partial.servicos, 0),
    recursosTA: toNonNegativeInt(partial.recursosTA, 0),
    openDay: toNonNegativeInt(partial.openDay, 0),
  };
}

function sanitizeList(list) {
  if (!Array.isArray(list)) return [];
  return list.map(buildRow);
}

function loadInstituicoesData() {
  const stored = localStorage.getItem(CERTA_STORAGE_KEY);
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    const sanitized = sanitizeList(parsed);
    return sanitized.length ? sanitized : null;
  } catch (err) {
    console.warn('Falha ao ler armazenamento local, limpando...', err);
    return null;
  }
}

function saveInstituicoesData(list) {
  localStorage.setItem(CERTA_STORAGE_KEY, JSON.stringify(sanitizeList(list)));
}

// --- agregações

function computeTotalsByType(list) {
  return list.reduce(
    (acc, r) => {
      acc.servicos += toNonNegativeInt(r.servicos, 0);
      acc.recursosTA += toNonNegativeInt(r.recursosTA, 0);
      acc.openDay += toNonNegativeInt(r.openDay, 0);
      return acc;
    },
    { servicos: 0, recursosTA: 0, openDay: 0 }
  );
}

function computeTotalsByRegion(list) {
  const out = Object.fromEntries(REGIOES.map((r) => [r, 0]));
  list.forEach((row) => {
    const reg = (row.regiao || '').trim();
    const total = toNonNegativeInt(row.servicos, 0) + toNonNegativeInt(row.recursosTA, 0) + toNonNegativeInt(row.openDay, 0);
    if (reg && out[reg] !== undefined) out[reg] += total;
  });
  return out;
}

function groupByMunicipio(list) {
  const map = {};
  list.forEach((row) => {
    const key = normalizeName(row.municipio);
    if (!key) return;
    if (!map[key]) map[key] = { municipio: row.municipio, regiao: row.regiao, total: 0, rows: [] };
    const total = toNonNegativeInt(row.servicos, 0) + toNonNegativeInt(row.recursosTA, 0) + toNonNegativeInt(row.openDay, 0);
    map[key].total += total;
    map[key].rows.push(row);
    if (!map[key].regiao && row.regiao) map[key].regiao = row.regiao;
    if (!map[key].municipio && row.municipio) map[key].municipio = row.municipio;
  });
  return map;
}

// --- inicialização padrão (gerada a partir do GeoJSON)
function pickDefaultMunicipios(allNames) {
  // Uma lista de prioridade (cobre principais cidades). O restante completa até 100 pela ordem alfabética.
  const priority = [
    'Florianópolis','São José','Palhoça','Biguaçu','Santo Amaro da Imperatriz',
    'Joinville','Blumenau','Chapecó','Itajaí','Criciúma','Jaraguá do Sul','Lages',
    'Balneário Camboriú','Brusque','Tubarão','Camboriú','São Bento do Sul','Itapema',
    'Navegantes','Rio do Sul','Concórdia','Araranguá','Gaspar','Indaial','Mafra',
    'Canoinhas','Xanxerê','Caçador','São Francisco do Sul','Videira','Içara',
    'Imbituba','Laguna','São Miguel do Oeste','Ituporanga','Curitibanos','Fraiburgo'
  ].map(normalizeName);

  const normalizedAll = allNames
    .filter(Boolean)
    .map((n) => ({ raw: n, key: normalizeName(n) }))
    .filter((x) => x.key);

  const byKey = new Map(normalizedAll.map((x) => [x.key, x.raw]));

  const chosen = [];
  priority.forEach((k) => {
    if (byKey.has(k)) chosen.push(byKey.get(k));
  });

  const remaining = normalizedAll
    .map((x) => x.raw)
    .filter((n) => !chosen.some((c) => normalizeName(c) === normalizeName(n)))
    .sort((a, b) => normalizeName(a).localeCompare(normalizeName(b)));

  while (chosen.length < 100 && remaining.length) chosen.push(remaining.shift());
  return chosen.slice(0, 100);
}

function guessRegionFromCentroid(lon, lat) {
  // Regras simples por coordenadas para preencher automaticamente (pode ser ajustado no Admin).
  if (lon < -52.1) return 'Oeste';
  if (lat < -28.45) return 'Sul';
  if (lon > -49.35 && lat > -28.30 && lat < -27.00) return 'Grande Florianópolis';
  if (lon > -50.25 && lat > -26.35) return 'Norte';
  if (lon > -50.50 && lon <= -48.40 && lat <= -26.35 && lat >= -27.75) return 'Vale do Itajaí';
  return 'Serra';
}

function computeCentroidLatLon(feature) {
  // Centróide aproximado (média dos pontos) para classificação de região.
  const geom = feature && feature.geometry;
  if (!geom) return null;

  const coords = [];
  const push = (pt) => {
    if (Array.isArray(pt) && pt.length >= 2) coords.push([pt[0], pt[1]]);
  };

  const walk = (arr) => {
    if (!Array.isArray(arr)) return;
    if (typeof arr[0] === 'number') return push(arr);
    arr.forEach(walk);
  };

  walk(geom.coordinates);
  if (!coords.length) return null;
  const sum = coords.reduce((acc, [x, y]) => [acc[0] + x, acc[1] + y], [0, 0]);
  return [sum[0] / coords.length, sum[1] / coords.length];
}

async function initDefaultDataFromGeoJSON(geojsonUrl = 'sc_municipios.geojson') {
  const res = await fetch(geojsonUrl);
  const geo = await res.json();
  const features = Array.isArray(geo.features) ? geo.features : [];
  const names = features
    .map((f) => f?.properties?.name || f?.properties?.NM_MUN || f?.properties?.nome)
    .filter(Boolean);

  const pick = pickDefaultMunicipios(names);

  const byKeyFeature = new Map();
  features.forEach((f) => {
    const name = f?.properties?.name || f?.properties?.NM_MUN || f?.properties?.nome;
    if (!name) return;
    byKeyFeature.set(normalizeName(name), f);
  });

  const rows = pick.map((name) => {
    const f = byKeyFeature.get(normalizeName(name));
    const centroid = computeCentroidLatLon(f);
    const reg = centroid ? guessRegionFromCentroid(centroid[0], centroid[1]) : '';
    return buildRow({
      municipio: name,
      regiao: reg,
      instituicao: '',
      servicos: 0,
      recursosTA: 0,
      openDay: 0,
    });
  });

  saveInstituicoesData(rows);
  return rows;
}

async function loadOrInitInstituicoes() {
  const existing = loadInstituicoesData();
  if (existing) return existing;
  return initDefaultDataFromGeoJSON();
}
