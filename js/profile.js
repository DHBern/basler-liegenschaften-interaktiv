// js/profile.js
import { state } from './state.js';
import { renderSidebarContent } from './sidebar.js';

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
    const top = state.profileStack[state.profileStack.length - 1];
    if (top !== personId) {
        state.profileStack.push(personId);
    }
    renderSidebarContent();
}

export function closeProfile() {
    if (state.profileStack.length > 0) {
        state.profileStack.pop();
        renderSidebarContent();
    }
}

export function navigateBreadcrumb(depth) {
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

export function buildDrilledProfileHtml(personId) {
    const actor = state.personsData[personId];
    if (!actor) return '';

    const ownedProperties = [];
    state.propertyData.forEach(p => {
        const ownsThis = (p.h || []).some(record => {
            const ids = Array.isArray(record.p) ? record.p : [record.p];
            return ids.includes(personId);
        });
        if (ownsThis) {
            ownedProperties.push({ id: p.id, adrs: p.adrs || p.id });
        }
    });

    let html = `<div class="actor-card">
                    <h3 class="actor-card-name">${actor.n || 'Unknown Actor'}</h3>`;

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
                Please note person information has only been identified on property and neighbor-level.
             </div>`;
    html += `</div>`;

    return html;
}
