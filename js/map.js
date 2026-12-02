// js/map.js
import { state } from './state.js';
import { renderSidebar, renderInstitutionInSidebar, closeBottomPanel } from './sidebar.js';

export const map = L.map('map', {
    center: [47.5596, 7.5886],
    zoom: 15,
    preferCanvas: true,
    zoomControl: false,
    attributionControl: false
});

L.control.zoom({ position: 'bottomleft' }).addTo(map);
L.control.attribution({ position: 'bottomleft' }).addTo(map);

const mapEl = document.getElementById('map');
if (mapEl && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
        map.invalidateSize({ pan: false, animate: false });
    }).observe(mapEl);
}

// 1. Custom Canvas Renderer supporting 2-color diagonal stripes
const StripedCanvasRenderer = L.Canvas.extend({
    _getStripePattern: function (ctx, c1, c2) {
        if (!this._stripeCaches) {
            this._stripeCaches = new WeakMap();
        }
        let cache = this._stripeCaches.get(ctx);
        if (!cache) {
            cache = new Map();
            this._stripeCaches.set(ctx, cache);
        }
        const key = `${c1}|${c2}`;
        let pattern = cache.get(key);
        if (pattern) return pattern;

        const size = 12;
        const tile = document.createElement('canvas');
        tile.width = size;
        tile.height = size;
        const tctx = tile.getContext('2d');

        tctx.fillStyle = c1;
        tctx.fillRect(0, 0, size, size);

        tctx.strokeStyle = c2;
        tctx.lineWidth = 5.2;
        tctx.lineCap = 'square';
        // Draw 3 parallel diagonal passes so 45-deg stripes tile seamlessly
        tctx.beginPath();
        tctx.moveTo(-size, size);
        tctx.lineTo(size, -size);
        tctx.moveTo(0, size);
        tctx.lineTo(size, 0);
        tctx.moveTo(0, size * 2);
        tctx.lineTo(size * 2, 0);
        tctx.stroke();

        pattern = ctx.createPattern(tile, 'repeat');
        cache.set(key, pattern);
        return pattern;
    },

    _fillStroke: function (ctx, layer) {
        const options = layer.options;
        if (options.fill && Array.isArray(options.stripeColors) && options.stripeColors.length >= 2) {
            ctx.save();
            ctx.globalAlpha = options.fillOpacity;
            ctx.fillStyle = this._getStripePattern(ctx, options.stripeColors[0], options.stripeColors[1]);
            ctx.fill(options.fillRule || 'evenodd');
            ctx.restore();

            if (options.stroke && options.weight !== 0) {
                const prevFill = options.fill;
                options.fill = false;
                try {
                    L.Canvas.prototype._fillStroke.call(this, ctx, layer);
                } finally {
                    options.fill = prevFill;
                }
            }
            return;
        }
        L.Canvas.prototype._fillStroke.call(this, ctx, layer);
    }
});

const propertyRenderer = new StripedCanvasRenderer({ padding: 0.5 });

// 2. Define the 1862 & 1615 WMS base layers
const map1862 = L.tileLayer.wms('https://wms.geo.bs.ch/', {
    layers: 'HP_Situationsplan_Basel_1862',
    format: 'image/png',
    transparent: true,
    attribution: 'Geodaten Kanton Basel-Stadt',
    updateWhenZooming: false,
    updateWhenIdle: true,
    keepBuffer: 4
});

const map1615 = L.tileLayer.wms('https://wms.geo.bs.ch/', {
    layers: 'HP_Uebersichtsplan_Basel_1615',
    format: 'image/png',
    transparent: true,
    attribution: 'Geodaten Kanton Basel-Stadt',
    updateWhenZooming: false,
    updateWhenIdle: true,
    keepBuffer: 4
});

// 3. Automatic Retry Logic for Failed Tiles
function handleTileError(error) {
    const tile = error.tile;
    tile.retryCount = tile.retryCount || 0;

    if (tile.retryCount < 3) {
        tile.retryCount++;
        setTimeout(() => {
            const originalSrc = tile.src.split('&_retry')[0];
            tile.src = `${originalSrc}&_retry=${Date.now()}`;
        }, tile.retryCount * 1000);
    }
}

map1862.on('tileerror', handleTileError);
map1615.on('tileerror', handleTileError);
map1862.addTo(map);

export function setBaseMap(mode) {
    if (mode === '1615') {
        if (map.hasLayer(map1862)) map.removeLayer(map1862);
        if (!map.hasLayer(map1615)) map.addLayer(map1615);
    } else {
        if (map.hasLayer(map1615)) map.removeLayer(map1615);
        if (!map.hasLayer(map1862)) map.addLayer(map1862);
    }
}

// 4. Background pane for historical city walls
map.createPane('wallsPane');
map.getPane('wallsPane').style.zIndex = 350;

