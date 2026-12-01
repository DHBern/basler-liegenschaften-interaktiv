// js/profile.js
import { state } from './state.js';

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
    const actor = state.personsData[personId];
    if (!actor) return;

    // 1. Gather Owned Properties (and get their addresses!)
    let ownedProperties = [];
    state.propertyData.forEach(p => {
        let ownsThis = (p.h || []).some(record => {
            let ids = Array.isArray(record.p) ? record.p : [record.p];
            return ids.includes(personId);
        });
        if (ownsThis) {
            ownedProperties.push({ id: p.id, adrs: p.adrs || p.id });
        }
    });

    // 2. Build HTML (Matching the beautiful sidebar style)
    let html = `<div style="margin-bottom: 0;">
                    <h3 style="margin-top: 0; margin-bottom: 5px; color: #2c3e50; font-family: inherit;">${actor.n || "Unknown Actor"}</h3>`;
    
    // Name Variants
    if (actor.variants && actor.variants.length > 0) {
        html += `<details style="margin-bottom: 15px; font-size: 12px; color: #666; cursor: pointer;">
                    <summary style="outline: none; font-style: italic;">Name Variants</summary>
                    <ul style="margin: 5px 0 0 20px; padding: 0; color: #444;">
                        ${actor.variants.map(v => `<li>${v}${renderSourceFootnotes(actor.src?.variants?.[v])}</li>`).join('')}
                    </ul>
                 </details>`;
    } else {
        html += `<div style="margin-bottom: 15px;"></div>`;
    }

    // Occupation
    if (actor.occ && actor.occ.length > 0) {
        html += `<div style="margin-bottom: 10px; font-size: 13px;">
                    <span style="font-weight: bold; display: block; color: #555; margin-bottom: 2px;">Occupation</span>
                    ${actor.occ.map(o => `${o}${renderSourceFootnotes(actor.src?.occ?.[o])}`).join(', ')}
                 </div>`;
    }
    
    // Relationships
    if (actor.rel && Object.keys(actor.rel).length > 0) {
        html += `<div style="margin-bottom: 10px; font-size: 13px;">
                    <span style="font-weight: bold; display: block; color: #555; margin-bottom: 2px;">Relationships</span>
                    <ul style="margin: 0; padding-left: 20px;">`;
        for (const [role, targetIds] of Object.entries(actor.rel)) {
            targetIds.forEach(tId => {
                const targetActor = state.personsData[tId];
                const tName = targetActor ? targetActor.n : tId;
                const relFootnotes = renderSourceFootnotes(actor.src?.rel?.[`${role}|${tId}`]);
                html += `<li>Is ${role} to <a href="#" onclick="window.showPersonProfile('${tId}'); return false;" style="color: #0076ff; text-decoration: none;">${tName}</a>${relFootnotes}</li>`;
            });
        }
        html += `</ul></div>`;
    }

    // Owned Properties
    if (ownedProperties.length > 0) {
        html += `<div style="margin-top: 15px; font-size: 13px;">
                    <span style="font-weight: bold; display: block; color: #555; margin-bottom: 5px;">Known Properties Owned</span>
                    <ul style="margin: 0; padding-left: 20px;">`;
        ownedProperties.forEach(prop => {
            html += `<li><a href="#" onclick="window.focusProperty('${prop.id}'); window.selectOwnerInSidebar('${personId}'); window.closeProfile(); return false;" style="color: #0076ff; text-decoration: none;">${prop.adrs}</a></li>`;
        });
        html += `</ul></div>`;
    }

    html += `<div style="margin-top: 15px; padding-top: 10px; border-top: 1px dashed #ccc; font-size: 11px; color: #888; font-style: italic; line-height: 1.3;">
                Please note person information has only been identified on property and neighbor-level.
             </div>`;

    html += `</div>`;
    
    // Close button
    html += `<button onclick="window.closeProfile()" style="position: absolute; top: 10px; right: 10px; background: none; border: none; font-size: 20px; cursor: pointer; color: #888; line-height: 1;">&times;</button>`;

    const profileDiv = document.getElementById('person-profile');
    profileDiv.innerHTML = html;
    profileDiv.style.display = 'block';
}

export function closeProfile() {
    document.getElementById('person-profile').style.display = 'none';
}