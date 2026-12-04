// js/permalink.js
// Permalinks for single dossiers/cards and shareable map views, kept in the URL hash:
//   #dossier=HGB_1_113_032                     open the dossier
//   #card=<uuid>                               open an index card (with or without dossier)
//   #years=1500-1550&mode=concept&filter=...   share a specific historical map view
// The date suffix of a document id (`_20260528`) changes with the data export, so it is left out
// when writing and optional when reading. Actor ids are running numbers and get no address.
import { state } from './state.js';

const BASE_TITLE = document.title || 'Basler Liegenschaften 1400–1700 Interaktiv';
const SUFFIX = /_\d{8}$/;
const VALID_MODES = new Set(['group', 'concept', 'zunft', 'gewerbe', 'price']);
const VALID_SCALES = new Set(['relative', 'raw']);
const VALID_BASES = new Set(['1862', '1615']);
const DEFAULT_START_YEAR = 1450;
const DEFAULT_END_YEAR = 1460;

let ready = false;
let restoring = false;
let currentCardId = null;
let cachedSuffix = null;
let suffixSourceDocs = null;

function getExportSuffix() {
    if (suffixSourceDocs !== state.documentsData) {
        suffixSourceDocs = state.documentsData;
        cachedSuffix = '';
        for (const id in state.documentsData) {
            const match = id.match(SUFFIX);
            cachedSuffix = match ? match[0] : '';
            break;
        }
    }
    return cachedSuffix || '';
}

function findDocumentId(card) {
    if (!card) return null;
    if (Object.hasOwn(state.documentsData, card)) return card;
    const bare = card.replace(SUFFIX, '');
    const suffix = getExportSuffix();
    if (suffix) {
        const candidate = `${bare}${suffix}`;
        if (Object.hasOwn(state.documentsData, candidate)) return candidate;
    }
    for (const id in state.documentsData) {
        if (id.startsWith(bare) && id.replace(SUFFIX, '') === bare) return id;
    }
    return null;
}

function parseYears(raw) {
    if (!raw) return null;
    const match = raw.trim().match(/^(\d{3,4})(?:-(\d{3,4}))?$/);
    if (!match) return null;
    const a = parseInt(match[1], 10);
    const b = match[2] !== undefined ? parseInt(match[2], 10) : a;
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    return { start: Math.min(a, b), end: Math.max(a, b) };
}

function parseHide(raw) {
    if (!raw) return null;
    const items = [];
    const seen = new Set();
    for (const part of raw.split(',')) {
        const key = part.trim().toLowerCase();
        if ((key === 'walls' || key === 'inst') && !seen.has(key)) {
            seen.add(key);
            items.push(key);
        }
    }
    return items.length > 0 ? items : null;
}