export const cityWallLayer = L.geoJSON(null, {
    pane: 'wallsPane',
    interactive: false,
    style: {
        color: '#4a3d35',
        weight: 5,
        opacity: 0.6,
        dashArray: '12, 8',
        lineCap: 'round'
    }
}).addTo(map);

export const institutionLayer = L.layerGroup();

// Dedicated high-zIndex non-interactive pane for potential match highlights
map.createPane('matchHighlightPane');
const matchPane = map.getPane('matchHighlightPane');
matchPane.style.zIndex = 460;
matchPane.style.pointerEvents = 'none';

export const matchHighlightLayer = L.layerGroup().addTo(map);

export function clearMatchHighlights() {
    matchHighlightLayer.clearLayers();
    state.showingAllMatchesOnMap = false;
}

export function highlightMatchProperties(propertyIds, mode = 'hover', tier = 2) {
    matchHighlightLayer.clearLayers();
    if (!propertyIds || propertyIds.length === 0) return;

    const idSet = new Set(propertyIds.filter(Boolean));
    if (idSet.size === 0) return;

    const strokeColor = mode === 'all' ? '#2D5A6B' : (tier === 2 ? '#3B6E5C' : '#C6922B');
    const bounds = L.latLngBounds([]);

    propertyLayer.eachLayer(layer => {
        const props = layer.feature && layer.feature.properties;
        if (!props || !idSet.has(props.id)) return;

        const isSelf = state.currentProperty && props.id === state.currentProperty.id;
        const color = isSelf ? '#9E2A2B' : strokeColor;

        let centerLatLng = null;
        if (layer.getBounds) {
            const b = layer.getBounds();
            if (b.isValid()) {
                bounds.extend(b);
                centerLatLng = b.getCenter();
            }
        } else if (layer.getLatLng) {
            const ll = layer.getLatLng();
            bounds.extend(ll);
            centerLatLng = ll;
        }

        if (layer.feature.geometry && layer.feature.geometry.type !== 'Point') {
            L.geoJSON(layer.feature, {
                pane: 'matchHighlightPane',
                interactive: false,
                style: {
                    color: color,
                    weight: 3.5,
                    opacity: 0.95,
                    fillColor: color,
                    fillOpacity: 0.25,
                    dashArray: mode === 'hover' && tier === 1 ? '6, 4' : null
                }
            }).addTo(matchHighlightLayer);
        }

        if (centerLatLng) {
            const marker = L.circleMarker(centerLatLng, {
                pane: 'matchHighlightPane',
                interactive: false,
                radius: mode === 'hover' ? 10 : 8,
                color: '#FDFBF7',
                weight: 2,
                fillColor: color,
                fillOpacity: 0.9
            });
            const label = props.adrs || props.id;
            marker.bindTooltip(label, {
                permanent: mode === 'hover' && idSet.size <= 3,
                direction: 'top',
                offset: [0, -8],
                className: 'pm-map-tooltip'
            });
            marker.addTo(matchHighlightLayer);
        }
    });

    if (mode === 'all' && bounds.isValid()) {
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: 17 });
    }
}

export function toggleOverlay(name, visible) {
    if (name === 'walls') {
        if (visible) {
            if (!map.hasLayer(cityWallLayer)) map.addLayer(cityWallLayer);
        } else if (map.hasLayer(cityWallLayer)) {
            map.removeLayer(cityWallLayer);
        }
    } else if (name === 'institutions') {
        if (visible) {
            if (!map.hasLayer(institutionLayer)) map.addLayer(institutionLayer);
        } else if (map.hasLayer(institutionLayer)) {
            map.removeLayer(institutionLayer);
        }
    }
}

// 5. Fast Property & Split/Merge Indices
const propById = new Map();
const layerById = new Map();
const propPhases = new Map();     // id -> [[from, to], ...]
const propMaxEnd = new Map();     // id -> max phase end year
const conflictAdj = new Map();    // id -> Set<id> (predecessor/successor/contains/is-part-of)

let lastActiveSignature = '';
let lastWindowPriceScale = { min: 10, mid: 100, max: 200 };
let lastWindowSalesCount = 0;
let rangeSyncHandler = null;

export function setRangeSyncHandler(fn) {
    rangeSyncHandler = fn;
}

