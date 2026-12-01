// js/app.js
import { state } from './state.js';
import {
    map,
    propertyLayer,
    institutionLayer,
    cityWallLayer,
    setBaseMap,
    toggleOverlay,
    updateMap,
    drawInstitutions,
    updateLegend,
    focusProperty,
    hoverLegendCategory,
    unhoverLegendCategory,
    toggleLegendFilter,
    resetLegendHighlight,
    highlightMatchProperties,
    clearMatchHighlights
} from './map.js';
import {
    renderSidebar,
    renderSidebarContent,
    closeBottomPanel,
    selectOwnerInSidebar,
    renderBottomTimeline,
    updateTimelineActiveYearCursor,
    syncTimelineSectionUI,
    collapseSidebar,
    expandSidebar,
    closeSidebar
} from './sidebar.js';
import { showPersonProfile, closeProfile, navigateBreadcrumb } from './profile.js';
import { openModal, closeModal, changeImage, setupModalInteractions, downloadDocumentXml, zoomImage, resetImageZoom } from './modal.js';

// 1. Expose global handlers for inline onclick attributes
window.showPersonProfile = showPersonProfile;
window.closeProfile = closeProfile;
window.navigateBreadcrumb = navigateBreadcrumb;
window.openModal = openModal;
window.closeModal = closeModal;
window.changeImage = changeImage;
window.downloadDocumentXml = downloadDocumentXml;
window.zoomImage = zoomImage;
window.resetImageZoom = resetImageZoom;
window.closeBottomPanel = closeBottomPanel;
window.selectOwnerInSidebar = selectOwnerInSidebar;
window.collapseSidebar = collapseSidebar;
window.expandSidebar = expandSidebar;
window.closeSidebar = closeSidebar;
window.focusProperty = focusProperty;
window.hoverLegendCategory = hoverLegendCategory;
window.unhoverLegendCategory = unhoverLegendCategory;
window.toggleLegendFilter = toggleLegendFilter;

window.jumpToMatchedOwner = function (propertyId, actorId, year = null) {
    clearMatchHighlights();
    const targetYear = (year !== null && year !== undefined && !Number.isNaN(Number(year)))
        ? Math.max(1400, Math.min(1700, parseInt(year, 10)))
        : null;
    focusProperty(propertyId, targetYear);
    selectOwnerInSidebar(actorId);
};

window.hoverMatchProperties = function (propIdsCsv, tier = 2) {
    if (state.showingAllMatchesOnMap || !propIdsCsv) return;
    const ids = propIdsCsv.split(',').filter(Boolean);
    highlightMatchProperties(ids, 'hover', tier);
};

window.unhoverMatchProperties = function () {
    if (state.showingAllMatchesOnMap) return;
    clearMatchHighlights();
};

window.toggleShowAllMatchesOnMap = function (actorId) {
    if (state.showingAllMatchesOnMap) {
        clearMatchHighlights();
        renderSidebarContent();
        return;
    }
    const matches = state.potentialMatches[actorId] || [];
    const propIds = new Set();
    (state.actorProperties[actorId] || []).forEach(p => propIds.add(p.id));
    matches.forEach(([targetId]) => {
        (state.actorProperties[targetId] || []).forEach(p => propIds.add(p.id));
    });
    if (propIds.size === 0) return;
    state.potentialMatchesExpanded = true;
    state.showingAllMatchesOnMap = true;
    highlightMatchProperties(Array.from(propIds), 'all', 2);
    renderSidebarContent();
};

window.togglePotentialMatchesPanel = function () {
    state.potentialMatchesExpanded = !state.potentialMatchesExpanded;
    renderSidebarContent();
};

window.togglePotentialMatchesHelp = function (event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    state.potentialMatchesHelpOpen = !state.potentialMatchesHelpOpen;
    renderSidebarContent();
};

window.openIntroModal = function () {
    const introModal = document.getElementById('intro-modal-overlay');
    if (introModal) introModal.style.display = 'flex';
};

