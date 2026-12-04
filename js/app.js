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
    clearMatchHighlights,
    buildPropertyIndices,
    closeHoverTooltip,
    setRangeSyncHandler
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
import { parseFnameManualTsv, createPersonSearchIndex, foldDiacritics } from './personSearch.js';
import { renderHlsFootnote } from './hlsLinks.js';
import {
    readPermalink,
    startPermalinks,
    syncYearHash,
    getDossierPermalinkUrl,
    getCardPermalinkUrl,
    getShareViewUrl
} from './permalink.js';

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

window.setPriceMapScaleMode = function (mode) {
    if (state.priceMapScaleMode === mode) return;
    state.priceMapScaleMode = mode;
    updateMap(false);
    updateLegend();
};

window.switchConflictDossier = function (propertyId) {
    const target = state.propertyData.find(p => p.id === propertyId);
    if (!target) return;
    state.selectedInstitution = null;
    state.currentProperty = target;
    updateMap(false);
    renderSidebar();
};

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

function copyTextToClipboard(text) {
    if (!text) return Promise.reject(new Error('Empty text'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            const ok = document.execCommand('copy');
            ta.remove();
            if (ok) resolve();
            else reject(new Error('Copy failed'));
        } catch (err) {
            ta.remove();
            reject(err);
        }
    });
}

function flashCopied(el, copiedLabel = 'Copied!', durationMs = 1600) {
    if (!el) return;
    if (el._copyTimer) clearTimeout(el._copyTimer);
    const span = el.querySelector('span');
    if (span) {
        if (el.dataset.origLabel === undefined) {
            el.dataset.origLabel = span.textContent;
        }
        span.textContent = copiedLabel;
    } else {
        if (el.dataset.origTitle === undefined) {
            el.dataset.origTitle = el.getAttribute('title') || '';
        }
        el.setAttribute('title', copiedLabel);
    }
    el.classList.add('copied');
    el._copyTimer = setTimeout(() => {
        el.classList.remove('copied');
        if (span && el.dataset.origLabel !== undefined) {
            span.textContent = el.dataset.origLabel;
        } else if (el.dataset.origTitle !== undefined) {
            el.setAttribute('title', el.dataset.origTitle);
        }
        el._copyTimer = null;
    }, durationMs);
}

function getActiveBaseMap() {
    const activeBtn = document.querySelector('.seg-btn[data-basemap].active');
    return activeBtn ? activeBtn.dataset.basemap : '1862';
}

function applyPermalinkMapState({ mode, scale, base, hide, range, filter } = {}) {
    let needsMapRefresh = false;

    if (mode) {
        state.colorMode = mode;
        state.activeFilter = null;
        const modeSelect = document.getElementById('mapColorMode');
        if (modeSelect) modeSelect.value = mode;
        needsMapRefresh = true;
    }

    if (scale) {
        state.priceMapScaleMode = scale;
        needsMapRefresh = true;
    }

    if (base) {
        document.querySelectorAll('.seg-btn[data-basemap]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.basemap === base);
        });
        setBaseMap(base);
    }

    if (hide) {
        const showWalls = !hide.includes('walls');
        const showInst = !hide.includes('inst');
        const toggleWallsEl = document.getElementById('toggleWalls');
        const toggleInstEl = document.getElementById('toggleInstitutions');
        if (toggleWallsEl) toggleWallsEl.checked = showWalls;
        if (toggleInstEl) toggleInstEl.checked = showInst;
        toggleOverlay('walls', showWalls);
        toggleOverlay('institutions', showInst);
    }

    if (range) {
        setActiveRange(range.start, range.end, { refreshMap: false, stopPlay: true });
        needsMapRefresh = true;
    }

    if (filter && state.colorMode !== 'price') {
        const lower = filter.toLowerCase();
        if (lower === 'other') {
            state.activeFilter = 'other';
            needsMapRefresh = true;
        } else {
            const palette = state.palettes[state.colorMode] || {};
            const matchedKey = Object.hasOwn(palette, filter)
                ? filter
                : Object.keys(palette).find(k => k.toLowerCase() === lower);
            if (matchedKey) {
                state.activeFilter = matchedKey;
                needsMapRefresh = true;
            } else {
                console.warn(`Unknown filter "${filter}" for mode "${state.colorMode}"`);
            }
        }
    }

    if (needsMapRefresh) {
        updatePriceWarningBanner();
        updateMap(true);
        updateLegend();
    }
}

window.copyDossierLink = function (btnEl) {
    const url = getDossierPermalinkUrl();
    if (!url) return;
    copyTextToClipboard(url).then(() => flashCopied(btnEl, 'Copied!')).catch(() => {});
};