export function buildPropertyIndices() {
    propById.clear();
    layerById.clear();
    propPhases.clear();
    propMaxEnd.clear();
    conflictAdj.clear();

    propertyLayer.eachLayer(layer => {
        const prop = layer.feature && layer.feature.properties;
        if (!prop || !prop.id) return;
        propById.set(prop.id, prop);
        layerById.set(prop.id, layer);

        const phases = [];
        let maxEnd = 0;
        if (prop.dhs && prop.dhs.length > 0) {
            prop.dhs.forEach(d => {
                const s = parseInt(d.start ?? d.from, 10);
                const e = parseInt(d.end ?? d.to, 10);
                if (!Number.isNaN(s) && !Number.isNaN(e)) {
                    phases.push([s, e]);
                    if (e > maxEnd) maxEnd = e;
                }
            });
        } else if (prop.h && prop.h.length > 0) {
            prop.h.forEach(r => {
                if (typeof r.s === 'number' && typeof r.e === 'number') {
                    phases.push([r.s, r.e]);
                    if (r.e > maxEnd) maxEnd = r.e;
                }
            });
        }
        propPhases.set(prop.id, phases);
        propMaxEnd.set(prop.id, maxEnd);
    });

    function linkConflict(a, b) {
        if (!a || !b || a === b || !propById.has(a) || !propById.has(b)) return;
        if (!conflictAdj.has(a)) conflictAdj.set(a, new Set());
        if (!conflictAdj.has(b)) conflictAdj.set(b, new Set());
        conflictAdj.get(a).add(b);
        conflictAdj.get(b).add(a);
    }

    for (const [id, prop] of propById.entries()) {
        (prop.contains || []).forEach(target => linkConflict(id, target));
        (prop['is-part-of'] || []).forEach(target => linkConflict(id, target));
        (prop['preceded-by'] || []).forEach(target => linkConflict(id, target));
        (prop['succeeded-by'] || []).forEach(target => linkConflict(id, target));
        (prop.dhs || []).forEach(phase => {
            (phase.relationships || []).forEach(rel => {
                if (Array.isArray(rel) && rel.length >= 2) {
                    const rtype = String(rel[0]).toLowerCase();
                    if (rtype === 'predecessor' || rtype === 'successor') {
                        linkConflict(id, rel[1]);
                    }
                }
            });
        });
    }
}

function getPhaseOverlapYears(propId, startYear, endYear) {
    const phases = propPhases.get(propId);
    if (!phases || phases.length === 0) return 0;
    let total = 0;
    for (let i = 0; i < phases.length; i++) {
        const s = phases[i][0];
        const e = phases[i][1];
        if (s <= endYear && e >= startYear) {
            const ovStart = Math.max(s, startYear);
            const ovEnd = Math.min(e, endYear);
            total += (ovEnd - ovStart + 1);
        }
    }
    return total;
}

function getCategoryForActor(actor) {
    if (!actor || !actor.occ || actor.occ.length === 0) return null;
    for (let i = 0; i < actor.occ.length; i++) {
        const occ = actor.occ[i].toLowerCase();
        const mapping = state.occupationLookup[occ];
        if (!mapping) continue;
        let key = null;
        let color = null;
        if (state.colorMode === 'group' && mapping.group) {
            key = mapping.group;
            color = state.palettes.group[key];
        } else if (state.colorMode === 'concept' && mapping.concept && state.palettes.concept[mapping.concept]) {
            key = mapping.concept;
            color = state.palettes.concept[key];
        } else if (state.colorMode === 'zunft' && mapping.zunft) {
            key = mapping.zunft;
            color = state.palettes.zunft[key];
        } else if (state.colorMode === 'gewerbe' && mapping.gewerbe) {
            key = mapping.gewerbe;
            color = state.palettes.gewerbe[key];
        }
        if (key && color) {
            return { key, color };
        }
    }
    return null;
}

function computePropertyOccupations(constituents, startYear, endYear) {
    const totals = new Map(); // key -> { key, color, years }

    for (const prop of constituents) {
        const hList = prop.h || [];
        for (let i = 0; i < hList.length; i++) {
            const rec = hList[i];
            if (rec.s > endYear || rec.e < startYear) continue;
            const dur = Math.max(1, Math.min(rec.e, endYear) - Math.max(rec.s, startYear) + 1);
            const ownerIds = Array.isArray(rec.p) ? rec.p : [rec.p];
            if (ownerIds.length === 0) continue;

            // Count distinct categories within this record once per record so co-owners share evenly
            const seenCats = new Map();
            for (const oid of ownerIds) {
                const cat = getCategoryForActor(state.personsData[oid]);
                if (cat && !seenCats.has(cat.key)) {
                    seenCats.set(cat.key, cat);
                }
            }
            if (seenCats.size === 0) continue;

            const share = dur / seenCats.size;
            for (const cat of seenCats.values()) {
                const existing = totals.get(cat.key);
                if (existing) {
                    existing.years += share;
                } else {
                    totals.set(cat.key, { key: cat.key, color: cat.color, years: share });
                }
            }
        }
    }

    return Array.from(totals.values()).sort((a, b) => b.years - a.years);
}