window.copyCitation = function (btnEl) {
    const citationEl = document.getElementById('citation-text');
    if (!citationEl || !navigator.clipboard) return;
    const text = citationEl.innerText.trim();
    navigator.clipboard.writeText(text).then(() => {
        if (btnEl) {
            const orig = btnEl.textContent;
            btnEl.textContent = 'Kopiert';
            setTimeout(() => { btnEl.textContent = orig; }, 1600);
        }
    }).catch(() => {});
};

window.toggleTimelineSection = function (contentId, iconId, scrollIntoViewIfOpening = false) {
    const content = document.getElementById(contentId);
    const icon = document.getElementById(iconId);
    if (!content || !icon) return;

    const opening = content.style.display === 'none';
    if (opening) {
        content.style.display = 'block';
        icon.innerHTML = '&#9660;';
    } else {
        content.style.display = 'none';
        icon.innerHTML = '&#9654;';
    }

    syncTimelineSectionUI();

    requestAnimationFrame(() => {
        if (scrollIntoViewIfOpening && opening && contentId === 'economics-content') {
            const container = document.getElementById('timeline-container');
            if (container) {
                container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }
        }
        map.invalidateSize({ pan: false, animate: false });
    });
};

window.setPriceGraphMode = function (mode) {
    if (state.priceGraphMode === mode) return;
    state.priceGraphMode = mode;
    renderBottomTimeline(true);
};

window.togglePriceGraphMode = function () {
    state.priceGraphMode = state.priceGraphMode === 'absolute' ? 'relative' : 'absolute';
    renderBottomTimeline(true);
};

window.handleAxisYearClick = function (event, startYear, endYear, pixelsPerYear) {
    const axis = event.currentTarget;
    const rect = axis.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const rawYear = Math.round(startYear + (clickX / pixelsPerYear));
    const clampedYear = Math.max(1400, Math.min(1700, Math.min(endYear, Math.max(startYear, rawYear))));
    setActiveYear(clampedYear);
};

const SHOW_WELCOME_PROMPT = true;
let isDataLoaded = false;

function setActiveYear(year, refreshMap = true) {
    const clamped = Math.max(1400, Math.min(1700, parseInt(year, 10)));
    if (Number.isNaN(clamped)) return;

    state.currentSelectedYear = clamped;
    const slider = document.getElementById('yearSlider');
    const display = document.getElementById('yearDisplay');
    if (slider) slider.value = clamped;
    if (display) display.innerText = clamped;

    updateTimelineActiveYearCursor();

    if (refreshMap) {
        updateMap();
        if (state.colorMode === 'price') {
            updateLegend();
        }
        if (state.currentProperty && state.currentView === 'owners') {
            renderSidebarContent();
        }
    }
}

function getPropertyActiveSpan(prop) {
    let minY = Infinity;
    let maxY = -Infinity;
    (prop.dhs || []).forEach(d => {
        const s = parseInt(d.start || d.from, 10);
        const e = parseInt(d.end || d.to, 10);
        if (!Number.isNaN(s) && s < minY) minY = s;
        if (!Number.isNaN(e) && e > maxY) maxY = e;
    });
    if (minY === Infinity && prop.h) {
        prop.h.forEach(r => {
            if (r.s < minY) minY = r.s;
            if (r.e > maxY) maxY = r.e;
        });
    }
    return minY !== Infinity ? `${minY}–${maxY}` : '';
}

// Curated archival pigment palette (golden-angle hue spacing, muted historical saturation)
function generateArchivalPalette(keys) {
    const palette = {};
    const goldenAngle = 137.508;
    const lightLevels = [38, 46, 33, 43];

    keys.forEach((key, i) => {
        const hue = Math.round((i * goldenAngle + 14) % 360);
        // Soften saturation in the harsh yellow-green band (75–135 deg)
        const sat = (hue >= 75 && hue <= 135) ? 36 : (44 + (i % 3) * 4);
        const light = lightLevels[i % lightLevels.length];
        palette[key] = `hsl(${hue}, ${sat}%, ${light}%)`;
    });
    return palette;
}

