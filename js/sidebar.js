// js/sidebar.js
import { state } from './state.js';
import { getMarkerColor, updateMap, clearMatchHighlights } from './map.js';
import { renderSourceFootnotes, buildDrilledProfileHtml, renderPotentialMatchesHtml } from './profile.js';
import { renderHlsFootnote } from './hlsLinks.js';
import { syncDossierHash } from './permalink.js';

let lastPropertyId = null;

function getPropertyTimeSpan(prop) {
    let minY = Infinity;
    let maxY = -Infinity;
    (prop?.dhs || []).forEach(d => {
        const s = parseInt(d.start || d.from, 10);
        const e = parseInt(d.end || d.to, 10);
        if (!Number.isNaN(s) && s < minY) minY = s;
        if (!Number.isNaN(e) && e > maxY) maxY = e;
    });
    if (minY === Infinity && prop?.h) {
        prop.h.forEach(r => {
            if (r.s < minY) minY = r.s;
            if (r.e > maxY) maxY = r.e;
        });
    }
    return minY !== Infinity ? `${minY}–${maxY}` : null;
}

function getContrastTextColor(colorStr) {
    if (!colorStr) return '#FDFBF7';
    if (colorStr.startsWith('#')) {
        const hex = colorStr.slice(1);
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return lum > 0.62 ? '#1F1D1A' : '#FDFBF7';
    }
    const hslMatch = colorStr.match(/hsl\([^,]+,\s*[^,]+,\s*(\d+)%\)/i);
    if (hslMatch) {
        return parseInt(hslMatch[1], 10) > 62 ? '#1F1D1A' : '#FDFBF7';
    }
    return '#FDFBF7';
}

export function openSidebar() {
    const sidebar = document.getElementById('sidebar');
    const reopenTab = document.getElementById('sidebar-reopen-tab');
    const hint = document.getElementById('map-empty-hint');
    if (sidebar) {
        sidebar.classList.remove('closed', 'collapsed');
    }
    if (reopenTab) reopenTab.style.display = 'none';
    if (hint) hint.style.display = 'none';
    state.sidebarCollapsed = false;
}

export function collapseSidebar() {
    const sidebar = document.getElementById('sidebar');
    const reopenTab = document.getElementById('sidebar-reopen-tab');
    if (sidebar && !sidebar.classList.contains('closed')) {
        sidebar.classList.add('collapsed');
        state.sidebarCollapsed = true;
        if (reopenTab && (state.currentProperty || state.selectedInstitution)) {
            reopenTab.style.display = 'flex';
        }
    }
}

export function expandSidebar() {
    openSidebar();
}

export function closeSidebar() {
    clearMatchHighlights();
    state.potentialMatchesExpanded = false;
    state.potentialMatchesHelpOpen = false;
    const sidebar = document.getElementById('sidebar');
    const reopenTab = document.getElementById('sidebar-reopen-tab');
    if (sidebar) {
        sidebar.classList.add('closed');
        sidebar.classList.remove('collapsed');
    }
    if (reopenTab) reopenTab.style.display = 'none';

    state.currentProperty = null;
    state.selectedPerson = null;
    state.selectedInstitution = null;
    state.profileStack = [];
    state.sidebarCollapsed = false;
    lastPropertyId = null;

    closeBottomPanel();
    updateMap(false);
    syncDossierHash();
}

export function renderInstitutionInSidebar(inst) {
    if (!inst) return;
    openSidebar();
    syncDossierHash();

    const eyebrow = document.querySelector('#sidebar-header .register-eyebrow');
    if (eyebrow) eyebrow.textContent = 'Institution';

    const copyBtn = document.getElementById('sidebar-copy-link-btn');
    if (copyBtn) copyBtn.style.display = 'none';

    document.getElementById('sidebar-title').innerHTML = `
        ${inst.name}
        <div class="sidebar-id-line"><span>${inst.type}</span></div>
    `;

    const crumb = document.getElementById('sidebar-breadcrumb');
    if (crumb) crumb.style.display = 'none';

    document.getElementById('sidebar-content').innerHTML = `
        <span class="inst-badge">${inst.type}</span>
        <div class="inst-stats-grid">
            <div class="inst-stat-box">
                <div class="inst-stat-value">${inst.houses}</div>
                <div class="inst-stat-label">Associated Houses</div>
            </div>
            <div class="inst-stat-box">
                <div class="inst-stat-value">${inst.cards}</div>
                <div class="inst-stat-label">Index Cards Count</div>
            </div>
        </div>
    `;
}

export function renderSidebar(forceOpen = true) {
    if (!state.currentProperty) return;

    if (lastPropertyId !== state.currentProperty.id) {
        clearMatchHighlights();
        state.potentialMatchesExpanded = false;
        state.potentialMatchesHelpOpen = false;
        state.selectedPerson = null;
        state.profileStack = [];
        lastPropertyId = state.currentProperty.id;
    }

    openSidebar();
    syncDossierHash();

    const eyebrow = document.querySelector('#sidebar-header .register-eyebrow');
    if (eyebrow) eyebrow.textContent = 'Registerkarte';

    const copyBtn = document.getElementById('sidebar-copy-link-btn');
    if (copyBtn) copyBtn.style.display = '';

    const titleStr = state.currentProperty.adrs ? state.currentProperty.adrs : 'Property';
    const span = getPropertyTimeSpan(state.currentProperty);
    document.getElementById('sidebar-title').innerHTML = `
        ${titleStr}
        <div class="sidebar-id-line">
            <span>ID: ${state.currentProperty.id}</span>
            ${span ? `<span class="sidebar-span-badge">${span}</span>` : ''}
        </div>
    `;

    renderSidebarContent();
    renderBottomTimeline();

    if (forceOpen) {
        document.getElementById('bottom-panel').classList.add('open');
    }
}

export function closeBottomPanel() {
    const panel = document.getElementById('bottom-panel');
    if (panel) {
        panel.classList.remove('open');
        panel.style.height = '';
        panel.style.maxHeight = '';
    }
}