window.copyCardLink = function (docId, btnEl) {
    const url = getCardPermalinkUrl(docId);
    if (!url) return;
    copyTextToClipboard(url).then(() => flashCopied(btnEl, 'Copied!')).catch(() => {});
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
    const clampedCenter = Math.max(1400, Math.min(1700, Math.min(endYear, Math.max(startYear, rawYear))));
    const span = Math.max(0, state.endYear - state.startYear);
    let nextStart = Math.max(1400, clampedCenter - Math.floor(span / 2));
    let nextEnd = Math.min(1700, nextStart + span);
    if (nextEnd === 1700) {
        nextStart = Math.max(1400, 1700 - span);
    }
    setActiveRange(nextStart, nextEnd, { refreshMap: true, stopPlay: true });
};

const SHOW_WELCOME_PROMPT = true;
const MIN_YEAR = 1400;
const MAX_YEAR = 1700;
let isDataLoaded = false;
let refreshOpenSearch = null;
let playTimer = null;

function updatePriceWarningBanner() {
    const warningEl = document.getElementById('price-window-warning');
    if (!warningEl) return;
    const span = state.endYear - state.startYear;
    const show = state.colorMode === 'price' && span < 25;
    warningEl.style.display = show ? 'flex' : 'none';
}

function syncTimeRangeUI() {
    const s = state.startYear;
    const e = state.endYear;
    const span = e - s;

    const display = document.getElementById('yearDisplay');
    if (display) {
        display.innerText = span === 0 ? `${s}` : `${s}–${e}`;
    }

    const pctStart = ((s - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;
    const pctEnd = ((e - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;

    const thumbStart = document.getElementById('range-thumb-start');
    const thumbEnd = document.getElementById('range-thumb-end');
    const fill = document.getElementById('range-fill');

    if (thumbStart) {
        thumbStart.style.left = `${pctStart}%`;
        thumbStart.setAttribute('aria-valuenow', String(s));
    }
    if (thumbEnd) {
        thumbEnd.style.left = `${pctEnd}%`;
        thumbEnd.setAttribute('aria-valuenow', String(e));
    }
    if (fill) {
        fill.style.left = `${pctStart}%`;
        fill.style.width = `${Math.max(0.8, pctEnd - pctStart)}%`;
    }

    document.querySelectorAll('.range-preset-btn[data-span]').forEach(btn => {
        const targetSpan = parseInt(btn.dataset.span, 10);
        btn.classList.toggle('active', targetSpan === span);
    });

    updatePriceWarningBanner();
    updateTimelineActiveYearCursor();
}

function stopPlayback() {
    if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
    }
    const wasPlaying = state.isPlaying;
    state.isPlaying = false;

    const btn = document.getElementById('play-toggle-btn');
    const playSvg = document.getElementById('play-icon-svg');
    const pauseSvg = document.getElementById('pause-icon-svg');
    if (btn) {
        btn.classList.remove('playing');
        btn.setAttribute('aria-pressed', 'false');
        btn.setAttribute('aria-label', 'Play timeline');
    }
    if (playSvg) playSvg.style.display = 'block';
    if (pauseSvg) pauseSvg.style.display = 'none';

    if (wasPlaying) {
        updateMap(true);
        if (state.colorMode === 'price') updateLegend();
        if (state.currentProperty && state.currentView === 'owners') renderSidebarContent();
    }
}

function advancePlaybackFrame() {
    const span = state.endYear - state.startYear;
    const step = state.playStep;
    if (state.endYear >= MAX_YEAR) {
        stopPlayback();
        return;
    }
    let nextEnd = Math.min(MAX_YEAR, state.endYear + step);
    let nextStart = Math.max(MIN_YEAR, nextEnd - span);
    setActiveRange(nextStart, nextEnd, { refreshMap: true, isPlaying: true });
    if (nextEnd >= MAX_YEAR) {
        stopPlayback();
    }
}

function startPlayback() {
    stopPlayback();
    closeHoverTooltip();

    const span = state.endYear - state.startYear;
    if (state.endYear >= MAX_YEAR) {
        setActiveRange(MIN_YEAR, Math.min(MAX_YEAR, MIN_YEAR + span), { refreshMap: true, isPlaying: true });
    }

    state.isPlaying = true;
    const btn = document.getElementById('play-toggle-btn');
    const playSvg = document.getElementById('play-icon-svg');
    const pauseSvg = document.getElementById('pause-icon-svg');
    if (btn) {
        btn.classList.add('playing');
        btn.setAttribute('aria-pressed', 'true');
        btn.setAttribute('aria-label', 'Pause timeline');
    }
    if (playSvg) playSvg.style.display = 'none';
    if (pauseSvg) pauseSvg.style.display = 'block';

    const intervalMs = state.playStep === 10 ? 620 : 420;
    playTimer = setInterval(advancePlaybackFrame, intervalMs);
}

function togglePlayback() {
    if (state.isPlaying) {
        stopPlayback();
    } else {
        startPlayback();
    }
}

function setActiveRange(startYear, endYear, options = {}) {
    const { refreshMap = true, isPlaying = false, stopPlay = false } = options;
    if (stopPlay && state.isPlaying) {
        stopPlayback();
    }

    let s = Math.max(MIN_YEAR, Math.min(MAX_YEAR, parseInt(startYear, 10)));
    let e = Math.max(MIN_YEAR, Math.min(MAX_YEAR, parseInt(endYear, 10)));
    if (Number.isNaN(s) || Number.isNaN(e)) return;
    if (s > e) {
        const tmp = s;
        s = e;
        e = tmp;
    }

    state.startYear = s;
    state.endYear = e;
    state.currentSelectedYear = s;

    syncTimeRangeUI();
    syncYearHash();

    if (refreshMap) {
        updateMap(true);
        if (state.colorMode === 'price') {
            updateLegend();
        }
        if (!isPlaying && state.currentProperty && state.currentView === 'owners') {
            renderSidebarContent();
        }
    }
}

function setupRangeSlider() {
    const track = document.getElementById('range-slider-track');
    const thumbStart = document.getElementById('range-thumb-start');
    const thumbEnd = document.getElementById('range-thumb-end');
    const fill = document.getElementById('range-fill');
    if (!track || !thumbStart || !thumbEnd || !fill) return;

    let dragMode = null; // 'start' | 'end' | 'window'
    let dragAnchorYear = 0;
    let initialStart = 1450;
    let initialEnd = 1460;
    let rafPending = false;

    function clientXToYear(clientX) {
        const rect = track.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        return Math.round(MIN_YEAR + ratio * (MAX_YEAR - MIN_YEAR));
    }

    function scheduleMapRefresh() {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            updateMap(false);
            if (state.colorMode === 'price') updateLegend();
        });
    }

    thumbStart.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        stopPlayback();
        dragMode = 'start';
        thumbStart.classList.add('dragging');
        thumbStart.setPointerCapture(e.pointerId);
    });

    thumbEnd.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        stopPlayback();
        dragMode = 'end';
        thumbEnd.classList.add('dragging');
        thumbEnd.setPointerCapture(e.pointerId);
    });

    fill.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        stopPlayback();
        dragMode = 'window';
        dragAnchorYear = clientXToYear(e.clientX);
        initialStart = state.startYear;
        initialEnd = state.endYear;
        fill.setPointerCapture(e.pointerId);
    });

    track.addEventListener('pointerdown', (e) => {
        if (e.target === thumbStart || e.target === thumbEnd || e.target === fill) return;
        stopPlayback();
        const clickedYear = clientXToYear(e.clientX);
        const span = state.endYear - state.startYear;
        let nextStart = Math.max(MIN_YEAR, clickedYear - Math.floor(span / 2));
        let nextEnd = Math.min(MAX_YEAR, nextStart + span);
        if (nextEnd === MAX_YEAR) {
            nextStart = Math.max(MIN_YEAR, MAX_YEAR - span);
        }
        setActiveRange(nextStart, nextEnd, { refreshMap: true, stopPlay: true });
    });

    window.addEventListener('pointermove', (e) => {
        if (!dragMode) return;
        const yr = clientXToYear(e.clientX);

        if (dragMode === 'start') {
            const nextStart = Math.max(MIN_YEAR, Math.min(state.endYear, yr));
            setActiveRange(nextStart, state.endYear, { refreshMap: false });
        } else if (dragMode === 'end') {
            const nextEnd = Math.min(MAX_YEAR, Math.max(state.startYear, yr));
            setActiveRange(state.startYear, nextEnd, { refreshMap: false });
        } else if (dragMode === 'window') {
            const delta = yr - dragAnchorYear;
            const span = initialEnd - initialStart;
            let nextStart = initialStart + delta;
            let nextEnd = initialEnd + delta;
            if (nextStart < MIN_YEAR) {
                nextStart = MIN_YEAR;
                nextEnd = MIN_YEAR + span;
            } else if (nextEnd > MAX_YEAR) {
                nextEnd = MAX_YEAR;
                nextStart = MAX_YEAR - span;
            }
            setActiveRange(nextStart, nextEnd, { refreshMap: false });
        }
        scheduleMapRefresh();
    });

    window.addEventListener('pointerup', () => {
        if (!dragMode) return;
        dragMode = null;
        thumbStart.classList.remove('dragging');
        thumbEnd.classList.remove('dragging');
        updateMap(true);
        if (state.colorMode === 'price') updateLegend();
        if (state.currentProperty && state.currentView === 'owners') renderSidebarContent();
    });

    function handleThumbKey(e, isStart) {
        const delta = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (isStart) setActiveRange(Math.max(MIN_YEAR, state.startYear - delta), state.endYear, { refreshMap: true, stopPlay: true });
            else setActiveRange(state.startYear, Math.max(state.startYear, state.endYear - delta), { refreshMap: true, stopPlay: true });
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (isStart) setActiveRange(Math.min(state.endYear, state.startYear + delta), state.endYear, { refreshMap: true, stopPlay: true });
            else setActiveRange(state.startYear, Math.min(MAX_YEAR, state.endYear + delta), { refreshMap: true, stopPlay: true });
        }
    }

    thumbStart.addEventListener('keydown', (e) => handleThumbKey(e, true));
    thumbEnd.addEventListener('keydown', (e) => handleThumbKey(e, false));
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatYearSpan(minY, maxY) {
    if (minY === null || minY === undefined || maxY === null || maxY === undefined) return '';
    return minY === maxY ? `${minY}` : `${minY}–${maxY}`;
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
    setupRangeSlider();
    setRangeSyncHandler(setActiveRange);
    syncTimeRangeUI();

    const playToggleBtn = document.getElementById('play-toggle-btn');
    if (playToggleBtn) {
        playToggleBtn.addEventListener('click', togglePlayback);
    }

    document.querySelectorAll('.play-step-btn[data-play-step]').forEach(btn => {
        btn.addEventListener('click', () => {
            const step = parseInt(btn.dataset.playStep, 10);
            state.playStep = step === 10 ? 10 : 1;
            document.querySelectorAll('.play-step-btn[data-play-step]').forEach(b => {
                const isActive = parseInt(b.dataset.playStep, 10) === state.playStep;
                b.classList.toggle('active', isActive);
                b.setAttribute('aria-pressed', String(isActive));
            });
            if (state.isPlaying) {
                startPlayback();
            }
        });
    });

    document.querySelectorAll('.year-step-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const step = parseInt(btn.dataset.step, 10);
            const span = state.endYear - state.startYear;
            let nextStart = state.startYear + step;
            let nextEnd = state.endYear + step;
            if (nextStart < MIN_YEAR) {
                nextStart = MIN_YEAR;
                nextEnd = MIN_YEAR + span;
            } else if (nextEnd > MAX_YEAR) {
                nextEnd = MAX_YEAR;
                nextStart = MAX_YEAR - span;
            }
            setActiveRange(nextStart, nextEnd, { refreshMap: true, stopPlay: true });
        });
    });

    document.querySelectorAll('.range-preset-btn[data-span]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetSpan = parseInt(btn.dataset.span, 10);
            const mid = Math.round((state.startYear + state.endYear) / 2);
            let nextStart = Math.max(MIN_YEAR, mid - Math.floor(targetSpan / 2));
            let nextEnd = Math.min(MAX_YEAR, nextStart + targetSpan);
            if (nextEnd === MAX_YEAR) {
                nextStart = Math.max(MIN_YEAR, MAX_YEAR - targetSpan);
            }
            setActiveRange(nextStart, nextEnd, { refreshMap: true, stopPlay: true });
        });
    });

    document.querySelectorAll('.year-tick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const yr = parseInt(btn.dataset.year, 10);
            const span = state.endYear - state.startYear;
            let nextStart = Math.max(MIN_YEAR, yr - Math.floor(span / 2));
            let nextEnd = Math.min(MAX_YEAR, nextStart + span);
            if (nextEnd === MAX_YEAR) {
                nextStart = Math.max(MIN_YEAR, MAX_YEAR - span);
            }
            setActiveRange(nextStart, nextEnd, { refreshMap: true, stopPlay: true });
        });
    });

    const widenPriceBtn = document.getElementById('widen-price-window-btn');
    if (widenPriceBtn) {
        widenPriceBtn.addEventListener('click', () => {
            const mid = Math.round((state.startYear + state.endYear) / 2);
            let nextStart = Math.max(MIN_YEAR, mid - 12);
            let nextEnd = Math.min(MAX_YEAR, nextStart + 25);
            if (nextEnd === MAX_YEAR) {
                nextStart = Math.max(MIN_YEAR, MAX_YEAR - 25);
            }
            setActiveRange(nextStart, nextEnd, { refreshMap: true, stopPlay: true });
        });
    }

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
        updatePriceWarningBanner();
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

    // Header Share View Button & Popover
    const shareViewBtn = document.getElementById('share-view-btn');
    const sharePopover = document.getElementById('share-popover');
    const closeSharePopover = () => {
        if (sharePopover && !sharePopover.hidden) {
            sharePopover.hidden = true;
            if (shareViewBtn) shareViewBtn.setAttribute('aria-expanded', 'false');
        }
    };

    const copyCurrentMapView = () => {
        const toggleWallsEl = document.getElementById('toggleWalls');
        const toggleInstEl = document.getElementById('toggleInstitutions');
        const url = getShareViewUrl({
            map,
            baseMap: getActiveBaseMap(),
            showWalls: toggleWallsEl ? toggleWallsEl.checked : true,
            showInstitutions: toggleInstEl ? toggleInstEl.checked : true
        });
        copyTextToClipboard(url).then(() => flashCopied(shareViewBtn, 'Copied!')).catch(() => {});
    };

    if (shareViewBtn && sharePopover) {
        shareViewBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (state.currentProperty) {
                const nextHidden = !sharePopover.hidden;
                sharePopover.hidden = nextHidden;
                shareViewBtn.setAttribute('aria-expanded', String(!nextHidden));
            } else {
                closeSharePopover();
                copyCurrentMapView();
            }
        });

        sharePopover.querySelectorAll('[data-share-kind]').forEach(item => {
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                const kind = item.dataset.shareKind;
                closeSharePopover();
                if (kind === 'dossier') {
                    const url = getDossierPermalinkUrl();
                    if (url) copyTextToClipboard(url).then(() => flashCopied(shareViewBtn, 'Copied!')).catch(() => {});
                } else {
                    copyCurrentMapView();
                }
            });
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.share-menu-wrap')) {
                closeSharePopover();
            }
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
    const modeButtons = document.querySelectorAll('.search-mode-btn[data-search-mode]');

    const SEARCH_PLACEHOLDERS = {
        all: 'Search address, person, or dossier ID...',
        address: 'Search address or dossier ID...',
        person: 'Search person name (e.g. Johann von Amerbach)...'
    };

    const RECOMMENDED_PERSONS = [
        { query: 'Konrad Witz', meta: 'Painter · c. 1400–1446' },
        { query: 'Johann von Amerbach', meta: 'Humanist Printer · c. 1440–1513' },
        { query: 'Johann Froben', meta: 'Printer & Publisher · c. 1460–1527' },
        { query: 'Urs Graf', meta: 'Goldsmith & Printmaker · c. 1485–1528' },
        { query: 'Hans Holbein', meta: 'Renaissance Painter · 1497–1543' },
        { query: 'Isaac Keller', meta: 'Physician · 1530–1596, fled 1579' },
        { query: 'Felix Platter', meta: 'Physician & Chronicler · 1536–1614' },
        { query: 'Caspar Bauhin', meta: 'Botanist & Anatomist · 1560–1624' },
        { query: 'Johann Rudolf Wettstein', meta: 'Mayor of Basel · 1594–1666' }
    ];

    const RECOMMENDED_ADDRESSES = [
        { query: 'Freie Strasse', meta: 'Commercial spine' },
        { query: 'Münsterplatz', meta: 'Cathedral hill' },
        { query: 'Marktplatz', meta: 'Town hall square' },
        { query: 'Rheingasse', meta: 'Kleinbasel riverfront' },
        { query: 'Spalenberg', meta: 'Craft & guild quarter' }
    ];

    let searchDebounceTimer = null;
    let activeAutocompleteIdx = -1;
    let currentAutocompleteActions = [];

    function updateSearchChrome() {
        const hasVal = searchInput.value.length > 0;
        if (clearSearchBtn) clearSearchBtn.style.display = hasVal ? 'block' : 'none';
        if (searchKbd) searchKbd.style.display = hasVal ? 'none' : 'inline-block';
    }

    function clearHoverHighlightSafe() {
        if (!state.showingAllMatchesOnMap) {
            clearMatchHighlights();
        }
    }

    function closeAutocomplete() {
        autocompleteList.innerHTML = '';
        autocompleteList.classList.remove('open');
        activeAutocompleteIdx = -1;
        currentAutocompleteActions = [];
        clearHoverHighlightSafe();
    }

    function showRecommendedSearches() {
        autocompleteList.innerHTML = '';
        activeAutocompleteIdx = -1;
        currentAutocompleteActions = [];
        clearHoverHighlightSafe();

        const isAddressMode = state.searchMode === 'address';
        const recommendations = isAddressMode ? RECOMMENDED_ADDRESSES : RECOMMENDED_PERSONS;
        const subtitle = isAddressMode ? 'Notable Basel Streets' : 'Notable Basel Figures';

        const hdr = document.createElement('div');
        hdr.className = 'autocomplete-section-header';
        hdr.innerHTML = `<span>Recommended Searches</span><span class="autocomplete-section-count">${escapeHtml(subtitle)}</span>`;
        autocompleteList.appendChild(hdr);

        const searchIconSvg = `<svg class="autocomplete-suggestion-icon" viewBox="0 0 20 20" width="13" height="13" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12.8 12.8 L17 17" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

        recommendations.forEach(rec => {
            const item = document.createElement('div');
            item.className = 'autocomplete-item autocomplete-suggestion';
            item.innerHTML = `
                <div class="autocomplete-suggestion-left">
                    ${searchIconSvg}
                    <span class="autocomplete-address">${escapeHtml(rec.query)}</span>
                </div>
                <span class="autocomplete-suggestion-meta">${escapeHtml(rec.meta)}</span>
            `;

            const onSelect = (event) => {
                if (event) event.stopPropagation();
                if (searchDebounceTimer) {
                    clearTimeout(searchDebounceTimer);
                    searchDebounceTimer = null;
                }
                searchInput.value = rec.query;
                updateSearchChrome();
                runSearch();
                searchInput.focus();
            };

            item.addEventListener('click', onSelect);
            currentAutocompleteActions.push({ onSelect, propIds: [] });
            autocompleteList.appendChild(item);
        });

        autocompleteList.classList.add('open');
    }

    function setActiveAutocompleteItem(nextIdx) {
        const items = autocompleteList.querySelectorAll('.autocomplete-item');
        if (items.length === 0) {
            activeAutocompleteIdx = -1;
            return;
        }
        items.forEach(el => el.classList.remove('active'));
        if (nextIdx < 0) nextIdx = items.length - 1;
        if (nextIdx >= items.length) nextIdx = 0;
        activeAutocompleteIdx = nextIdx;
        const activeEl = items[activeAutocompleteIdx];
        activeEl.classList.add('active');
        activeEl.scrollIntoView({ block: 'nearest' });

        const action = currentAutocompleteActions[activeAutocompleteIdx];
        if (action && action.propIds && action.propIds.length > 0) {
            highlightMatchProperties(action.propIds, 'hover', 2);
        } else {
            clearHoverHighlightSafe();
        }
    }

    function runSearch() {
        const rawVal = searchInput.value.trim();
        autocompleteList.innerHTML = '';
        activeAutocompleteIdx = -1;
        currentAutocompleteActions = [];

        if (!rawVal) {
            closeAutocomplete();
            return;
        }

        const mode = state.searchMode || 'all';
        const foldedVal = foldDiacritics(rawVal);

        let allPropMatches = [];
        if (mode === 'all' || mode === 'address') {
            allPropMatches = state.propertyData.filter(p =>
                p.id.toLowerCase().includes(foldedVal) ||
                (p.adrs && foldDiacritics(p.adrs).includes(foldedVal))
            );
        }

        let personSearchRes = { results: [], totalMatches: 0 };
        if ((mode === 'all' || mode === 'person') && rawVal.length >= 2 && state.personSearchIndex) {
            const personFetchLimit = mode === 'person' ? 25 : 20;
            personSearchRes = state.personSearchIndex.search(rawVal, { limit: personFetchLimit });
        }

        let propLimit = 15;
        let personLimit = 25;
        if (mode === 'all') {
            if (allPropMatches.length > 0 && personSearchRes.results.length > 0) {
                propLimit = 6;
                personLimit = 12;
            } else {
                propLimit = 15;
                personLimit = 20;
            }
        }

        const propMatches = allPropMatches.slice(0, propLimit);
        const personMatches = personSearchRes.results.slice(0, personLimit);

        if (propMatches.length === 0 && personMatches.length === 0) {
            clearHoverHighlightSafe();
            if (mode === 'person' && rawVal.length < 2) {
                autocompleteList.innerHTML = `<div class="autocomplete-empty">Type at least 2 characters to search person names&hellip;</div>`;
                autocompleteList.classList.add('open');
            } else if (isDataLoaded) {
                autocompleteList.innerHTML = `<div class="autocomplete-empty">No matching ${mode === 'address' ? 'addresses' : (mode === 'person' ? 'persons' : 'properties or persons')} found.</div>`;
                autocompleteList.classList.add('open');
            } else {
                autocompleteList.classList.remove('open');
            }
            return;
        }

        const showSectionHeaders = (mode === 'all') || (propMatches.length > 0 && personMatches.length > 0);

        if (propMatches.length > 0) {
            if (showSectionHeaders) {
                const hdr = document.createElement('div');
                hdr.className = 'autocomplete-section-header';
                hdr.innerHTML = `<span>Properties</span><span class="autocomplete-section-count">${allPropMatches.length}</span>`;
                autocompleteList.appendChild(hdr);
            }

            propMatches.forEach(match => {
                const item = document.createElement('div');
                item.className = 'autocomplete-item';
                const address = match.adrs || 'No Address';
                const span = getPropertyActiveSpan(match);
                item.innerHTML = `
                    <div class="autocomplete-primary-row">
                        <span class="autocomplete-address">${escapeHtml(address)}</span>
                        ${span ? `<span class="autocomplete-years">${escapeHtml(span)}</span>` : ''}
                    </div>
                    <div class="autocomplete-meta">
                        <span class="autocomplete-meta-left">${escapeHtml(match.id)}</span>
                    </div>
                `;

                const onSelect = () => {
                    searchInput.value = address;
                    updateSearchChrome();
                    closeAutocomplete();
                    focusProperty(match.id);
                };

                item.addEventListener('click', onSelect);
                item.addEventListener('mouseenter', () => {
                    highlightMatchProperties([match.id], 'hover', 2);
                });
                item.addEventListener('mouseleave', clearHoverHighlightSafe);

                currentAutocompleteActions.push({ onSelect, propIds: [match.id] });
                autocompleteList.appendChild(item);
            });
        }

        if (personMatches.length > 0) {
            if (showSectionHeaders) {
                const hdr = document.createElement('div');
                hdr.className = 'autocomplete-section-header';
                const countLabel = personSearchRes.totalMatches > personMatches.length
                    ? `${personMatches.length} of ${personSearchRes.totalMatches}`
                    : `${personSearchRes.totalMatches}`;
                hdr.innerHTML = `<span>Persons</span><span class="autocomplete-section-count">${escapeHtml(countLabel)}</span>`;
                autocompleteList.appendChild(hdr);
            }

            personMatches.forEach(match => {
                const item = document.createElement('div');
                item.className = 'autocomplete-item';

                let badgeHtml = '';
                if (match.matchKind === 'anchor' && match.anchorDisplay) {
                    badgeHtml = `<span class="autocomplete-badge badge-anchor" title="Matched via first-name anchor ${escapeHtml(match.anchorDisplay)}">Anchor: ${escapeHtml(match.anchorDisplay)}</span>`;
                } else if (match.matchKind === 'fuzzy') {
                    badgeHtml = `<span class="autocomplete-badge badge-fuzzy" title="Fuzzy / phonetic spelling match">Fuzzy</span>`;
                }

                const yearSpan = formatYearSpan(match.minY, match.maxY);
                const variantLineHtml = (match.matchedVariant && match.matchedVariant !== match.name)
                    ? `<div class="autocomplete-variant-line">Variant: ${escapeHtml(match.matchedVariant)}</div>`
                    : '';

                const primaryProp = match.props && match.props.length > 0 ? match.props[0] : null;
                const propText = primaryProp
                    ? `${primaryProp.adrs}${match.props.length > 1 ? ` (+${match.props.length - 1})` : ''}`
                    : '';
                const occText = (match.occ && match.occ.length > 0)
                    ? match.occ.slice(0, 2).join(', ') + (match.occ.length > 2 ? '…' : '')
                    : '';

                item.innerHTML = `
                    <div class="autocomplete-primary-row">
                        <div class="autocomplete-primary-left">
                            <span class="autocomplete-address">${escapeHtml(match.name)}${renderHlsFootnote(match.actorId)}</span>
                            ${badgeHtml}
                        </div>
                        ${yearSpan ? `<span class="autocomplete-years">${escapeHtml(yearSpan)}</span>` : ''}
                    </div>
                    ${variantLineHtml}
                    ${(propText || occText) ? `<div class="autocomplete-meta">
                        <span class="autocomplete-meta-left">${escapeHtml(propText)}</span>
                        ${occText ? `<span class="autocomplete-meta-right">${escapeHtml(occText)}</span>` : ''}
                    </div>` : ''}
                `;

                const propIds = (match.props || []).map(p => p.id).filter(Boolean);
                const onSelect = () => {
                    searchInput.value = match.name;
                    updateSearchChrome();
                    closeAutocomplete();
                    if (primaryProp) {
                        let jumpYear = null;
                        if (primaryProp.minY !== null && primaryProp.minY !== undefined &&
                            primaryProp.maxY !== null && primaryProp.maxY !== undefined) {
                            jumpYear = Math.round((primaryProp.minY + primaryProp.maxY) / 2);
                        } else if (match.minY !== null && match.maxY !== null) {
                            jumpYear = Math.round((match.minY + match.maxY) / 2);
                        }
                        window.jumpToMatchedOwner(primaryProp.id, match.actorId, jumpYear);
                    }
                };

                item.addEventListener('click', onSelect);
                item.addEventListener('mouseenter', () => {
                    if (propIds.length > 0) {
                        highlightMatchProperties(propIds, 'hover', 2);
                    }
                });
                item.addEventListener('mouseleave', clearHoverHighlightSafe);

                currentAutocompleteActions.push({ onSelect, propIds });
                autocompleteList.appendChild(item);
            });
        }

        autocompleteList.classList.add('open');
    }

    modeButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const nextMode = btn.dataset.searchMode;
            if (!nextMode || state.searchMode === nextMode) return;
            state.searchMode = nextMode;
            modeButtons.forEach(b => {
                const isActive = b.dataset.searchMode === nextMode;
                b.classList.toggle('active', isActive);
                b.setAttribute('aria-pressed', String(isActive));
            });
            searchInput.placeholder = SEARCH_PLACEHOLDERS[nextMode] || SEARCH_PLACEHOLDERS.all;
            if (searchInput.value.trim()) {
                runSearch();
            } else {
                showRecommendedSearches();
            }
            searchInput.focus();
        });
    });

    searchInput.addEventListener('focus', () => {
        if (!searchInput.value.trim()) {
            showRecommendedSearches();
        }
    });

    searchInput.addEventListener('input', function () {
        updateSearchChrome();
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        if (!this.value.trim()) {
            if (document.activeElement === searchInput) {
                showRecommendedSearches();
            } else {
                closeAutocomplete();
            }
            return;
        }
        searchDebounceTimer = setTimeout(runSearch, 90);
    });

    searchInput.addEventListener('keydown', (e) => {
        if (!autocompleteList.classList.contains('open')) return;
        const count = currentAutocompleteActions.length;

        if (e.key === 'ArrowDown') {
            if (count === 0) return;
            e.preventDefault();
            setActiveAutocompleteItem(activeAutocompleteIdx + 1);
        } else if (e.key === 'ArrowUp') {
            if (count === 0) return;
            e.preventDefault();
            setActiveAutocompleteItem(activeAutocompleteIdx - 1);
        } else if (e.key === 'Enter') {
            if (count === 0) return;
            e.preventDefault();
            const targetIdx = activeAutocompleteIdx >= 0 ? activeAutocompleteIdx : 0;
            if (currentAutocompleteActions[targetIdx]) {
                currentAutocompleteActions[targetIdx].onSelect();
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeAutocomplete();
        }
    });

    refreshOpenSearch = () => {
        if (searchInput.value.trim() && document.activeElement === searchInput) {
            runSearch();
        }
    };

    if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            searchInput.value = '';
            updateSearchChrome();
            searchInput.focus();
            showRecommendedSearches();
        });
    }

    document.addEventListener('click', function (e) {
        if (!e.target.closest('#search-container')) {
            closeAutocomplete();
        }
    });

    // Keyboard shortcuts (/ to focus search, Escape to close modals)
    document.addEventListener('keydown', (e) => {
        if (e.key === '/' && document.activeElement !== searchInput && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
            e.preventDefault();
            searchInput.focus();
        } else if (e.key === 'Escape') {
            if (sharePopover && !sharePopover.hidden) {
                closeSharePopover();
                return;
            }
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
    fetch('datasets/occ_groups.json').then(res => res.json()),
    fetch('prepare_data/fname_manual.tsv').then(res => res.ok ? res.text() : '').catch(() => '')
]).then(([geoJsonData, fetchedPersons, fetchedDocs, tsvData, fetchedPrices, fetchedPriceScales, fetchedGroupings, fnameManualTsv]) => {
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

    state.fnameAnchorResolver = parseFnameManualTsv(fnameManualTsv);
    state.personSearchIndex = createPersonSearchIndex({
        personsData: state.personsData,
        actorProperties: state.actorProperties,
        anchorResolver: state.fnameAnchorResolver
    });

    const scheduleIdle = window.requestIdleCallback || (fn => setTimeout(() => fn({ timeRemaining: () => 25 }), 16));
    const buildIndexStep = () => {
        if (!state.personSearchIndex || state.personSearchIndex.isReady()) return;
        const done = state.personSearchIndex.buildNextChunk(4000);
        if (!done) {
            scheduleIdle(buildIndexStep);
        } else if (refreshOpenSearch) {
            refreshOpenSearch();
        }
    };
    scheduleIdle(buildIndexStep);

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
    buildPropertyIndices();
    syncTimeRangeUI();
    updateMap();
    updateLegend();

    isDataLoaded = true;
    if (refreshOpenSearch) {
        refreshOpenSearch();
    }
    const banner = document.getElementById('loading-banner');
    if (banner) banner.style.display = 'none';

    const hint = document.getElementById('map-empty-hint');
    if (hint && !state.currentProperty && !state.selectedInstitution) {
        hint.style.display = 'flex';
    }

    startPermalinks({
        applyView: applyPermalinkMapState,
        open: focusProperty,
        openCard: openModal,
        closeCard: closeModal,
        setCamera: ({ lat, lng, zoom }) => map.setView([lat, lng], zoom, { animate: false })
    });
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

        const introToc = document.getElementById('intro-toc');
        if (introToc) {
            introToc.addEventListener('click', (e) => {
                const link = e.target.closest('a[href^="#"]');
                if (!link) return;
                const target = document.getElementById(link.getAttribute('href').slice(1));
                if (target) {
                    e.preventDefault();
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            });
        }

        // A link to a dossier leads straight to it, without the welcome prompt in front
        if (SHOW_WELCOME_PROMPT && !localStorage.getItem('hasSeenIntroPrompt') && !readPermalink()) {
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