function setupPanelResizer() {
    const panel = document.getElementById('bottom-panel');
    const resizer = document.getElementById('panel-resizer');
    if (!panel || !resizer) return;

    let resizing = false;
    let startY = 0;
    let startHeight = 0;

    resizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        resizing = true;
        startY = e.clientY;
        startHeight = panel.getBoundingClientRect().height;
        document.body.style.cursor = 'ns-resize';
    });

    window.addEventListener('mousemove', (e) => {
        if (!resizing) return;
        const delta = startY - e.clientY;
        const maxPx = Math.round(window.innerHeight * 0.72);
        const nextHeight = Math.max(140, Math.min(maxPx, startHeight + delta));
        panel.style.maxHeight = '72vh';
        panel.style.height = `${nextHeight}px`;
    });

    resizer.addEventListener('dblclick', () => {
        panel.style.height = '';
        panel.style.maxHeight = '';
        map.invalidateSize({ pan: false, animate: false });
    });

    window.addEventListener('mouseup', () => {
        if (resizing) {
            resizing = false;
            document.body.style.cursor = '';
            map.invalidateSize({ pan: false, animate: false });
        }
    });
}

// 2. Setup DOM Event Listeners
document.addEventListener('DOMContentLoaded', () => {
    setupModalInteractions();
    setupPanelResizer();

    // Time Dock controls
    const slider = document.getElementById('yearSlider');
    const display = document.getElementById('yearDisplay');

    slider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        display.innerText = val;
        state.currentSelectedYear = val;
        updateTimelineActiveYearCursor();
    });

    slider.addEventListener('change', (e) => {
        setActiveYear(parseInt(e.target.value, 10), true);
    });

    document.querySelectorAll('.year-step-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const step = parseInt(btn.dataset.step, 10);
            setActiveYear(state.currentSelectedYear + step, true);
        });
    });

    document.querySelectorAll('.year-tick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const yr = parseInt(btn.dataset.year, 10);
            setActiveYear(yr, true);
        });
    });

    // Unified Layers & Legend Panel controls
    const layersPanel = document.getElementById('layers-panel');
    const layersToggle = document.getElementById('layers-panel-toggle');
    const layersCollapseBtn = document.getElementById('layers-collapse-btn');

    if (layersPanel && layersToggle) {
        layersToggle.addEventListener('click', () => {
            const collapsed = layersPanel.classList.toggle('collapsed');
            if (layersCollapseBtn) {
                layersCollapseBtn.setAttribute('aria-expanded', String(!collapsed));
            }
        });
    }

    document.querySelectorAll('.seg-btn[data-basemap]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.seg-btn[data-basemap]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            setBaseMap(btn.dataset.basemap);
        });
    });

    const toggleWallsEl = document.getElementById('toggleWalls');
    if (toggleWallsEl) {
        toggleWallsEl.addEventListener('change', (e) => toggleOverlay('walls', e.target.checked));
    }

    const toggleInstEl = document.getElementById('toggleInstitutions');
    if (toggleInstEl) {
        toggleInstEl.addEventListener('change', (e) => toggleOverlay('institutions', e.target.checked));
    }

    document.getElementById('mapColorMode').addEventListener('change', (e) => {
        state.colorMode = e.target.value;
        state.activeFilter = null;
        updateMap();
        updateLegend();
    });

    const clearFilterBtn = document.getElementById('clear-filter-btn');
    if (clearFilterBtn) {
        clearFilterBtn.addEventListener('click', () => {
            state.activeFilter = null;
            resetLegendHighlight();
            updateLegend();
        });
    }

    // Reopen Sidebar Tab
    const reopenTab = document.getElementById('sidebar-reopen-tab');
    if (reopenTab) {
        reopenTab.addEventListener('click', () => expandSidebar());
    }

    // Dismissible Empty Hint
    const dismissHintBtn = document.getElementById('dismiss-hint-btn');
    if (dismissHintBtn) {
        dismissHintBtn.addEventListener('click', () => {
            const hint = document.getElementById('map-empty-hint');
            if (hint) hint.style.display = 'none';
        });
    }

    // Search Bar & Autocomplete
    const searchInput = document.getElementById('propertySearch');
    const clearSearchBtn = document.getElementById('search-clear-btn');
    const searchKbd = document.querySelector('.search-kbd');
    const autocompleteList = document.getElementById('autocomplete-list');

    function updateSearchChrome() {
        const hasVal = searchInput.value.length > 0;
        if (clearSearchBtn) clearSearchBtn.style.display = hasVal ? 'block' : 'none';
        if (searchKbd) searchKbd.style.display = hasVal ? 'none' : 'inline-block';
    }

    searchInput.addEventListener('input', function () {
        updateSearchChrome();
        const val = this.value.trim().toLowerCase();
        autocompleteList.innerHTML = '';

        if (!val) {
            autocompleteList.classList.remove('open');
            return;
        }

        const matches = state.propertyData.filter(p =>
            p.id.toLowerCase().includes(val) ||
            (p.adrs && p.adrs.toLowerCase().includes(val))
        ).slice(0, 15);

        if (matches.length === 0) {
            autocompleteList.classList.remove('open');
            return;
        }

        matches.forEach(match => {
            const item = document.createElement('div');
            item.className = 'autocomplete-item';
            const address = match.adrs || 'No Address';
            const span = getPropertyActiveSpan(match);
            item.innerHTML = `
                <span class="autocomplete-address">${address}</span>
                <span class="autocomplete-meta">
                    <span>${match.id}</span>
                    ${span ? `<span>${span}</span>` : ''}
                </span>
            `;

            item.addEventListener('click', function () {
                searchInput.value = address;
                updateSearchChrome();
                autocompleteList.innerHTML = '';
                autocompleteList.classList.remove('open');
                focusProperty(match.id);
            });
            autocompleteList.appendChild(item);
        });

        autocompleteList.classList.add('open');
    });

    if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', () => {
            searchInput.value = '';
            autocompleteList.innerHTML = '';
            autocompleteList.classList.remove('open');
            updateSearchChrome();
            searchInput.focus();
        });
    }

    document.addEventListener('click', function (e) {
        if (!e.target.closest('#search-container')) {
            autocompleteList.innerHTML = '';
            autocompleteList.classList.remove('open');
        }
    });

    // Keyboard shortcuts (/ to focus search, Escape to close modals)
    document.addEventListener('keydown', (e) => {
        if (e.key === '/' && document.activeElement !== searchInput && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
            e.preventDefault();
            searchInput.focus();
        } else if (e.key === 'Escape') {
            const docModal = document.getElementById('modal-overlay');
            const introModal = document.getElementById('intro-modal-overlay');
            const welcomeModal = document.getElementById('welcome-prompt-overlay');

            if (docModal && docModal.style.display === 'flex') {
                closeModal();
            } else if (introModal && introModal.style.display === 'flex') {
                introModal.style.display = 'none';
            } else if (welcomeModal && welcomeModal.style.display === 'flex') {
                welcomeModal.style.display = 'none';
                localStorage.setItem('hasSeenIntroPrompt', 'true');
            }
        }
    });
});