function parseView(raw) {
    if (!raw) return null;
    const parts = raw.split(',');
    if (parts.length !== 3) return null;
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    const zoom = Number(parts[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || zoom < 0 || zoom > 22) return null;
    return { lat, lng, zoom };
}

export function readPermalink(hashStr = location.hash) {
    const clean = (hashStr || '').replace(/^#/, '');
    if (!clean) return null;
    const params = new URLSearchParams(clean);

    const dossier = params.get('dossier') || null;
    const card = params.get('card') || null;
    const years = parseYears(params.get('years'));
    const rawYear = parseInt(params.get('year'), 10);
    const year = Number.isNaN(rawYear) ? null : rawYear;
    const rawMode = params.get('mode');
    const mode = rawMode && VALID_MODES.has(rawMode) ? rawMode : null;
    const rawScale = params.get('scale');
    const scale = rawScale && VALID_SCALES.has(rawScale) ? rawScale : null;
    const filter = params.get('filter') || null;
    const rawBase = params.get('base');
    const base = rawBase && VALID_BASES.has(rawBase) ? rawBase : null;
    const hide = parseHide(params.get('hide'));
    const view = parseView(params.get('view'));

    if (!dossier && !card && !years && year === null && !mode && !scale && !filter && !base && !hide && !view) {
        return null;
    }
    return { dossier, card, years, year, mode, scale, filter, base, hide, view };
}

function buildHash(entries) {
    const parts = [];
    for (const entry of entries) {
        if (!entry) continue;
        const [k, v] = entry;
        if (v === null || v === undefined || v === '') continue;
        // Keep commas unescaped in view/hide for clean readable URLs
        const encoded = (k === 'view' || k === 'hide')
            ? String(v)
            : encodeURIComponent(String(v));
        parts.push(`${k}=${encoded}`);
    }
    return parts.length > 0 ? `#${parts.join('&')}` : '';
}

function write(hash) {
    // replaceState fires no hashchange event and adds no step to the browser history
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
}

function formatTimeEntry(current) {
    if (current?.years) {
        const { start, end } = current.years;
        return ['years', start === end ? `${start}` : `${start}-${end}`];
    }
    if (current && current.year !== null) {
        return ['year', current.year];
    }
    return null;
}

export function updateDocumentTitle() {
    const parts = [];
    if (currentCardId && state.documentsData[currentCardId]) {
        const doc = state.documentsData[currentCardId];
        parts.push(doc.y ? `Card ${doc.y}` : 'Card');
    }
    if (state.currentProperty) {
        const prop = state.currentProperty;
        parts.push(prop.adrs ? `${prop.adrs} (${prop.id})` : prop.id);
    } else if (state.selectedInstitution) {
        parts.push(state.selectedInstitution.name);
    } else if (state.startYear !== DEFAULT_START_YEAR || state.endYear !== DEFAULT_END_YEAR) {
        parts.push(state.startYear === state.endYear ? `${state.startYear}` : `${state.startYear}–${state.endYear}`);
    }
    document.title = parts.length > 0 ? `${parts.join(' · ')} — ${BASE_TITLE}` : BASE_TITLE;
}

export function getDossierPermalinkUrl(dossierId = state.currentProperty?.id) {
    if (!dossierId) return null;
    const base = location.href.split('#')[0];
    return `${base}${buildHash([['dossier', dossierId]])}`;
}

export function getCardPermalinkUrl(docId = currentCardId) {
    if (!docId) return null;
    const base = location.href.split('#')[0];
    const bare = docId.replace(SUFFIX, '');
    const doc = state.documentsData[docId];
    const entries = [];
    if (state.currentProperty && doc?.dossier && doc.dossier !== state.currentProperty.id) {
        entries.push(['dossier', state.currentProperty.id]);
    }
    entries.push(['card', bare]);
    return `${base}${buildHash(entries)}`;
}

export function getShareViewUrl({ map, baseMap = '1862', showWalls = true, showInstitutions = true } = {}) {
    const base = location.href.split('#')[0];
    const entries = [];

    if (state.currentProperty?.id) {
        entries.push(['dossier', state.currentProperty.id]);
    }
    if (currentCardId) {
        entries.push(['card', currentCardId.replace(SUFFIX, '')]);
    }
    if (state.startYear !== DEFAULT_START_YEAR || state.endYear !== DEFAULT_END_YEAR) {
        entries.push(['years', state.startYear === state.endYear ? `${state.startYear}` : `${state.startYear}-${state.endYear}`]);
    }
    if (state.colorMode && state.colorMode !== 'group') {
        entries.push(['mode', state.colorMode]);
    }
    if (state.colorMode === 'price' && state.priceMapScaleMode && state.priceMapScaleMode !== 'relative') {
        entries.push(['scale', state.priceMapScaleMode]);
    }
    if (state.colorMode !== 'price' && state.activeFilter) {
        entries.push(['filter', state.activeFilter]);
    }
    if (baseMap && baseMap !== '1862') {
        entries.push(['base', baseMap]);
    }
    const hidden = [];
    if (!showWalls) hidden.push('walls');
    if (!showInstitutions) hidden.push('inst');
    if (hidden.length > 0) {
        entries.push(['hide', hidden.join(',')]);
    }
    if (map) {
        const c = map.getCenter();
        const z = map.getZoom();
        const zStr = Number.isInteger(z) ? String(z) : z.toFixed(1);
        entries.push(['view', `${c.lat.toFixed(5)},${c.lng.toFixed(5)},${zStr}`]);
    }

    return `${base}${buildHash(entries)}`;
}

// Called whenever the selection changes; keeps year and card while the dossier stays the same.
export function syncDossierHash() {
    updateDocumentTitle();
    if (!ready || restoring) return;
    const current = readPermalink();
    const id = state.currentProperty ? state.currentProperty.id : null;
    if (!id) {
        if (current && current.dossier) write('');
    } else if (!current || current.dossier !== id) {
        write(buildHash([['dossier', id]]));
    }
}

export function syncCardHash(docId) {
    currentCardId = docId || null;
    updateDocumentTitle();
    if (!ready || restoring) return;
    const current = readPermalink();
    const dossier = current?.dossier ?? (state.currentProperty ? state.currentProperty.id : null);
    const entries = [];
    if (dossier) {
        entries.push(['dossier', dossier]);
        entries.push(formatTimeEntry(current));
        if (docId) entries.push(['card', docId.replace(SUFFIX, '')]);
    } else {
        if (docId) {
            entries.push(['card', docId.replace(SUFFIX, '')]);
        } else {
            if (current?.card) write('');
            return;
        }
    }
    write(buildHash(entries));
}

// Drops `years` / `year` from the hash once the active time range moves away from it.
export function syncYearHash() {
    updateDocumentTitle();
    if (!ready || (!location.hash.includes('year=') && !location.hash.includes('years='))) return;
    const current = readPermalink();
    if (!current) return;

    const staleYears = Boolean(current.years && (state.startYear !== current.years.start || state.endYear !== current.years.end));
    const staleYear = Boolean(current.year !== null && (current.year < state.startYear || current.year > state.endYear));
    if (!staleYears && !staleYear) return;

    const params = new URLSearchParams(location.hash.slice(1));
    params.delete('years');
    params.delete('year');
    const entries = Array.from(params.entries());
    write(buildHash(entries));
}

// Call once the data is loaded. Restores map view, opens dossier/card, and sets camera if specified.
export function startPermalinks({ applyView, open, openCard, closeCard, setCamera }) {
    const follow = () => {
        const target = readPermalink();
        if (!target) return;

        const docId = target.card ? findDocumentId(target.card) : null;
        if (target.card && !docId) {
            console.warn(`No index card ${target.card}`);
        }
        const doc = docId ? state.documentsData[docId] : null;

        let dossierId = null;
        if (target.dossier) {
            if (state.propertyData.some(p => p.id === target.dossier)) {
                dossierId = target.dossier;
            } else {
                console.warn(`No dossier ${target.dossier}`);
            }
        } else if (doc?.dossier && state.propertyData.some(p => p.id === doc.dossier)) {
            dossierId = doc.dossier;
        }

        const hasExplicitRange = Boolean(target.years);
        const range = target.years || (!dossierId && target.year !== null ? { start: target.year, end: target.year } : null);

        restoring = true;
        try {
            if (applyView) {
                applyView({
                    mode: target.mode,
                    scale: target.scale,
                    base: target.base,
                    hide: target.hide,
                    range,
                    filter: target.filter
                });
            }

            if (!docId) closeCard();

            if (dossierId) {
                const autoYear = hasExplicitRange ? null : (target.year ?? (doc ? doc.y : null));
                open(dossierId, autoYear);
            } else if (doc && !hasExplicitRange && target.year === null && doc.y != null && applyView) {
                const y = Math.max(1400, Math.min(1700, parseInt(doc.y, 10)));
                const span = Math.max(0, state.endYear - state.startYear);
                let nextStart = Math.max(1400, y - Math.floor(span / 2));
                let nextEnd = Math.min(1700, nextStart + span);
                if (nextEnd === 1700) {
                    nextStart = Math.max(1400, 1700 - span);
                }
                applyView({ range: { start: nextStart, end: nextEnd } });
            }

            if (docId) openCard(docId);
            if (target.view && setCamera) setCamera(target.view);
        } finally {
            restoring = false;
        }
        updateDocumentTitle();
    };

    ready = true;
    window.addEventListener('hashchange', follow);
    follow();
}