function computeMedian(nums) {
    if (!nums || nums.length === 0) return null;
    const sorted = [...nums].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computePropertyPrice(constituents, startYear, endYear) {
    const rawValues = [];
    const relValues = [];

    for (const prop of constituents) {
        const hist = prop.price_history || [];
        for (let i = 0; i < hist.length; i++) {
            const rec = hist[i];
            if (rec.year >= startYear && rec.year <= endYear) {
                if (rec.price_including_dues !== null && rec.price_including_dues !== undefined) {
                    rawValues.push(rec.price_including_dues);
                }
                if (rec.relative_percentile !== null && rec.relative_percentile !== undefined) {
                    relValues.push(rec.relative_percentile);
                }
            }
        }
    }

    const useRel = state.priceMapScaleMode === 'relative';
    const values = useRel ? relValues : rawValues;
    return {
        value: computeMedian(values),
        count: values.length,
        isRelative: useRel
    };
}

// 6. Lightweight reusable hover tooltip
const hoverTooltip = L.tooltip({
    sticky: true,
    direction: 'top',
    offset: [0, -10],
    className: 'map-hover-tooltip'
});

export function closeHoverTooltip() {
    if (map.hasLayer(hoverTooltip)) {
        map.closeTooltip(hoverTooltip);
    }
}

function buildHoverTooltipHtml(prop, meta) {
    const rangeLabel = state.startYear === state.endYear ? `${state.startYear}` : `${state.startYear}–${state.endYear}`;
    const title = prop.adrs || prop.id;
    let body = '';

    if (state.colorMode === 'price') {
        const ps = meta?.priceSummary;
        if (ps && ps.value !== null) {
            const valStr = ps.isRelative ? `${Math.round(ps.value)}% percentile` : `${ps.value.toFixed(1)} lb.`;
            const saleWord = ps.count === 1 ? 'sale' : 'sales';
            body = `<div class="tt-sub">${ps.count > 1 ? 'Median: ' : 'Sale: '}<b>${valStr}</b> (${ps.count} ${saleWord})</div>`;
        } else {
            body = `<div class="tt-sub">No recorded sale in ${rangeLabel}</div>`;
        }
    } else {
        const occs = meta?.occBreakdown || [];
        if (occs.length > 0) {
            const top = occs.slice(0, 3).map(o => {
                const yrs = Math.round(o.years * 10) / 10;
                return `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;border-radius:2px;background:${o.color};display:inline-block;"></span>${o.key} (${yrs}y)</span>`;
            }).join(' &middot; ');
            const extra = occs.length > 3 ? ` +${occs.length - 3} more` : '';
            body = `<div class="tt-sub">${top}${extra}</div>`;
        } else {
            body = `<div class="tt-sub">Occupation unassigned (${rangeLabel})</div>`;
        }
    }

    let transitionHtml = '';
    if (meta && meta.isTransitioned && meta.constituents.length > 1) {
        transitionHtml = `<div class="tt-transition">Includes ${meta.constituents.length} split/merged dossiers in ${rangeLabel}</div>`;
    }

    return `<div class="tt-title">${title}</div>${body}${transitionHtml}`;
}

export const propertyLayer = L.geoJSON(null, {
    renderer: propertyRenderer,
    style: function () { return { opacity: 0, fillOpacity: 0, weight: 0 }; },
    pointToLayer: function (feature, latlng) {
        return L.circle(latlng, { radius: 4, renderer: propertyRenderer });
    },
    onEachFeature: function (feature, layer) {
        layer.on('mouseover', function (e) {
            if (this.options.fillOpacity > 0) {
                const meta = this._rangeMeta;
                const isSelected = Boolean(
                    state.currentProperty &&
                    (feature.properties.id === state.currentProperty.id ||
                     (meta && meta.constituents && meta.constituents.some(c => c.id === state.currentProperty.id)))
                );
                this.setStyle({
                    weight: isSelected ? 3.5 : 2,
                    color: isSelected ? '#C6922B' : '#FDFBF7'
                });
                if (!state.isPlaying && meta) {
                    hoverTooltip
                        .setLatLng(e.latlng)
                        .setContent(buildHoverTooltipHtml(feature.properties, meta))
                        .addTo(map);
                }
            }
        });
        layer.on('mousemove', function (e) {
            if (!state.isPlaying && map.hasLayer(hoverTooltip)) {
                hoverTooltip.setLatLng(e.latlng);
            }
        });
        layer.on('mouseout', function () {
            closeHoverTooltip();
            if (this.options.fillOpacity > 0) {
                const meta = this._rangeMeta;
                const isSelected = Boolean(
                    state.currentProperty &&
                    (feature.properties.id === state.currentProperty.id ||
                     (meta && meta.constituents && meta.constituents.some(c => c.id === state.currentProperty.id)))
                );
                const defaultStroke = layer instanceof L.CircleMarker
                    ? '#FDFBF7'
                    : (meta && meta.isTransitioned ? '#2D5A6B' : '#2B2722');
                this.setStyle({
                    weight: isSelected ? 3.5 : (meta && meta.isTransitioned ? 1.5 : 1),
                    color: isSelected ? '#C6922B' : defaultStroke
                });
            }
        });
        layer.on('click', () => {
            if (layer.options.fillOpacity === 0) return;
            closeHoverTooltip();
            clearMatchHighlights();
            state.selectedInstitution = null;
            state.currentProperty = feature.properties;
            updateMap(false);
            renderSidebar();
        });
    }
}).addTo(map);

function getPriceScale(year) {
    if (state.priceScales[year] && state.priceScales[year].mid !== null) {
        return state.priceScales[year];
    }

    let searchRadius = 1;
    while (searchRadius <= 50) {
        if (state.priceScales[year - searchRadius] && state.priceScales[year - searchRadius].mid !== null) {
            return state.priceScales[year - searchRadius];
        }
        if (state.priceScales[year + searchRadius] && state.priceScales[year + searchRadius].mid !== null) {
            return state.priceScales[year + searchRadius];
        }
        searchRadius++;
    }

    return { min: 10, mid: 100, max: 200 };
}

function getPriceColorWithScale(price, scale) {
    const val = Math.max(scale.min, Math.min(scale.max, price));

    let pct, c1, c2;
    if (val <= scale.mid) {
        pct = scale.mid !== scale.min ? (val - scale.min) / (scale.mid - scale.min) : 0;
        c1 = [59, 98, 137];   // Prussian Slate
        c2 = [239, 232, 200]; // Warm Vellum
    } else {
        pct = scale.max !== scale.mid ? (val - scale.mid) / (scale.max - scale.mid) : 1;
        c1 = [239, 232, 200]; // Warm Vellum
        c2 = [169, 50, 38];   // Cinnabar Red
    }

    const r = Math.round(c1[0] + (c2[0] - c1[0]) * pct);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * pct);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * pct);

    return `rgb(${r}, ${g}, ${b})`;
}