// 3. Fetch Data & Bootstrap the Application
Promise.all([
    fetch('prepare_data/geometries.geojson').then(res => res.json()),
    fetch('prepare_data/actors.json').then(res => res.json()),
    fetch('prepare_data/documents.json').then(res => res.json()),
    fetch('prepare_data/zuenfte.tsv').then(res => res.text()),
    fetch('datasets/price_history.json').then(res => res.json()),
    fetch('datasets/price_colorscale_stats.json').then(res => res.json()),
    fetch('datasets/occ_groups.json').then(res => res.json())
]).then(([geoJsonData, fetchedPersons, fetchedDocs, tsvData, fetchedPrices, fetchedPriceScales, fetchedGroupings]) => {
    geoJsonData.features.sort((a, b) => (b.properties.area || 0) - (a.properties.area || 0));

    const propertyLookup = {};

    geoJsonData.features.forEach(f => {
        if (typeof f.properties.h === 'string') f.properties.h = JSON.parse(f.properties.h);
        if (typeof f.properties.dhs === 'string') f.properties.dhs = JSON.parse(f.properties.dhs);

        f.properties.price_history = [];
        propertyLookup[f.properties.id] = f.properties;
    });

    if (fetchedPrices) {
        fetchedPrices.forEach(priceRecord => {
            const targetProperty = propertyLookup[priceRecord.collection_id];
            if (targetProperty) {
                targetProperty.price_history.push(priceRecord);
            }
        });
    }

    state.propertyData = geoJsonData.features.map(f => f.properties);
    state.personsData = fetchedPersons;
    state.documentsData = fetchedDocs;
    state.priceScales = fetchedPriceScales || {};

    // Index owned properties and confirmed active years per actor for O(1) lookup
    const actorPropIndex = {};
    state.propertyData.forEach(p => {
        const adrs = p.adrs || p.id;
        (p.h || []).forEach(record => {
            const ids = Array.isArray(record.p) ? record.p : [record.p];
            let years = [record.fc, record.lc, record.sc, record.ec].filter(y => y !== null && y !== undefined);
            if (years.length === 0) {
                years = [record.s, record.e].filter(y => y !== null && y !== undefined);
            }
            const recMin = years.length > 0 ? Math.min(...years) : null;
            const recMax = years.length > 0 ? Math.max(...years) : null;

            ids.forEach(aid => {
                if (!aid) return;
                if (!actorPropIndex[aid]) actorPropIndex[aid] = {};
                const existing = actorPropIndex[aid][p.id];
                if (!existing) {
                    actorPropIndex[aid][p.id] = { id: p.id, adrs, minY: recMin, maxY: recMax };
                } else {
                    if (recMin !== null && (existing.minY === null || recMin < existing.minY)) existing.minY = recMin;
                    if (recMax !== null && (existing.maxY === null || recMax > existing.maxY)) existing.maxY = recMax;
                }
            });
        });
    });
    const finalActorProps = {};
    for (const [aid, propMap] of Object.entries(actorPropIndex)) {
        finalActorProps[aid] = Object.values(propMap).sort((a, b) => (a.minY ?? 9999) - (b.minY ?? 9999));
    }
    state.actorProperties = finalActorProps;

    const lines = tsvData.trim().split('\n');
    const headers = lines[0].split('\t').map(h => h.trim());
    const normIdx = headers.indexOf('Normvarianten');
    const zunftIdx = headers.indexOf('Zunft');
    const gewIdx = headers.indexOf('Gewerbe');

    const uniqueZuenfte = new Set();
    const uniqueGewerbe = new Set();

    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split('\t');
        if (cols.length <= Math.max(normIdx, zunftIdx, gewIdx)) continue;

        const variants = cols[normIdx].split(';').map(v => v.trim().toLowerCase()).filter(v => v);
        if (variants.length === 0) continue;

        const concept = variants[0];
        const zunft = cols[zunftIdx] ? cols[zunftIdx].trim() : '';
        const gewerbe = cols[gewIdx] ? cols[gewIdx].trim() : '';

        if (zunft) uniqueZuenfte.add(zunft);
        if (gewerbe) uniqueGewerbe.add(gewerbe);

        variants.forEach(v => {
            state.occupationLookup[v] = { concept, zunft, gewerbe, group: null };
        });
    }

    for (const [groupName, variants] of Object.entries(fetchedGroupings)) {
        variants.forEach(v => {
            const lowerV = v.toLowerCase();
            if (!state.occupationLookup[lowerV]) {
                state.occupationLookup[lowerV] = { concept: lowerV, zunft: '', gewerbe: '', group: groupName };
            } else {
                state.occupationLookup[lowerV].group = groupName;
            }
        });
    }

    const conceptCounts = {};
    Object.values(fetchedPersons).forEach(actor => {
        if (actor.occ && actor.occ.length > 0) {
            const occ = actor.occ[0].toLowerCase();
            const mapping = state.occupationLookup[occ];
            if (mapping) {
                conceptCounts[mapping.concept] = (conceptCounts[mapping.concept] || 0) + 1;
            }
        }
    });

    const top20Concepts = Object.entries(conceptCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(entry => entry[0]);

    state.palettes.group = generateArchivalPalette(Object.keys(fetchedGroupings));
    state.palettes.concept = generateArchivalPalette(top20Concepts);
    state.palettes.zunft = generateArchivalPalette(Array.from(uniqueZuenfte));
    state.palettes.gewerbe = generateArchivalPalette(Array.from(uniqueGewerbe));

    propertyLayer.addData(geoJsonData);
    updateMap();
    updateLegend();

    isDataLoaded = true;
    const banner = document.getElementById('loading-banner');
    if (banner) banner.style.display = 'none';

    const hint = document.getElementById('map-empty-hint');
    if (hint && !state.currentProperty && !state.selectedInstitution) {
        hint.style.display = 'flex';
    }
}).catch(err => {
    console.error('Error loading data:', err);
    const loadingText = document.getElementById('loading-text');
    const spinner = document.querySelector('#loading-banner .loading-spinner');
    if (spinner) spinner.style.display = 'none';
    if (loadingText) loadingText.textContent = 'Failed to load archive data. Check local HTTP server console.';
});