export function syncTimelineSectionUI() {
    const ownContent = document.getElementById('ownership-content');
    const ecoContent = document.getElementById('economics-content');
    const ownPill = document.getElementById('toggle-own-pill');
    const ecoPill = document.getElementById('toggle-eco-pill');
    const ecoSection = document.getElementById('economics-section');

    const ownOpen = ownContent ? ownContent.style.display !== 'none' : false;
    const ecoOpen = ecoContent ? ecoContent.style.display !== 'none' : false;

    if (ownPill) {
        ownPill.classList.toggle('active', ownOpen);
        ownPill.setAttribute('aria-pressed', String(ownOpen));
    }
    if (ecoPill) {
        ecoPill.classList.toggle('active', ecoOpen);
        ecoPill.setAttribute('aria-pressed', String(ecoOpen));
    }
    if (ecoSection) {
        ecoSection.classList.toggle('is-collapsed', !ecoOpen);
    }
}

export function selectOwnerInSidebar(personId) {
    clearMatchHighlights();
    state.potentialMatchesExpanded = false;
    state.potentialMatchesHelpOpen = false;
    state.selectedPerson = personId;
    state.profileStack = [];
    openSidebar();
    renderSidebarContent();
    renderBottomTimeline(true);
}

function renderBreadcrumb() {
    const crumbEl = document.getElementById('sidebar-breadcrumb');
    if (!crumbEl) return;

    if (!state.currentProperty || (!state.selectedPerson && state.profileStack.length === 0)) {
        crumbEl.style.display = 'none';
        crumbEl.innerHTML = '';
        return;
    }

    const propLabel = state.currentProperty.adrs || state.currentProperty.id;
    const parts = [
        `<button type="button" class="crumb-btn" onclick="window.navigateBreadcrumb(-1)">&larr; ${propLabel}</button>`
    ];

    if (state.selectedPerson) {
        const ownerActor = state.personsData[state.selectedPerson];
        const ownerName = ownerActor ? ownerActor.n : state.selectedPerson;
        if (state.profileStack.length === 0) {
            parts.push(`<span class="crumb-sep">&rsaquo;</span><span class="crumb-current">${ownerName}</span>`);
        } else {
            parts.push(`<span class="crumb-sep">&rsaquo;</span><button type="button" class="crumb-btn" onclick="window.navigateBreadcrumb(0)">${ownerName}</button>`);
        }
    }

    state.profileStack.forEach((pId, idx) => {
        const pActor = state.personsData[pId];
        const pName = pActor ? pActor.n : pId;
        const isLast = idx === state.profileStack.length - 1;
        parts.push(`<span class="crumb-sep">&rsaquo;</span>`);
        if (isLast) {
            parts.push(`<span class="crumb-current">${pName}</span>`);
        } else {
            parts.push(`<button type="button" class="crumb-btn" onclick="window.navigateBreadcrumb(${idx + 1})">${pName}</button>`);
        }
    });

    crumbEl.innerHTML = parts.join('');
    crumbEl.style.display = 'flex';
}

function renderOverlapSwitcherHtml() {
    if (!state.currentProperty) return '';
    const group = state.activeConflictByPropertyId?.[state.currentProperty.id];
    if (!group || group.length <= 1) return '';

    const rangeLabel = state.startYear === state.endYear
        ? `${state.startYear}`
        : `${state.startYear}–${state.endYear}`;

    const chips = group.map(prop => {
        const isCurrent = prop.id === state.currentProperty.id;
        const label = prop.adrs || prop.id;
        const span = getPropertyTimeSpan(prop) || prop.id;
        return `<button type="button" class="overlap-chip${isCurrent ? ' active' : ''}" onclick="window.switchConflictDossier('${prop.id}')">
                    <span>${label}</span>
                    <span class="overlap-chip-span">${span}</span>
                </button>`;
    }).join('');

    return `<div class="sidebar-overlap-bar">
                <div class="overlap-bar-title">Split / Merged Dossiers in ${rangeLabel}</div>
                <div class="overlap-chips">${chips}</div>
            </div>`;
}

