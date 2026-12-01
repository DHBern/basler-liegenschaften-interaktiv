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

// 1. Define the 1862 & 1615 WMS base layers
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

// 2. Automatic Retry Logic for Failed Tiles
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

// 3. Background pane for historical city walls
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

export const propertyLayer = L.geoJSON(null, {
    style: function () { return { opacity: 0, fillOpacity: 0, weight: 0 }; },
    pointToLayer: function (feature, latlng) { return L.circle(latlng, { radius: 4 }); },
    onEachFeature: function (feature, layer) {
        layer.on('mouseover', function () {
            if (this.options.fillOpacity > 0) {
                const isSelected = state.currentProperty && feature.properties.id === state.currentProperty.id;
                this.setStyle({
                    weight: isSelected ? 3.5 : 2,
                    color: isSelected ? '#C6922B' : '#FDFBF7'
                });
            }
        });
        layer.on('mouseout', function () {
            if (this.options.fillOpacity > 0) {
                const isSelected = state.currentProperty && feature.properties.id === state.currentProperty.id;
                const defaultStroke = layer instanceof L.CircleMarker ? '#FDFBF7' : '#2B2722';
                this.setStyle({
                    weight: isSelected ? 3.5 : 1,
                    color: isSelected ? '#C6922B' : defaultStroke
                });
            }
        });
        layer.on('click', () => {
            if (layer.options.fillOpacity === 0) return;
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

function getPriceColor(price, year) {
    const scale = getPriceScale(year);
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

function getClosestPriceRecord(property, targetYear, windowSize = 12) {
    if (!property.price_history || property.price_history.length === 0) return null;

    let bestRecord = null;
    let smallestDiff = Infinity;

    property.price_history.forEach(record => {
        const diff = Math.abs(record.year - targetYear);
        if (diff <= windowSize && diff < smallestDiff) {
            smallestDiff = diff;
            bestRecord = record;
        }
    });

    return bestRecord;
}

export function getMarkerColor(ownerIds) {
    if (!ownerIds) return state.COLOR_OTHER;
    const ids = Array.isArray(ownerIds) ? ownerIds : [ownerIds];

    for (const id of ids) {
        const actor = state.personsData[id];
        if (actor && actor.occ && actor.occ.length > 0) {
            for (let i = 0; i < actor.occ.length; i++) {
                const occ = actor.occ[i].toLowerCase();
                const mapping = state.occupationLookup[occ];

                if (mapping) {
                    let matchedColor = null;
                    if (state.colorMode === 'group') {
                        matchedColor = mapping.group ? state.palettes.group[mapping.group] : null;
                    } else if (state.colorMode === 'concept') {
                        matchedColor = state.palettes.concept[mapping.concept];
                    } else if (state.colorMode === 'zunft') {
                        matchedColor = mapping.zunft ? state.palettes.zunft[mapping.zunft] : null;
                    } else if (state.colorMode === 'gewerbe') {
                        matchedColor = mapping.gewerbe ? state.palettes.gewerbe[mapping.gewerbe] : null;
                    }

                    if (matchedColor) return matchedColor;
                }
            }
        }
    }
    return state.COLOR_OTHER;
}

export function updateMap(restack = true) {
    const activeLayers = [];
    const inactiveLayers = [];

    function setInteractive(layer, isInteractive) {
        if (layer.options) layer.options.interactive = isInteractive;
        if (layer.eachLayer) {
            layer.eachLayer(child => setInteractive(child, isInteractive));
        }
    }

    propertyLayer.eachLayer((layer) => {
        const prop = layer.feature.properties;
        let isPropertyActive = false;

        if (prop.dhs && prop.dhs.length > 0) {
            isPropertyActive = prop.dhs.some(d => {
                const from = parseInt(d.start || d.from, 10);
                const to = parseInt(d.end || d.to, 10);
                return state.currentSelectedYear >= from && state.currentSelectedYear <= to;
            });
        } else {
            isPropertyActive = prop.h && prop.h.some(r => state.currentSelectedYear >= r.s && state.currentSelectedYear <= r.e);
        }

        const isSelected = state.currentProperty && prop.id === state.currentProperty.id;

        if (isPropertyActive || isSelected) {
            let markerColor = state.COLOR_OTHER;

            if (state.colorMode === 'price') {
                const priceRecord = getClosestPriceRecord(prop, state.currentSelectedYear, 12);
                if (priceRecord && priceRecord.price_including_dues !== null) {
                    markerColor = getPriceColor(priceRecord.price_including_dues, state.currentSelectedYear);
                }
            } else {
                const activeRecord = (prop.h || []).find(record => state.currentSelectedYear >= record.s && state.currentSelectedYear <= record.e);
                markerColor = activeRecord ? getMarkerColor(activeRecord.p) : state.COLOR_OTHER;
            }

            const weight = isSelected ? 3.5 : 1;
            const strokeColor = isSelected ? '#C6922B' : (layer instanceof L.CircleMarker ? '#FDFBF7' : '#2B2722');

            let fillOp = layer instanceof L.CircleMarker ? 0.9 : 0.78;
            let strokeOp = 1;

            if (!isPropertyActive && isSelected) {
                fillOp = 0.22;
                strokeOp = 0.55;
                setInteractive(layer, false);
            } else {
                setInteractive(layer, true);
            }

            layer.setStyle({
                fillColor: markerColor,
                color: strokeColor,
                weight: weight,
                fillOpacity: fillOp,
                opacity: strokeOp
            });
            activeLayers.push(layer);
        } else {
            layer.setStyle({ fillOpacity: 0, opacity: 0, weight: 0 });
            setInteractive(layer, false);
            inactiveLayers.push(layer);
        }
    });

    if (restack) {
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
        const scale = getPriceScale(state.currentSelectedYear);

        legendItems.innerHTML = `
            <div class="price-legend-title">Relative Values in ${state.currentSelectedYear}</div>
            <div class="price-legend-bounds">
                <span>${Math.round(scale.min)} lb.</span>
                <span>${Math.round(scale.mid)}</span>
                <span>${Math.round(scale.max)}+ lb.</span>
            </div>
            <div class="price-legend-bar"></div>
            <div class="legend-row other" style="cursor: default;">
                <span class="legend-swatch" style="background-color: ${state.COLOR_OTHER};"></span>
                <span class="legend-label">No sale in time window</span>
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

export function focusProperty(propertyId, autoYear = null) {
    clearMatchHighlights();
    let targetLayer = null;

    propertyLayer.eachLayer(layer => {
        if (layer.feature.properties.id === propertyId) {
            targetLayer = layer;
        }
    });

    if (targetLayer) {
        state.selectedInstitution = null;
        state.currentProperty = targetLayer.feature.properties;

        let restack = false;
        if (autoYear !== null) {
            state.currentSelectedYear = parseInt(autoYear, 10);
            const slider = document.getElementById('yearSlider');
            const display = document.getElementById('yearDisplay');
            if (slider) slider.value = state.currentSelectedYear;
            if (display) display.innerText = state.currentSelectedYear;
            restack = true;
        }

        renderSidebar();
        map.invalidateSize({ pan: false, animate: false });

        if (targetLayer.getBounds) {
            map.fitBounds(targetLayer.getBounds(), { padding: [50, 50], maxZoom: 18 });
        } else if (targetLayer.getLatLng) {
            map.setView(targetLayer.getLatLng(), 18);
        }

        updateMap(restack);
    }
}

export function highlightLegendCategory(categoryKey) {
    if (!categoryKey) return;

    propertyLayer.eachLayer(layer => {
        if (layer.options.fillOpacity === 0) return;

        let matches = false;

        if (categoryKey === 'other') {
            if (layer.options.fillColor === state.COLOR_OTHER) matches = true;
        } else {
            const prop = layer.feature.properties;
            const activeRecord = (prop.h || []).find(record => state.currentSelectedYear >= record.s && state.currentSelectedYear <= record.e);

            if (activeRecord && activeRecord.p) {
                const ids = Array.isArray(activeRecord.p) ? activeRecord.p : [activeRecord.p];
                for (const id of ids) {
                    const actor = state.personsData[id];
                    if (actor && actor.occ) {
                        for (let i = 0; i < actor.occ.length; i++) {
                            const occ = actor.occ[i].toLowerCase();
                            const mapping = state.occupationLookup[occ];
                            if (mapping) {
                                if (state.colorMode === 'group' && mapping.group === categoryKey) matches = true;
                                else if (state.colorMode === 'concept' && mapping.concept === categoryKey) matches = true;
                                else if (state.colorMode === 'zunft' && mapping.zunft === categoryKey) matches = true;
                                else if (state.colorMode === 'gewerbe' && mapping.gewerbe === categoryKey) matches = true;
                            }
                        }
                    }
                }
            }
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