function computePercentile(sortedArr, q) {
    if (sortedArr.length === 0) return 0;
    const pos = (sortedArr.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sortedArr[base + 1] !== undefined) {
        return sortedArr[base] + rest * (sortedArr[base + 1] - sortedArr[base]);
    }
    return sortedArr[base];
}

export function getMarkerColor(ownerIds) {
    if (!ownerIds) return state.COLOR_OTHER;
    const ids = Array.isArray(ownerIds) ? ownerIds : [ownerIds];

    for (const id of ids) {
        const cat = getCategoryForActor(state.personsData[id]);
        if (cat) return cat.color;
    }
    return state.COLOR_OTHER;
}

export function updateMap(restack = true) {
    const startYear = state.startYear;
    const endYear = state.endYear;

    // 1. Determine active properties and overlap years
    const activeOverlap = new Map();
    for (const id of propById.keys()) {
        const ov = getPhaseOverlapYears(id, startYear, endYear);
        if (ov > 0) {
            activeOverlap.set(id, ov);
        }
    }

    // 2. Group active properties across split/merge edges & pick representative (merged-polygon priority)
    const visited = new Set();
    const visibleGroupByRepId = new Map(); // repId -> { constituents, isTransitioned }
    const absorbedIds = new Set();
    const nextConflictGroups = {};
    const nextConflictByProp = {};

    for (const id of activeOverlap.keys()) {
        if (visited.has(id)) continue;

        const component = [];
        const stack = [id];
        visited.add(id);

        while (stack.length > 0) {
            const curr = stack.pop();
            component.push(curr);
            const neighbors = conflictAdj.get(curr);
            if (neighbors) {
                for (const nb of neighbors) {
                    if (activeOverlap.has(nb) && !visited.has(nb)) {
                        visited.add(nb);
                        stack.push(nb);
                    }
                }
            }
        }

        if (component.length === 1) {
            const prop = propById.get(component[0]);
            visibleGroupByRepId.set(prop.id, { constituents: [prop], isTransitioned: false });
            continue;
        }

        // Merged-polygon priority: prefer strictly larger composite polygon area;
        // if areas are comparable (e.g. 1->1 predecessor/successor), prefer longest overlap, then latest end year.
        let maxArea = 0;
        let minArea = Infinity;
        component.forEach(cid => {
            const area = propById.get(cid).area || 0;
            if (area > maxArea) maxArea = area;
            if (area < minArea) minArea = area;
        });
        const hasLargerMerged = maxArea > 0 && minArea < maxArea * 0.85;

        component.sort((a, b) => {
            const pA = propById.get(a);
            const pB = propById.get(b);
            if (hasLargerMerged) {
                const areaDiff = (pB.area || 0) - (pA.area || 0);
                if (Math.abs(areaDiff) > maxArea * 0.05) return areaDiff;
            }
            const ovDiff = (activeOverlap.get(b) || 0) - (activeOverlap.get(a) || 0);
            if (ovDiff !== 0) return ovDiff;
            return (propMaxEnd.get(b) || 0) - (propMaxEnd.get(a) || 0);
        });

        const repId = component[0];
        const constituents = component.map(cid => propById.get(cid));
        visibleGroupByRepId.set(repId, { constituents, isTransitioned: true });

        nextConflictGroups[repId] = constituents;
        constituents.forEach(c => {
            nextConflictByProp[c.id] = constituents;
            if (c.id !== repId) absorbedIds.add(c.id);
        });
    }

    state.activeConflictGroups = nextConflictGroups;
    state.activeConflictByPropertyId = nextConflictByProp;

    // 3. First pass for price mode so scale reflects the active range
    let activePriceScale = null;
    const priceResults = new Map();
    if (state.colorMode === 'price') {
        const allValues = [];
        for (const [repId, group] of visibleGroupByRepId.entries()) {
            const pSummary = computePropertyPrice(group.constituents, startYear, endYear);
            priceResults.set(repId, pSummary);
            if (pSummary.value !== null) {
                allValues.push(pSummary.value);
            }
        }
        lastWindowSalesCount = allValues.length;

        if (state.priceMapScaleMode === 'relative') {
            activePriceScale = { min: 0, mid: 50, max: 100 };
        } else if (allValues.length >= 5) {
            allValues.sort((a, b) => a - b);
            const p10 = computePercentile(allValues, 0.1);
            const p50 = computePercentile(allValues, 0.5);
            const p90 = computePercentile(allValues, 0.9);
            activePriceScale = {
                min: p10,
                mid: p50 > p10 ? p50 : p10 + 1,
                max: p90 > Math.max(p50, p10) ? p90 : Math.max(p50, p10) + 1
            };
        } else {
            const midYr = Math.round((startYear + endYear) / 2);
            activePriceScale = getPriceScale(midYr);
        }
        lastWindowPriceScale = activePriceScale;
    }

    // 4. Style all layers
    const activeLayers = [];
    const inactiveLayers = [];
    let signatureSum = 0;

    function setInteractive(layer, isInteractive) {
        if (layer.options) layer.options.interactive = isInteractive;
        if (layer.eachLayer) {
            layer.eachLayer(child => setInteractive(child, isInteractive));
        }
    }

    propertyLayer.eachLayer((layer) => {
        const prop = layer.feature.properties;
        const group = visibleGroupByRepId.get(prop.id);
        const isAbsorbed = absorbedIds.has(prop.id);
        const isSelfSelected = Boolean(state.currentProperty && prop.id === state.currentProperty.id);
        const isSelected = Boolean(
            state.currentProperty &&
            (isSelfSelected || (group && group.constituents.some(c => c.id === state.currentProperty.id)))
        );

        // If a property is chronologically inactive AND selected (not covered by an active merged rep), render ghost
        const repOfSelected = state.currentProperty ? nextConflictByProp[state.currentProperty.id]?.[0]?.id : null;
        const showGhost = !group && !isAbsorbed && isSelfSelected && !repOfSelected;

        if (group || showGhost) {
            const constituents = group ? group.constituents : [prop];
            const isTransitioned = group ? group.isTransitioned : false;

            let markerColor = state.COLOR_OTHER;
            let stripeColors = null;
            let occBreakdown = [];
            let priceSummary = null;

            if (state.colorMode === 'price') {
                priceSummary = priceResults.get(prop.id) || computePropertyPrice(constituents, startYear, endYear);
                if (priceSummary.value !== null && activePriceScale) {
                    markerColor = getPriceColorWithScale(priceSummary.value, activePriceScale);
                }
            } else {
                occBreakdown = computePropertyOccupations(constituents, startYear, endYear);
                if (occBreakdown.length === 1) {
                    markerColor = occBreakdown[0].color;
                } else if (occBreakdown.length >= 2) {
                    markerColor = occBreakdown[0].color;
                    stripeColors = [occBreakdown[0].color, occBreakdown[1].color];
                }
            }

            layer._rangeMeta = {
                constituents,
                isTransitioned,
                occBreakdown,
                priceSummary
            };

            const weight = isSelected ? 3.5 : (isTransitioned ? 1.5 : 1);
            const strokeColor = isSelected
                ? '#C6922B'
                : (layer instanceof L.CircleMarker ? '#FDFBF7' : (isTransitioned ? '#2D5A6B' : '#2B2722'));
            const dashArray = (!isSelected && isTransitioned) ? '4, 3' : null;

            let fillOp = layer instanceof L.CircleMarker ? 0.9 : 0.80;
            let strokeOp = 1;

            if (showGhost) {
                fillOp = 0.22;
                strokeOp = 0.55;
                setInteractive(layer, false);
            } else {
                setInteractive(layer, true);
            }

            layer.setStyle({
                fillColor: markerColor,
                stripeColors: stripeColors,
                color: strokeColor,
                weight: weight,
                dashArray: dashArray,
                fillOpacity: fillOp,
                opacity: strokeOp
            });
            activeLayers.push(layer);
            signatureSum = (signatureSum + prop.id.length * (prop.area ? Math.round(prop.area) : 7)) | 0;
        } else {
            layer._rangeMeta = null;
            layer.setStyle({ fillOpacity: 0, opacity: 0, weight: 0, stripeColors: null, dashArray: null });
            setInteractive(layer, false);
            inactiveLayers.push(layer);
        }
    });

    const nextSig = `${activeLayers.length}:${signatureSum}`;
    const shouldRestack = restack && (!state.isPlaying || nextSig !== lastActiveSignature);
    lastActiveSignature = nextSig;

    if (shouldRestack) {
        inactiveLayers.forEach(layer => {
            if (layer.bringToBack) layer.bringToBack();
        });

        activeLayers.sort((a, b) => {
            const areaA = a.feature.properties.area || 0;
            const areaB = b.feature.properties.area || 0;
            return areaB - areaA;
        });

        activeLayers.forEach(layer => {
            if (layer.bringToFront) layer.bringToFront();
        });
    }

    if (state.activeFilter) {
        highlightLegendCategory(state.activeFilter);
    }
}