// Load optional city-wide potential matches asynchronously without blocking initial render
fetch('prepare_data/potential_matches.json')
    .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    })
    .then(data => {
        state.potentialMatches = (data && data.matches) ? data.matches : {};
        state.potentialMatchHomonyms = (data && data.homonyms) ? data.homonyms : {};
        state.potentialMatchesLoaded = true;
        if (state.selectedPerson || state.profileStack.length > 0) {
            renderSidebarContent();
        }
    })
    .catch(() => console.warn('Potential matches data not found (optional).'));

// Load institutions & city walls
fetch('institutions_data.json').then(res => res.json()).then(data => {
    state.institutionData = data;
    drawInstitutions();
    const toggleInstEl = document.getElementById('toggleInstitutions');
    if (!toggleInstEl || toggleInstEl.checked) {
        map.addLayer(institutionLayer);
    }
}).catch(() => console.warn('Institutions data not found (optional).'));

fetch('Stadtmauern_web.geojson').then(res => res.json()).then(data => {
    cityWallLayer.addData(data);
}).catch(() => console.warn('City walls data not found.'));

// Load intro.html
fetch('intro.html')
    .then(response => response.text())
    .then(html => {
        document.body.insertAdjacentHTML('beforeend', html);

        if (SHOW_WELCOME_PROMPT && !localStorage.getItem('hasSeenIntroPrompt')) {
            const promptOverlay = document.getElementById('welcome-prompt-overlay');
            if (promptOverlay) {
                promptOverlay.style.display = 'flex';

                document.getElementById('btn-yes-intro').onclick = () => {
                    promptOverlay.style.display = 'none';
                    localStorage.setItem('hasSeenIntroPrompt', 'true');
                    const introModal = document.getElementById('intro-modal-overlay');
                    if (introModal) introModal.style.display = 'flex';
                };

                document.getElementById('btn-no-intro').onclick = () => {
                    promptOverlay.style.display = 'none';
                    localStorage.setItem('hasSeenIntroPrompt', 'true');
                };
            }
        }
    })
    .catch(err => console.error('Failed to load intro.html', err));

// Silence unused variable lint in strict mode if needed
void isDataLoaded;