export function renderSidebarContent() {
    const contentDiv = document.getElementById('sidebar-content');
    renderBreadcrumb();

    const overlapBanner = renderOverlapSwitcherHtml();

    // If user drilled down into a related person via breadcrumb stack
    if (state.profileStack.length > 0) {
        const activeProfileId = state.profileStack[state.profileStack.length - 1];
        contentDiv.innerHTML = overlapBanner + buildDrilledProfileHtml(activeProfileId);
        return;
    }

    if (!state.selectedPerson) {
        let ecoHtml = `${overlapBanner}<div class="sidebar-hint-box">
            Select an owner on the timeline below to inspect their profile, kinship links, and source documents.
        </div>`;

        if (state.currentProperty.price_history && state.currentProperty.price_history.length > 0) {
            const prices = [...state.currentProperty.price_history].sort((a, b) => a.year - b.year);

            ecoHtml += `<h4 class="sidebar-section-heading">
                <span>Economic History</span>
                <span class="sidebar-count-pill">${prices.length}</span>
            </h4>`;
            ecoHtml += `<table class="eco-table">
                <thead>
                    <tr>
                        <th>Year</th>
                        <th>Price (Pfund)</th>
                        <th>Properties Traded</th>
                    </tr>
                </thead>
                <tbody>`;

            prices.forEach(p => {
                const price = p.price_including_dues !== null ? p.price_including_dues.toFixed(2) : 'Unknown';
                const traded = p.properties_traded ? p.properties_traded.replace(/\|/g, ', ') : '—';
                const docId = p.doc_id;

                ecoHtml += `
                    <tr class="eco-row" onclick="window.openModal('${docId}')" title="Click to open source document">
                        <td class="eco-year">${p.year}</td>
                        <td class="eco-price">${price}</td>
                        <td class="eco-traded">${traded}</td>
                    </tr>`;
            });
            ecoHtml += `</tbody></table>`;
        } else {
            ecoHtml += `<p style="color: var(--ink-muted); font-size: 13px; font-style: italic;">No recorded sale prices for this property.</p>`;
        }

        contentDiv.innerHTML = ecoHtml;
        return;
    }

    const actor = state.personsData[state.selectedPerson];
    const name = actor ? actor.n : `Unknown Actor (${state.selectedPerson})`;

    let html = `${overlapBanner}<div class="actor-card">
                    <h3 class="actor-card-name">${name}${renderHlsFootnote(state.selectedPerson)}</h3>`;

    if (actor) {
        if (actor.variants && actor.variants.length > 0) {
            html += `<details class="variants-details">
                        <summary>Name Variants (${actor.variants.length})</summary>
                        <ul>
                            ${actor.variants.map(v => `<li>${v}${renderSourceFootnotes(actor.src?.variants?.[v])}</li>`).join('')}
                        </ul>
                     </details>`;
        }

        if (actor.occ && actor.occ.length > 0) {
            html += `<div class="profile-section"><span class="profile-label">Occupation</span>${actor.occ.map(o => `${o}${renderSourceFootnotes(actor.src?.occ?.[o])}`).join(', ')}</div>`;
        }

        if (actor.rel && Object.keys(actor.rel).length > 0) {
            html += `<div class="profile-section"><span class="profile-label">Relationships</span>`;
            const relLinks = [];
            for (const [role, targetIds] of Object.entries(actor.rel)) {
                targetIds.forEach(tId => {
                    const targetActor = state.personsData[tId];
                    const tName = targetActor ? targetActor.n : tId;
                    const relFootnotes = renderSourceFootnotes(actor.src?.rel?.[`${role}|${tId}`]);
                    relLinks.push(`${role} to <a href="#" class="actor-link" onclick="window.showPersonProfile('${tId}'); return false;">${tName}</a>${relFootnotes}`);
                });
            }
            html += relLinks.join(', ') + `</div>`;
        }

        const ownedProps = state.actorProperties[state.selectedPerson] || [];
        if (ownedProps.length > 1) {
            const esc = str => String(str ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
            const escAttr = str => String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            html += `<div class="profile-section"><span class="profile-label">Properties Owned (${ownedProps.length})</span><ul class="profile-list">`;
            ownedProps.forEach(prop => {
                const isCurrent = state.currentProperty && prop.id === state.currentProperty.id;
                const span = (prop.minY !== null && prop.minY !== undefined && prop.maxY !== null && prop.maxY !== undefined)
                    ? ` <span style="color: var(--ink-muted); font-family: var(--font-mono); font-size: 11px;">(${prop.minY === prop.maxY ? prop.minY : `${prop.minY}–${prop.maxY}`})</span>`
                    : '';
                if (isCurrent) {
                    html += `<li><strong>${esc(prop.adrs)}</strong>${span} <span style="color: var(--ink-muted); font-size: 11px;">(current)</span></li>`;
                } else {
                    const midYr = (prop.minY !== null && prop.minY !== undefined && prop.maxY !== null && prop.maxY !== undefined)
                        ? Math.round((prop.minY + prop.maxY) / 2)
                        : 'null';
                    html += `<li><a href="#" class="actor-link" onclick="window.jumpToMatchedOwner('${escAttr(prop.id)}', '${escAttr(state.selectedPerson)}', ${midYr}); return false;">${esc(prop.adrs)}</a>${span}</li>`;
                }
            });
            html += `</ul></div>`;
        }
    }

    html += `<div class="marginalia-note">
                Confirmed links are identified on property and neighbor level. Potential city-wide matches are algorithmic suggestions based on name, active years, and occupation.
             </div>`;
    html += `</div>`;
    html += renderPotentialMatchesHtml(state.selectedPerson);

    // Extract & Filter Documents
    const uniqueDocIds = new Set();
    const actorOwnerDocs = (actor && actor.doc && actor.doc.owner) ? actor.doc.owner : [];

    (state.currentProperty.h || []).forEach(record => {
        const owners = Array.isArray(record.p) ? record.p : [record.p];
        if (owners.includes(state.selectedPerson) && record.doc) {
            const docs = Array.isArray(record.doc) ? record.doc : [record.doc];
            docs.forEach(d => {
                if (actorOwnerDocs.includes(d)) {
                    uniqueDocIds.add(d);
                }
            });
        }
    });

    const ownerDocs = [];
    const neighborDocs = [];

    Array.from(uniqueDocIds).forEach(id => {
        const doc = state.documentsData[id];
        if (doc && doc.y !== undefined) {
            if (doc.dossier === state.currentProperty.id) {
                ownerDocs.push({ id, ...doc });
            } else {
                neighborDocs.push({ id, ...doc });
            }
        }
    });

    ownerDocs.sort((a, b) => a.y - b.y);
    neighborDocs.sort((a, b) => a.y - b.y);

    function buildTimelineHtml(docsList) {
        let tlHtml = `<div class="timeline">`;
        docsList.forEach(doc => {
            const previewText = doc.txt ? doc.txt : 'No summary available.';
            tlHtml += `
                <div class="timeline-node" onclick="window.openModal('${doc.id}')">
                    <div class="node-header">
                        <span class="node-year">${doc.y}</span>
                        <span class="node-action-hint">View scan &rsaquo;</span>
                    </div>
                    <div class="node-text">${previewText}</div>
                </div>
            `;
        });
        tlHtml += `</div>`;
        return tlHtml;
    }

    if (ownerDocs.length === 0 && neighborDocs.length === 0) {
        html += `<h4 class="sidebar-section-heading">Documents</h4>`;
        html += `<p style="color: var(--ink-muted); font-size: 13px; font-style: italic;">No specific documents found linking this person to this property.</p>`;
    } else {
        if (ownerDocs.length > 0) {
            html += `<h4 class="sidebar-section-heading"><span>Documents as Owner</span><span class="sidebar-count-pill">${ownerDocs.length}</span></h4>`;
            html += buildTimelineHtml(ownerDocs);
        }
        if (neighborDocs.length > 0) {
            html += `<h4 class="sidebar-section-heading" style="margin-top: 22px;"><span>Documents as Neighbor</span><span class="sidebar-count-pill">${neighborDocs.length}</span></h4>`;
            html += buildTimelineHtml(neighborDocs);
        }
    }

    contentDiv.innerHTML = html;
}

let timelineBounds = { startYear: 1400, endYear: 1700, pixelsPerYear: 8 };

export function updateTimelineActiveYearCursor() {
    const cursor = document.getElementById('active-year-cursor');
    if (!cursor) return;
    const { startYear, endYear, pixelsPerYear } = timelineBounds;
    const clampedStart = Math.max(startYear, Math.min(endYear, state.startYear));
    const clampedEnd = Math.max(clampedStart, Math.min(endYear, state.endYear));
    const x = (clampedStart - startYear) * pixelsPerYear;
    const isRange = state.endYear > state.startYear;

    cursor.style.left = `${x}px`;
    if (isRange) {
        cursor.classList.add('is-range');
        cursor.style.width = `${Math.max(4, (clampedEnd - clampedStart) * pixelsPerYear)}px`;
    } else {
        cursor.classList.remove('is-range');
        cursor.style.width = '';
    }

    const flag = cursor.querySelector('.active-year-flag');
    if (flag) {
        flag.textContent = isRange ? `${state.startYear}–${state.endYear}` : `${state.startYear}`;
    }
}

export function renderBottomTimeline(keepScroll = false) {
    const container = document.getElementById('timeline-container');
    const property = state.currentProperty;
    if (!container || !property) return;

    const panelTitle = document.getElementById('panel-title');
    if (panelTitle) {
        panelTitle.textContent = property.adrs ? `Timeline · ${property.adrs}` : `Timeline · ${property.id}`;
    }

    const previousScroll = keepScroll ? container.scrollLeft : 0;

    const existingOwn = document.getElementById('ownership-content');
    const existingEco = document.getElementById('economics-content');
    const ownDisplay = existingOwn ? existingOwn.style.display : (state.colorMode === 'price' ? 'none' : 'block');
    const ecoDisplay = existingEco ? existingEco.style.display : (state.colorMode === 'price' ? 'block' : 'none');
    const ownIcon = ownDisplay === 'none' ? '&#9654;' : '&#9660;';
    const ecoIcon = ecoDisplay === 'none' ? '&#9654;' : '&#9660;';

    if (!property.owners) {
        container.innerHTML = `<p style="padding:20px; color: var(--ink-muted); font-style: italic;">No ownership timeline data available.</p>`;
        const ownCountEl = document.getElementById('pill-own-count');
        const ecoCountEl = document.getElementById('pill-eco-count');
        const ecoPillEl = document.getElementById('toggle-eco-pill');
        if (ownCountEl) ownCountEl.textContent = '0';
        if (ecoCountEl) ecoCountEl.textContent = '0';
        if (ecoPillEl) ecoPillEl.classList.add('empty');
        syncTimelineSectionUI();
        return;
    }

    // 1. Dynamic time boundaries
    let minYear = 1700;
    let maxYear = 1400;

    if (property.dhs && property.dhs.length > 0) {
        property.dhs.forEach(phase => {
            const s = parseInt(phase.start || phase.from || 1400, 10);
            const e = parseInt(phase.end || phase.to || 1700, 10);
            if (s < minYear) minYear = s;
            if (e > maxYear) maxYear = e;
        });
    } else if (property.h && property.h.length > 0) {
        property.h.forEach(r => {
            if (r.s < minYear) minYear = r.s;
            if (r.e > maxYear) maxYear = r.e;
        });
    }

    const START_YEAR = Math.max(1300, Math.floor(minYear / 10) * 10 - 10);
    const END_YEAR = Math.min(1800, Math.ceil(maxYear / 10) * 10 + 10);
    const PIXELS_PER_YEAR = 8;
    const TOTAL_WIDTH = (END_YEAR - START_YEAR) * PIXELS_PER_YEAR;
    timelineBounds = { startYear: START_YEAR, endYear: END_YEAR, pixelsPerYear: PIXELS_PER_YEAR };

    // 2. Dynamic heights
    const LANE_HEIGHT = 44;
    const BAR_HEIGHT = 34;

    const owners = typeof property.owners === 'string' ? JSON.parse(property.owners) : property.owners;
    let maxLane = -1;
    owners.forEach(o => { if (o.lane > maxLane) maxLane = o.lane; });
    const numLanes = maxLane + 1;

    const relGroups = {};
    (property.dhs || []).forEach(phase => {
        if (phase.relationships) {
            const startYr = parseInt(phase.start || phase.from || 1400, 10);
            const endYr = parseInt(phase.end || phase.to || 1700, 10);

            phase.relationships.forEach(rel => {
                const type = rel[0];
                const targetId = rel[1];
                if (type === 'predecessor') {
                    if (!relGroups[startYr]) relGroups[startYr] = { preds: [], succs: [] };
                    relGroups[startYr].preds.push(targetId);
                } else if (type === 'successor') {
                    if (!relGroups[endYr]) relGroups[endYr] = { preds: [], succs: [] };
                    relGroups[endYr].succs.push(targetId);
                }
            });
        }
    });

    let maxRelStack = 0;
    const isPartOf = property['is-part-of'] || [];
    const contains = property.contains || [];
    const spatialStack = isPartOf.length + contains.length;
    maxRelStack = Math.max(maxRelStack, spatialStack);

    for (const data of Object.values(relGroups)) {
        maxRelStack = Math.max(maxRelStack, data.preds.length, data.succs.length);
    }

    const hasRelations = (spatialStack > 0 || Object.keys(relGroups).length > 0);
    const RELATIONS_TRACK_HEIGHT = hasRelations ? Math.max(44, (maxRelStack * 28) + 16) : 0;

    // Collect documents by year
    const docsByYear = {};
    const ownershipDocIds = new Set();

    (property.h || []).forEach(record => {
        if (record.doc) {
            const docs = Array.isArray(record.doc) ? record.doc : [record.doc];
            docs.forEach(d => {
                ownershipDocIds.add(d);
                const actualDoc = state.documentsData[d];
                const docYear = (actualDoc && actualDoc.y) ? actualDoc.y : record.s;
                if (docYear) {
                    if (!docsByYear[docYear]) docsByYear[docYear] = new Set();
                    docsByYear[docYear].add(d);
                }
            });
        }
    });

    (property.d || []).forEach(d => {
        if (!ownershipDocIds.has(d)) {
            const actualDoc = state.documentsData[d];
            if (actualDoc && actualDoc.y) {
                if (!docsByYear[actualDoc.y]) docsByYear[actualDoc.y] = new Set();
                docsByYear[actualDoc.y].add(d);
            }
        }
    });

    let maxDocStack = 0;
    for (const docSet of Object.values(docsByYear)) {
        maxDocStack = Math.max(maxDocStack, docSet.size);
    }
    const DOC_STRIP_HEIGHT = Math.max(26, (maxDocStack * 8) + 14);
    const OWNERS_TRACK_HEIGHT = (Math.max(1, numLanes) * LANE_HEIGHT) + DOC_STRIP_HEIGHT;

    const clampedStart = Math.max(START_YEAR, Math.min(END_YEAR, state.startYear));
    const clampedEnd = Math.max(clampedStart, Math.min(END_YEAR, state.endYear));
    const cursorX = (clampedStart - START_YEAR) * PIXELS_PER_YEAR;
    const isRange = state.endYear > state.startYear;
    const cursorWidthStyle = isRange ? ` width: ${Math.max(4, (clampedEnd - clampedStart) * PIXELS_PER_YEAR)}px;` : '';
    const cursorLabel = isRange ? `${state.startYear}–${state.endYear}` : `${state.startYear}`;

    let html = `<div class="timeline-wrapper" style="width: ${TOTAL_WIDTH}px; display: flex; flex-direction: column;">`;

    // Vertical active-year hairline or range band
    html += `<div id="active-year-cursor" class="${isRange ? 'is-range' : ''}" style="left: ${cursorX}px;${cursorWidthStyle}"><span class="active-year-flag">${cursorLabel}</span></div>`;

    // Background grid ticks
    for (let y = START_YEAR; y <= END_YEAR; y += 10) {
        const leftPos = (y - START_YEAR) * PIXELS_PER_YEAR;
        html += `<div class="year-tick" style="left: ${leftPos}px; z-index: 1;"></div>`;
    }

    // 1. Shared Clickable X-Axis
    html += `<div class="shared-year-axis" onclick="window.handleAxisYearClick(event, ${START_YEAR}, ${END_YEAR}, ${PIXELS_PER_YEAR})" title="Click anywhere on the axis to jump to that year">`;
    for (let y = START_YEAR; y <= END_YEAR; y += 10) {
        const leftPos = (y - START_YEAR) * PIXELS_PER_YEAR;
        html += `<span class="axis-year-label" style="left: ${leftPos}px;">${y}</span>`;
    }
    html += `</div>`;

    // Inline crisp SVG arrows for relation badges
    const arrowUp = `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M6 10V2M2.5 5.5L6 2l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const arrowDown = `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M6 2v8M2.5 6.5L6 10l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const arrowLeft = `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M10 6H2M5.5 2.5L2 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const arrowRight = `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 6h8M6.5 2.5L10 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    // 2. Shared Relations Track
    if (hasRelations) {
        html += `<div class="relations-track" style="height: ${RELATIONS_TRACK_HEIGHT}px;">`;

        if (spatialStack > 0) {
            html += `<div style="position: sticky; left: 10px; top: 8px; display: inline-flex; flex-direction: column; gap: 4px; z-index: 50; width: max-content;">`;
            isPartOf.forEach(targetId => {
                const targetProp = state.propertyData.find(p => p.id === targetId);
                const targetName = targetProp && targetProp.adrs ? targetProp.adrs : targetId;
                html += `<div onclick="window.focusProperty('${targetId}')" class="related-tag part-of-tag timeline-rel-tag">${arrowUp} Part of: ${targetName}</div>`;
            });
            contains.forEach(targetId => {
                const targetProp = state.propertyData.find(p => p.id === targetId);
                const targetName = targetProp && targetProp.adrs ? targetProp.adrs : targetId;
                html += `<div onclick="window.focusProperty('${targetId}')" class="related-tag contains-tag timeline-rel-tag">${arrowDown} Contains: ${targetName}</div>`;
            });
            html += `</div>`;
        }

        (property.dhs || []).forEach(phase => {
            if (phase.relationships && phase.relationships.length > 0) {
                const startYr = parseInt(phase.start || phase.from || 1400, 10);
                const endYr = parseInt(phase.end || phase.to || 1700, 10);
                const startX = Math.max(0, (startYr - START_YEAR) * PIXELS_PER_YEAR);
                const endX = Math.max(0, (endYr - START_YEAR) * PIXELS_PER_YEAR);
                const lineTop = RELATIONS_TRACK_HEIGHT / 2;
                html += `<div style="position: absolute; left: ${startX}px; width: ${endX - startX}px; top: ${lineTop}px; height: 2px; background: rgba(45, 90, 107, 0.24);"></div>`;
            }
        });

        for (const [year, data] of Object.entries(relGroups)) {
            const x = (year - START_YEAR) * PIXELS_PER_YEAR;

            if (data.preds.length > 0) {
                html += `<div style="position: absolute; left: ${x}px; top: 8px; transform: translateX(-100%); margin-left: -5px; display: flex; flex-direction: column; gap: 4px; align-items: flex-end; z-index: 60;">`;
                data.preds.forEach(targetId => {
                    const targetProp = state.propertyData.find(p => p.id === targetId);
                    const targetName = targetProp && targetProp.adrs ? targetProp.adrs : targetId;
                    const jumpYr = Math.max(1400, parseInt(year, 10) - 1);
                    html += `<div onclick="window.focusProperty('${targetId}', ${jumpYr}, 'end')" class="related-tag pred-tag timeline-rel-tag" title="Predecessor: ${targetId}">${arrowLeft} ${targetName}</div>`;
                });
                html += `</div>`;
            }

            if (data.succs.length > 0) {
                html += `<div style="position: absolute; left: ${x}px; top: 8px; margin-left: 5px; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; z-index: 60;">`;
                data.succs.forEach(targetId => {
                    const targetProp = state.propertyData.find(p => p.id === targetId);
                    const targetName = targetProp && targetProp.adrs ? targetProp.adrs : targetId;
                    const jumpYr = Math.min(1700, parseInt(year, 10) + 1);
                    html += `<div onclick="window.focusProperty('${targetId}', ${jumpYr}, 'start')" class="related-tag succ-tag timeline-rel-tag" title="Successor: ${targetId}">${targetName} ${arrowRight}</div>`;
                });
                html += `</div>`;
            }
        }
        html += `</div>`;
    }

    // 3. Ownership Accordion
    html += `
        <div class="timeline-section" style="position: relative; z-index: 10;">
            <div class="timeline-section-header" style="width: ${TOTAL_WIDTH}px;" onclick="window.toggleTimelineSection('ownership-content', 'ownership-icon')">
                <div style="position: sticky; left: 15px; display: flex; align-items: center; gap: 8px;">
                    <span id="ownership-icon" class="accordion-icon">${ownIcon}</span>
                    <span>Ownership History</span>
                </div>
            </div>
            <div id="ownership-content" style="display: ${ownDisplay}; position: relative;">
                <div class="owners-track" style="position: relative; height: ${OWNERS_TRACK_HEIGHT}px;">
    `;

    for (let i = 0; i < numLanes; i++) {
        html += `<div class="gantt-lane" style="height: ${LANE_HEIGHT}px;">`;

        const laneOwners = owners.filter(o => o.lane === i);
        laneOwners.forEach(ownerBlock => {
            const start = Math.max(START_YEAR, ownerBlock.start);
            const end = Math.min(END_YEAR, ownerBlock.end);

            const left = (start - START_YEAR) * PIXELS_PER_YEAR;
            const width = Math.max((end - start) * PIXELS_PER_YEAR, 4);

            const sc = ownerBlock.sc !== undefined && ownerBlock.sc !== null ? Math.max(START_YEAR, ownerBlock.sc) : start;
            const ec = ownerBlock.ec !== undefined && ownerBlock.ec !== null ? Math.min(END_YEAR, ownerBlock.ec) : end;

            const span = Math.max(end - start, 0.001);
            const fadeStartPct = Math.max(0, ((sc - start) / span) * 100);
            const fadeEndPct = Math.min(100, ((ec - start) / span) * 100);

            let maskStyle = '';
            if (fadeStartPct > 0 || fadeEndPct < 100) {
                maskStyle = `-webkit-mask-image: linear-gradient(to right, rgba(0,0,0,0.25) 0%, rgba(0,0,0,1) ${fadeStartPct}%, rgba(0,0,0,1) ${fadeEndPct}%, rgba(0,0,0,0.25) 100%);
                             mask-image: linear-gradient(to right, rgba(0,0,0,0.25) 0%, rgba(0,0,0,1) ${fadeStartPct}%, rgba(0,0,0,1) ${fadeEndPct}%, rgba(0,0,0,0.25) 100%);`;
            }

            const actor = state.personsData[ownerBlock.id];
            const name = actor ? actor.n : `Unknown (${ownerBlock.id})`;
            let occStr = '';
            let relStr = '';
            let color = state.COLOR_OTHER;

            if (actor) {
                if (actor.occ && actor.occ.length > 0) {
                    occStr = actor.occ.join(', ');
                    color = getMarkerColor(ownerBlock.id);
                }

                if (actor.rel) {
                    const relParts = [];
                    for (const [role, targetIds] of Object.entries(actor.rel)) {
                        targetIds.forEach(tId => {
                            const targetActor = state.personsData[tId];
                            const tName = targetActor ? targetActor.n : tId;
                            relParts.push(`${role} of ${tName}`);
                        });
                    }
                    if (relParts.length > 0) {
                        relStr = relParts.join(', ');
                    }
                }
            }

            const textColor = getContrastTextColor(color);
            const isSelected = state.selectedPerson === ownerBlock.id;
            const borderStyle = isSelected
                ? 'border: 2px solid #1F1D1A; box-shadow: 0 0 0 2px #C6922B; z-index: 50;'
                : 'border: 1px solid rgba(31,29,26,0.18);';

            html += `<div class="gantt-bar"
                          style="left: ${left}px; width: ${width}px; height: ${BAR_HEIGHT}px; background-color: ${color}; color: ${textColor}; ${maskStyle} ${borderStyle}"
                          title="${name} (Inferred: ${Math.floor(ownerBlock.start)}–${Math.floor(ownerBlock.end)} | Confirmed: ${sc}–${ec})"
                          onclick="window.selectOwnerInSidebar('${ownerBlock.id}')"
                          onmouseenter="if(!${isSelected}) { this.style.zIndex=100; this.style.width='max-content'; this.style.minWidth='${width}px'; this.style.boxShadow='2px 4px 10px rgba(31,29,26,0.35)'; }"
                          onmouseleave="if(!${isSelected}) { this.style.zIndex=10; this.style.width='${width}px'; this.style.boxShadow=''; }">
                        <div style="font-weight: 600; overflow: hidden; text-overflow: ellipsis;">${name}</div>
                        ${occStr ? `<div style="font-size: 10px; opacity: 0.9; margin-top: 1px; overflow: hidden; text-overflow: ellipsis;">${occStr}</div>` : ''}
                        ${relStr ? `<div style="font-size: 10px; opacity: 0.82; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; font-style: italic;">${relStr}</div>` : ''}
                     </div>`;
        });
        html += `</div>`;
    }

    // Stacked document markers inside the dedicated bottom strip of .owners-track
    for (const [year, docSet] of Object.entries(docsByYear)) {
        const left = (year - START_YEAR) * PIXELS_PER_YEAR;
        let stackIndex = 0;
        docSet.forEach(docId => {
            const doc = state.documentsData[docId];
            const isNeighbor = doc && doc.dossier !== property.id;
            const isOwnership = ownershipDocIds.has(docId);
            const bottomOffset = 4 + (stackIndex * 8);

            if (isNeighbor) {
                html += `<div class="doc-diamond" style="left: ${left}px; bottom: ${bottomOffset}px;" title="Neighbor Doc (${year})" onclick="window.openModal('${docId}')"></div>`;
            } else if (!isOwnership) {
                html += `<div class="doc-grey-dot" style="left: ${left}px; bottom: ${bottomOffset}px;" title="General Doc (${year})" onclick="window.openModal('${docId}')"></div>`;
            } else {
                html += `<div class="doc-dot" style="left: ${left}px; bottom: ${bottomOffset}px;" title="Ownership Doc (${year})" onclick="window.openModal('${docId}')"></div>`;
            }
            stackIndex++;
        });
    }

    html += `</div></div></div>`;

    // 4. Economics Accordion
    const prices = property.price_history || [];
    let ecoHtml = '';
    const isRelative = state.priceGraphMode === 'relative';

    if (prices.length === 0) {
        ecoHtml = `<div style="position: sticky; left: 15px; top: 18px; color: var(--ink-muted); font-style: italic; font-size: 12.5px;">No price history available for this property.</div>`;
    } else {
        prices.sort((a, b) => a.year - b.year);

        const GRAPH_HEIGHT = 100;
        const GRAPH_TOP_MARGIN = 10;

        let verticalGridSvg = '';
        for (let y = START_YEAR; y <= END_YEAR; y += 10) {
            const lineX = (y - START_YEAR) * PIXELS_PER_YEAR;
            verticalGridSvg += `<line x1="${lineX}" y1="${GRAPH_TOP_MARGIN}" x2="${lineX}" y2="${GRAPH_TOP_MARGIN + GRAPH_HEIGHT}" stroke="#EAE3D5" stroke-width="1" />`;
        }

        let yAxisHtml = '';
        const gridLinesSvg = `
            ${verticalGridSvg}
            <line x1="0" y1="${GRAPH_TOP_MARGIN}" x2="${TOTAL_WIDTH}" y2="${GRAPH_TOP_MARGIN}" stroke="#D6CCB9" stroke-width="1" stroke-dasharray="4" />
            <line x1="0" y1="${GRAPH_TOP_MARGIN + GRAPH_HEIGHT / 2}" x2="${TOTAL_WIDTH}" y2="${GRAPH_TOP_MARGIN + GRAPH_HEIGHT / 2}" stroke="#D6CCB9" stroke-width="1" stroke-dasharray="4" />
            <line x1="0" y1="${GRAPH_TOP_MARGIN + GRAPH_HEIGHT}" x2="${TOTAL_WIDTH}" y2="${GRAPH_TOP_MARGIN + GRAPH_HEIGHT}" stroke="#C4B8A2" stroke-width="1" />
        `;
        const svgPolylinePoints = [];
        const medianSvgPoints = [];
        let dataPointsHtml = '';

        if (isRelative) {
            const maxPrice = 100;

            prices.forEach(record => {
                if (record.relative_percentile === null || record.relative_percentile === undefined) return;
                const x = (record.year - START_YEAR) * PIXELS_PER_YEAR;
                const y = GRAPH_TOP_MARGIN + GRAPH_HEIGHT - ((record.relative_percentile / maxPrice) * GRAPH_HEIGHT);

                svgPolylinePoints.push(`${x},${y}`);

                const tradedClean = record.properties_traded ? record.properties_traded.replace(/\|/g, ', ') : 'Unknown';
                const docId = record.doc_id;

                dataPointsHtml += `
                    <div class="price-node"
                         style="left: ${x}px; top: ${y}px;"
                         title="Year: ${record.year}&#10;More expensive than ${record.relative_percentile}% of properties sold between ${record.window_start} and ${record.window_end}.&#10;Included: ${tradedClean}&#10;(Click to open document)"
                         onclick="window.openModal('${docId}')">
                    </div>
                `;
            });

            const y50 = GRAPH_TOP_MARGIN + (GRAPH_HEIGHT / 2);
            medianSvgPoints.push(`0,${y50} ${TOTAL_WIDTH},${y50}`);

            yAxisHtml = `
                <div style="position: sticky; left: 0; width: 46px; height: 100%; z-index: 50; background: rgba(253,251,247,0.82); backdrop-filter: blur(2px); border-right: 1px solid #D6CCB9; pointer-events: none; font-family: var(--font-mono);">
                    <div style="position: absolute; top: ${GRAPH_TOP_MARGIN - 6}px; right: 6px; font-size: 10px; color: #5C5549;">100%</div>
                    <div style="position: absolute; top: ${GRAPH_TOP_MARGIN + GRAPH_HEIGHT / 2 - 6}px; right: 6px; font-size: 10px; color: #5C5549;">50%</div>
                    <div style="position: absolute; top: ${GRAPH_TOP_MARGIN + GRAPH_HEIGHT - 6}px; right: 6px; font-size: 10px; color: #5C5549;">0%</div>
                </div>
            `;
        } else {
            function getSafeMedian(targetYear) {
                if (state.priceScales[targetYear] && state.priceScales[targetYear].mid !== null) return state.priceScales[targetYear].mid;
                let radius = 1;
                while (radius <= 50) {
                    if (state.priceScales[targetYear - radius] && state.priceScales[targetYear - radius].mid !== null) return state.priceScales[targetYear - radius].mid;
                    if (state.priceScales[targetYear + radius] && state.priceScales[targetYear + radius].mid !== null) return state.priceScales[targetYear + radius].mid;
                    radius++;
                }
                return 0;
            }

            const medianPointsData = [];
            let rawMedianMax = 0;
            for (let y = START_YEAR; y <= END_YEAR; y += 5) {
                const midVal = getSafeMedian(y);
                if (midVal > 0) {
                    medianPointsData.push({ year: y, val: midVal });
                    if (midVal > rawMedianMax) rawMedianMax = midVal;
                }
            }

            const rawPropMax = Math.max(...prices.map(p => p.price_including_dues || 0));
            const rawMax = Math.max(rawPropMax, rawMedianMax);
            const maxPrice = rawMax > 0 ? rawMax * 1.05 : 100;

            prices.forEach(record => {
                if (record.price_including_dues === null) return;
                const x = (record.year - START_YEAR) * PIXELS_PER_YEAR;
                const y = GRAPH_TOP_MARGIN + GRAPH_HEIGHT - ((record.price_including_dues / maxPrice) * GRAPH_HEIGHT);

                svgPolylinePoints.push(`${x},${y}`);

                const tradedClean = record.properties_traded ? record.properties_traded.replace(/\|/g, ', ') : 'Unknown';
                const docId = record.doc_id;

                dataPointsHtml += `
                    <div class="price-node"
                         style="left: ${x}px; top: ${y}px;"
                         title="Year: ${record.year}&#10;Price: ${record.price_including_dues.toFixed(2)} Pfund&#10;Included: ${tradedClean}&#10;(Click to open document)"
                         onclick="window.openModal('${docId}')">
                    </div>
                `;
            });

            medianPointsData.forEach(m => {
                const x = (m.year - START_YEAR) * PIXELS_PER_YEAR;
                const y = GRAPH_TOP_MARGIN + GRAPH_HEIGHT - ((m.val / maxPrice) * GRAPH_HEIGHT);
                medianSvgPoints.push(`${x},${y}`);
            });

            yAxisHtml = `
                <div style="position: sticky; left: 0; width: 46px; height: 100%; z-index: 50; background: rgba(253,251,247,0.82); backdrop-filter: blur(2px); border-right: 1px solid #D6CCB9; pointer-events: none; font-family: var(--font-mono);">
                    <div style="position: absolute; top: ${GRAPH_TOP_MARGIN - 6}px; right: 6px; font-size: 10px; color: #5C5549;">${Math.round(maxPrice)}</div>
                    <div style="position: absolute; top: ${GRAPH_TOP_MARGIN + GRAPH_HEIGHT / 2 - 6}px; right: 6px; font-size: 10px; color: #5C5549;">${Math.round(maxPrice / 2)}</div>
                    <div style="position: absolute; top: ${GRAPH_TOP_MARGIN + GRAPH_HEIGHT - 6}px; right: 6px; font-size: 10px; color: #5C5549;">0</div>
                </div>
            `;
        }

        ecoHtml = `
            ${yAxisHtml}
            <svg style="position: absolute; left: 0; top: 0; width: ${TOTAL_WIDTH}px; height: 100%; pointer-events: none;">
                ${gridLinesSvg}
                <polyline points="${medianSvgPoints.join(' ')}" fill="none" stroke="#8C8375" stroke-width="2" stroke-dasharray="6,4" opacity="0.8" />
                <polyline points="${svgPolylinePoints.join(' ')}" fill="none" stroke="#3B6E5C" stroke-width="2" opacity="0.75" />
            </svg>
            ${dataPointsHtml}
        `;
    }

    const legendText = isRelative
        ? `<span style="display: flex; align-items: center; gap: 5px;"><span style="width: 12px; border-top: 2px dashed #8C8375; display: inline-block;"></span> 50% Benchmark</span>`
        : `<span style="display: flex; align-items: center; gap: 5px;"><span style="width: 12px; border-top: 2px dashed #8C8375; display: inline-block;"></span> City Median</span>`;

    html += `
        <div id="economics-section" class="timeline-section${ecoDisplay === 'none' ? ' is-collapsed' : ''}" style="position: relative; z-index: 10;">
            <div class="timeline-section-header" style="width: ${TOTAL_WIDTH}px;" onclick="window.toggleTimelineSection('economics-content', 'economics-icon')">
                <div style="position: sticky; left: 15px; display: flex; align-items: center; gap: 8px; width: max-content;">
                    <span id="economics-icon" class="accordion-icon">${ecoIcon}</span>
                    <span>Price History</span>

                    <div class="price-mode-seg" onclick="event.stopPropagation();">
                        <button type="button" class="price-mode-btn${!isRelative ? ' active' : ''}" onclick="window.setPriceGraphMode('absolute')">Absolute (lb.)</button>
                        <button type="button" class="price-mode-btn${isRelative ? ' active' : ''}" onclick="window.setPriceGraphMode('relative')">Relative (%)</button>
                    </div>

                    ${prices.length > 0 ? `<div style="margin-left: 10px; font-weight: normal; font-size: 11px; color: var(--ink-secondary); display: flex; gap: 14px;">
                        <span style="display: flex; align-items: center; gap: 5px;"><span style="width: 12px; height: 2px; background: #3B6E5C; display: inline-block;"></span> Property</span>
                        ${legendText}
                    </div>` : ''}
                </div>
            </div>
            <div id="economics-content" style="display: ${ecoDisplay}; position: relative; height: 122px; background: var(--bg-card); border-bottom: 1px solid var(--border-hairline);">
                ${ecoHtml}
            </div>
        </div>
    `;

    html += `</div>`;
    container.innerHTML = html;

    const ownCountEl = document.getElementById('pill-own-count');
    const ecoCountEl = document.getElementById('pill-eco-count');
    const ecoPillEl = document.getElementById('toggle-eco-pill');
    if (ownCountEl) ownCountEl.textContent = String(new Set(owners.map(o => o.id)).size);
    if (ecoCountEl) ecoCountEl.textContent = String(prices.length);
    if (ecoPillEl) ecoPillEl.classList.toggle('empty', prices.length === 0);

    syncTimelineSectionUI();

    if (keepScroll) {
        container.scrollLeft = previousScroll;
    } else {
        const midYear = (state.startYear + state.endYear) / 2;
        const targetScroll = (midYear - START_YEAR) * PIXELS_PER_YEAR;
        container.scrollLeft = targetScroll - (container.clientWidth / 2);
    }
}
