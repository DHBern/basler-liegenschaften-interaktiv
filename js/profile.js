// js/profile.js
import { state } from './state.js';
import { renderSidebarContent } from './sidebar.js';
import { clearMatchHighlights } from './map.js';
import { renderHlsFootnote } from './hlsLinks.js';

const REASON_LABELS = {
    yr_overlap: { label: 'Overlapping years', warn: false },
    yr_close: { label: 'Close years', warn: false },
    occ: { label: 'Same occupation', warn: false },
    guild: { label: 'Same guild', warn: false },
    occ_diff: { label: 'Different occupation', warn: true },
    rare: { label: 'Rare name', warn: false },
    nearby: { label: 'Nearby', warn: false },
    ocr_var: { label: 'Spelling variant', warn: false }
};

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(str) {
    return String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function renderSourceFootnotes(docIds) {
    if (!docIds) return '';
    const list = Array.isArray(docIds) ? docIds : [docIds];
    const seen = new Set();
    const resolved = [];
    list.forEach(id => {
        if (!id || seen.has(id)) return;
        seen.add(id);
        const doc = state.documentsData[id];
        if (doc) {
            resolved.push({ id, year: doc.y });
        }
    });
    if (resolved.length === 0) return '';
    resolved.sort((a, b) => (a.year || 0) - (b.year || 0));
    const links = resolved.map(({ id, year }) => {
        const label = year || '?';
        return `<a href="#" class="doc-footnote" onclick="window.openModal('${id}'); event.stopPropagation(); return false;" title="Open source document (${label})">${label}</a>`;
    });
    return `<sup class="doc-footnotes">[${links.join(', ')}]</sup>`;
}

export function showPersonProfile(personId) {
    if (!state.personsData[personId]) return;
    clearMatchHighlights();
    state.potentialMatchesExpanded = false;
    state.potentialMatchesHelpOpen = false;
    const top = state.profileStack[state.profileStack.length - 1];
    if (top !== personId) {
        state.profileStack.push(personId);
    }
    renderSidebarContent();
}

export function closeProfile() {
    if (state.profileStack.length > 0) {
        clearMatchHighlights();
        state.potentialMatchesExpanded = false;
        state.potentialMatchesHelpOpen = false;
        state.profileStack.pop();
        renderSidebarContent();
    }
}

export function navigateBreadcrumb(depth) {
    clearMatchHighlights();
    state.potentialMatchesExpanded = false;
    state.potentialMatchesHelpOpen = false;
    if (depth === -1) {
        state.selectedPerson = null;
        state.profileStack = [];
    } else if (depth === 0) {
        state.profileStack = [];
    } else if (depth > 0) {
        state.profileStack = state.profileStack.slice(0, depth);
    }
    renderSidebarContent();
}

function getActorYearSpan(propsList) {
    let minY = Infinity;
    let maxY = -Infinity;
    propsList.forEach(p => {
        if (p.minY !== null && p.minY !== undefined && p.minY < minY) minY = p.minY;
        if (p.maxY !== null && p.maxY !== undefined && p.maxY > maxY) maxY = p.maxY;
    });
    if (minY === Infinity) return { label: '', midYear: null };
    const label = minY === maxY ? `${minY}` : `${minY}–${maxY}`;
    const midYear = Math.round((minY + maxY) / 2);
    return { label, midYear };
}

export function renderPotentialMatchesHtml(personId) {
    if (!state.potentialMatchesLoaded) return '';
    const matches = state.potentialMatches[personId] || [];
    if (matches.length === 0) return '';

    const homonyms = state.potentialMatchHomonyms[personId] || 0;
    const likelyCount = matches.filter(m => m[2] === 2).length;
    const possibleCount = matches.length - likelyCount;

    const summaryCounts = [];
    if (likelyCount > 0) summaryCounts.push(`${likelyCount} likely`);
    if (possibleCount > 0) summaryCounts.push(`${possibleCount} possible`);

    const itemsHtml = matches.map(([targetId, score, tier, reasons]) => {
        const targetActor = state.personsData[targetId];
        const targetName = targetActor ? targetActor.n : targetId;
        const targetProps = state.actorProperties[targetId] || [];
        const { label: yearLabel, midYear } = getActorYearSpan(targetProps);

        const occList = (targetActor && targetActor.occ) ? targetActor.occ.slice(0, 2) : [];
        const occStr = occList.join(', ') + ((targetActor?.occ?.length || 0) > 2 ? '…' : '');

        const propIdsCsv = targetProps.map(p => p.id).join(',');
        const primaryProp = targetProps[0] || null;
        const jumpYear = (primaryProp && primaryProp.minY !== null && primaryProp.maxY !== null)
            ? Math.round((primaryProp.minY + primaryProp.maxY) / 2)
            : midYear;

        const badgeClass = tier === 2 ? 'pm-badge-likely' : 'pm-badge-possible';
        const badgeLabel = tier === 2 ? `Likely · ${score}` : `Possible · ${score}`;

        const metaParts = [];
        if (yearLabel) metaParts.push(`<span class="pm-years">${escapeHtml(yearLabel)}</span>`);
        if (occStr) metaParts.push(`<span class="pm-occ">${escapeHtml(occStr)}</span>`);

        let propHtml = '';
        if (primaryProp) {
            const extraCount = targetProps.length > 1 ? ` <span class="pm-prop-extra">(+${targetProps.length - 1})</span>` : '';
            const yrArg = jumpYear !== null ? jumpYear : 'null';
            propHtml = `<div class="pm-prop-row">
                <a href="#" class="pm-prop-link" onclick="window.jumpToMatchedOwner('${escapeAttr(primaryProp.id)}', '${escapeAttr(targetId)}', ${yrArg}); return false;" title="Jump to property and select owner on timeline">
                    ${escapeHtml(primaryProp.adrs)}${extraCount} &rarr;
                </a>
            </div>`;
        }

        const tagsHtml = (reasons || []).map(tag => {
            const meta = REASON_LABELS[tag];
            if (!meta) return '';
            return `<span class="pm-tag${meta.warn ? ' pm-tag-warn' : ''}">${escapeHtml(meta.label)}</span>`;
        }).filter(Boolean).join('');

        return `<li class="pm-item"
                    onmouseenter="window.hoverMatchProperties('${escapeAttr(propIdsCsv)}', ${tier})"
                    onmouseleave="window.unhoverMatchProperties()">
            <div class="pm-header">
                <a href="#" class="actor-link pm-name" onclick="window.showPersonProfile('${escapeAttr(targetId)}'); return false;">${escapeHtml(targetName)}</a>${renderHlsFootnote(targetId)}
                <span class="pm-badge ${badgeClass}">${badgeLabel}</span>
            </div>
            ${metaParts.length > 0 ? `<div class="pm-meta">${metaParts.join(' · ')}</div>` : ''}
            ${propHtml}
            ${tagsHtml ? `<div class="pm-tags">${tagsHtml}</div>` : ''}
        </li>`;
    }).join('');

    const mapBtnLabel = state.showingAllMatchesOnMap ? 'Clear map' : 'Show all on map';
    const mapBtnClass = state.showingAllMatchesOnMap ? 'pm-map-btn active' : 'pm-map-btn';
    const isOpen = Boolean(state.potentialMatchesExpanded);
    const helpOpen = Boolean(state.potentialMatchesHelpOpen);

    const helpBoxHtml = helpOpen ? `<div class="pm-help-box" role="note">
        <strong>How these suggestions work:</strong> Persons are only merged automatically within a single property dossier and its direct neighbors. This section lists owners in <em>other</em> Basel dossiers whose normalized name variants, confirmed ownership years (within 25 years), name rarity, and occupation/guild suggest they may be the same person.<br>
        <span class="pm-help-tiers"><strong>Likely (82–100)</strong>: strong name + corroborating year/occupation or rare name. <strong>Possible (68–81)</strong>: plausible name/year match (common Basel names may still refer to homonyms — verify in source documents).</span>
    </div>` : '';

    const bodyHtml = isOpen ? `<div class="pm-body">
        <div class="pm-toolbar">
            ${homonyms >= 5 ? `<span class="pm-homonym-note" title="Contemporaneous Basel owners sharing this normalized name">Common name · ~${homonyms} contemporaries</span>` : '<span></span>'}
            <button type="button" class="${mapBtnClass}" onclick="window.toggleShowAllMatchesOnMap('${escapeAttr(personId)}')">${mapBtnLabel}</button>
        </div>
        <ul class="pm-list">
            ${itemsHtml}
        </ul>
    </div>` : '';

    return `<div class="potential-matches-box${isOpen ? ' is-open' : ''}">
        <div class="pm-summary" role="button" tabindex="0" aria-expanded="${isOpen}" onclick="window.togglePotentialMatchesPanel()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.togglePotentialMatchesPanel();}">
            <span class="pm-summary-title">
                <span>Potential Mentions in Other Dossiers</span>
                <button type="button" class="pm-help-btn${helpOpen ? ' active' : ''}" title="What do these matches mean?" aria-label="What do these matches mean?" aria-expanded="${helpOpen}" onclick="window.togglePotentialMatchesHelp(event)">?</button>
                <span class="sidebar-count-pill">${matches.length}</span>
            </span>
            <span class="pm-summary-sub">${summaryCounts.join(' · ')}</span>
        </div>
        ${helpBoxHtml}
        ${bodyHtml}
    </div>`;
}

export function buildDrilledProfileHtml(personId) {
    const actor = state.personsData[personId];
    if (!actor) return '';

    let ownedProperties = state.actorProperties[personId];
    if (!ownedProperties) {
        ownedProperties = [];
        state.propertyData.forEach(p => {
            const ownsThis = (p.h || []).some(record => {
                const ids = Array.isArray(record.p) ? record.p : [record.p];
                return ids.includes(personId);
            });
            if (ownsThis) {
                ownedProperties.push({ id: p.id, adrs: p.adrs || p.id });
            }
        });
    }

    let html = `<div class="actor-card">
                    <h3 class="actor-card-name">${actor.n || 'Unknown Actor'}${renderHlsFootnote(personId)}</h3>`;

    if (actor.variants && actor.variants.length > 0) {
        html += `<details class="variants-details">
                    <summary>Name Variants (${actor.variants.length})</summary>
                    <ul>
                        ${actor.variants.map(v => `<li>${v}${renderSourceFootnotes(actor.src?.variants?.[v])}</li>`).join('')}
                    </ul>
                 </details>`;
    }

    if (actor.occ && actor.occ.length > 0) {
        html += `<div class="profile-section">
                    <span class="profile-label">Occupation</span>
                    ${actor.occ.map(o => `${o}${renderSourceFootnotes(actor.src?.occ?.[o])}`).join(', ')}
                 </div>`;
    }

    if (actor.rel && Object.keys(actor.rel).length > 0) {
        html += `<div class="profile-section">
                    <span class="profile-label">Relationships</span>
                    <ul class="profile-list">`;
        for (const [role, targetIds] of Object.entries(actor.rel)) {
            targetIds.forEach(tId => {
                const targetActor = state.personsData[tId];
                const tName = targetActor ? targetActor.n : tId;
                const relFootnotes = renderSourceFootnotes(actor.src?.rel?.[`${role}|${tId}`]);
                html += `<li>Is ${role} to <a href="#" class="actor-link" onclick="window.showPersonProfile('${tId}'); return false;">${tName}</a>${relFootnotes}</li>`;
            });
        }
        html += `</ul></div>`;
    }

    if (ownedProperties.length > 0) {
        html += `<div class="profile-section" style="margin-top: 12px;">
                    <span class="profile-label">Known Properties Owned (${ownedProperties.length})</span>
                    <ul class="profile-list">`;
        ownedProperties.forEach(prop => {
            html += `<li><a href="#" class="actor-link" onclick="window.focusProperty('${prop.id}'); window.selectOwnerInSidebar('${personId}'); return false;">${prop.adrs}</a></li>`;
        });
        html += `</ul></div>`;
    }

    html += `<div class="marginalia-note">
                Confirmed links are identified on property and neighbor level. Potential city-wide matches are algorithmic suggestions based on name, active years, and occupation.
             </div>`;
    html += `</div>`;
    html += renderPotentialMatchesHtml(personId);

    return html;
}