export function drawInstitutions() {
    institutionLayer.clearLayers();

    const churchSvg = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26">
            <path d="M12 1v5m-2-3h4" stroke="#1F1D1A" stroke-width="2" stroke-linecap="round" />
            <path d="M12 6 L5 11 v11 h14 v-11 Z" fill="#2D5A6B" stroke="#FDFBF7" stroke-width="1.5" stroke-linejoin="round" />
            <path d="M10 22 v-4 a2 2 0 0 1 4 0 v4 Z" fill="#FDFBF7" />
            <circle cx="12" cy="13" r="1.5" fill="#FDFBF7" />
        </svg>
    `;

    const churchIcon = L.divIcon({
        html: `<div style="
            filter: drop-shadow(0px 2px 3px rgba(31,29,26,0.38));
            display: flex;
            justify-content: center;
            align-items: center;
            cursor: pointer;
            transform: translateY(-4px);
        ">${churchSvg}</div>`,
        className: 'custom-church-icon',
        iconSize: [26, 26],
        iconAnchor: [13, 13]
    });

    state.institutionData.forEach(inst => {
        const marker = L.marker([inst.lat, inst.lon], { icon: churchIcon });
        marker.bindTooltip(inst.name, { direction: 'top', offset: [0, -10] });

        marker.on('click', () => {
            state.currentProperty = null;
            state.selectedPerson = null;
            state.profileStack = [];
            state.selectedInstitution = inst;
            updateMap(false);
            closeBottomPanel();
            renderInstitutionInSidebar(inst);
        });
        institutionLayer.addLayer(marker);
    });
}

function updateActiveFilterChip() {
    const chip = document.getElementById('active-filter-chip');
    const label = document.getElementById('active-filter-label');
    if (!chip || !label) return;

    if (state.activeFilter && state.colorMode !== 'price') {
        label.textContent = state.activeFilter === 'other'
            ? 'Filter: Other / Unassigned'
            : `Filter: ${state.activeFilter}`;
        chip.style.display = 'flex';
    } else {
        chip.style.display = 'none';
    }
}

export function updateLegend() {
    const legendItems = document.getElementById('legend-items');
    if (!legendItems) return;

    updateActiveFilterChip();

    if (state.colorMode === 'price') {
        const rangeLabel = state.startYear === state.endYear
            ? `${state.startYear}`
            : `${state.startYear}–${state.endYear}`;
        const isRel = state.priceMapScaleMode === 'relative';
        const scale = isRel ? { min: 0, mid: 50, max: 100 } : lastWindowPriceScale;

        legendItems.innerHTML = `
            <div class="price-legend-header">
                <span class="price-legend-title" style="margin-bottom:0;">Values in ${rangeLabel}</span>
                <span class="price-legend-count">${lastWindowSalesCount} parcels</span>
            </div>
            <div class="price-scale-seg" role="group" aria-label="Price color scale">
                <button type="button" class="price-scale-btn${!isRel ? ' active' : ''}" onclick="window.setPriceMapScaleMode('raw')">Raw lb.</button>
                <button type="button" class="price-scale-btn${isRel ? ' active' : ''}" onclick="window.setPriceMapScaleMode('relative')">Relative %</button>
            </div>
            <div class="price-legend-bounds">
                <span>${isRel ? '0%' : `${Math.round(scale.min)} lb.`}</span>
                <span>${isRel ? '50%' : Math.round(scale.mid)}</span>
                <span>${isRel ? '100%' : `${Math.round(scale.max)}+ lb.`}</span>
            </div>
            <div class="price-legend-bar"></div>
            <div class="legend-row other" style="cursor: default;">
                <span class="legend-swatch" style="background-color: ${state.COLOR_OTHER};"></span>
                <span class="legend-label">No sale in range</span>
            </div>
        `;
        return;
    }

    let html = '';
    const activePalette = state.palettes[state.colorMode] || {};

    for (const [key, color] of Object.entries(activePalette)) {
        const safeKey = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const isActive = state.activeFilter === key;

        html += `
            <div class="legend-row${isActive ? ' active' : ''}"
                 title="${key}"
                 onclick="window.toggleLegendFilter('${safeKey}')"
                 onmouseenter="window.hoverLegendCategory('${safeKey}')"
                 onmouseleave="window.unhoverLegendCategory()">
                <span class="legend-swatch" style="background-color: ${color};"></span>
                <span class="legend-label">${key}</span>
            </div>
        `;
    }

    const isOtherActive = state.activeFilter === 'other';
    html += `
        <div class="legend-row other${isOtherActive ? ' active' : ''}"
             title="Other / Unassigned"
             onclick="window.toggleLegendFilter('other')"
             onmouseenter="window.hoverLegendCategory('other')"
             onmouseleave="window.unhoverLegendCategory()">
            <span class="legend-swatch" style="background-color: ${state.COLOR_OTHER};"></span>
            <span class="legend-label">Other / Unassigned</span>
        </div>
    `;

    legendItems.innerHTML = html;
}

export function focusProperty(propertyId, autoYear = null, jumpMode = 'center') {
    clearMatchHighlights();
    const targetLayer = layerById.get(propertyId) || null;
    let resolvedLayer = targetLayer;

    if (!resolvedLayer) {
        propertyLayer.eachLayer(layer => {
            if (layer.feature.properties.id === propertyId) {
                resolvedLayer = layer;
            }
        });
    }

    if (resolvedLayer) {
        state.selectedInstitution = null;
        state.currentProperty = resolvedLayer.feature.properties;

        let restack = false;
        if (autoYear !== null) {
            const y = Math.max(1400, Math.min(1700, parseInt(autoYear, 10)));
            const span = Math.max(0, state.endYear - state.startYear);
            let nextStart = y;
            let nextEnd = y;

            if (span > 0) {
                if (jumpMode === 'end') {
                    nextEnd = y;
                    nextStart = Math.max(1400, y - span);
                } else if (jumpMode === 'start') {
                    nextStart = y;
                    nextEnd = Math.min(1700, y + span);
                } else {
                    nextStart = Math.max(1400, y - Math.floor(span / 2));
                    nextEnd = Math.min(1700, nextStart + span);
                    if (nextEnd === 1700) {
                        nextStart = Math.max(1400, 1700 - span);
                    }
                }
            }

            if (rangeSyncHandler) {
                rangeSyncHandler(nextStart, nextEnd, { refreshMap: false, stopPlay: true });
            } else {
                state.startYear = nextStart;
                state.endYear = nextEnd;
                state.currentSelectedYear = nextStart;
            }
            restack = true;
        }

        renderSidebar();
        map.invalidateSize({ pan: false, animate: false });

        if (resolvedLayer.getBounds) {
            map.fitBounds(resolvedLayer.getBounds(), { padding: [50, 50], maxZoom: 18 });
        } else if (resolvedLayer.getLatLng) {
            map.setView(resolvedLayer.getLatLng(), 18);
        }

        updateMap(restack);
    }
}

export function highlightLegendCategory(categoryKey) {
    if (!categoryKey) return;

    propertyLayer.eachLayer(layer => {
        if (layer.options.fillOpacity === 0) return;

        const meta = layer._rangeMeta;
        const occs = meta?.occBreakdown || [];
        let matches = false;

        if (categoryKey === 'other') {
            matches = occs.length === 0;
        } else {
            matches = occs.some(o => o.key === categoryKey);
        }

        if (matches) {
            layer.setStyle({
                fillOpacity: layer instanceof L.CircleMarker ? 1 : 0.92,
                opacity: 1,
                weight: 2.5
            });
            if (layer.bringToFront) layer.bringToFront();
        } else {
            layer.setStyle({
                fillOpacity: 0.06,
                opacity: 0.12,
                weight: 1
            });
        }
    });
}

export function resetLegendHighlight() {
    updateMap(false);
}

export function hoverLegendCategory(categoryKey) {
    if (!state.activeFilter) {
        highlightLegendCategory(categoryKey);
    }
}

export function unhoverLegendCategory() {
    if (!state.activeFilter) {
        resetLegendHighlight();
    }
}

export function toggleLegendFilter(categoryKey) {
    if (state.activeFilter === categoryKey) {
        state.activeFilter = null;
        resetLegendHighlight();
    } else {
        state.activeFilter = categoryKey;
        highlightLegendCategory(categoryKey);
    }
    updateLegend();
}
