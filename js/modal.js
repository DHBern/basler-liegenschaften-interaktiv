// js/modal.js
import { state } from './state.js';
import { syncCardHash } from './permalink.js';

const XML_REPO_RAW_BASE = 'https://raw.githubusercontent.com/DHBern/economies-of-space-automatically-annotated-data/master/street_data';
const XML_REPO_BLOB_BASE = 'https://github.com/DHBern/economies-of-space-automatically-annotated-data/blob/master/street_data';
const MAX_CACHED_STREETS = 3;
const streetXmlCache = new Map();

let currentImages = [];
let currentImgIndex = 0;
let currentZoom = 1;
let isDragging = false;
let startX = 0;
let startY = 0;
let translateX = 0;
let translateY = 0;

function getStreetId(dossierId) {
    if (!dossierId) return null;
    const parts = dossierId.split('_');
    return parts.length >= 3 ? parts.slice(0, -1).join('_') : null;
}

function extractDocumentXml(xmlStr, dossierId, docId) {
    if (!xmlStr || xmlStr.startsWith('version https://git-lfs.github.com/spec/')) {
        return null;
    }

    const sStart = xmlStr.indexOf('<series ');
    const sEnd = sStart !== -1 ? xmlStr.indexOf('>', sStart) : -1;
    const seriesOpen = (sStart !== -1 && sEnd !== -1) ? xmlStr.slice(sStart, sEnd + 1) : '<series>';

    const cStart = xmlStr.indexOf(`<collection id="${dossierId}"`);
    if (cStart === -1) return null;
    const cTagEnd = xmlStr.indexOf('>', cStart);
    if (cTagEnd === -1) return null;
    const collOpen = xmlStr.slice(cStart, cTagEnd + 1);

    const firstDocPos = xmlStr.indexOf('<document ', cTagEnd);
    const metaStart = xmlStr.indexOf('<metadata>', cTagEnd);
    let metaBlock = '';
    if (metaStart !== -1 && (firstDocPos === -1 || metaStart < firstDocPos)) {
        const metaEnd = xmlStr.indexOf('</metadata>', metaStart);
        if (metaEnd !== -1) {
            metaBlock = xmlStr.slice(metaStart, metaEnd + '</metadata>'.length);
        }
    }

    const dMarker = `<document id="${docId}"`;
    let dStart = xmlStr.indexOf(dMarker, cTagEnd);
    if (dStart === -1) dStart = xmlStr.indexOf(dMarker);
    if (dStart === -1) return null;
    const dEnd = xmlStr.indexOf('</document>', dStart);
    if (dEnd === -1) return null;
    const docBlock = xmlStr.slice(dStart, dEnd + '</document>'.length);

    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<corpus>\n' +
        `  ${seriesOpen}\n` +
        `    ${collOpen}\n` +
        (metaBlock ? `      ${metaBlock}\n` : '') +
        `      ${docBlock}\n` +
        '    </collection>\n' +
        '  </series>\n' +
        '</corpus>\n'
    );
}

export async function downloadDocumentXml(docId, btnEl) {
    const doc = state.documentsData[docId];
    const streetId = getStreetId(doc?.dossier);
    if (!doc || !streetId) return;

    const statusEl = document.getElementById('xml-download-status');
    if (statusEl) statusEl.textContent = '';
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'Fetching XML…';
    }

    try {
        let xmlText = streetXmlCache.get(streetId);
        if (xmlText) {
            streetXmlCache.delete(streetId);
            streetXmlCache.set(streetId, xmlText);
        } else {
            const url = `${XML_REPO_RAW_BASE}/street_${streetId}.xml`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            xmlText = await res.text();
            if (streetXmlCache.size >= MAX_CACHED_STREETS) {
                const oldestKey = streetXmlCache.keys().next().value;
                streetXmlCache.delete(oldestKey);
            }
            streetXmlCache.set(streetId, xmlText);
        }

        const snippet = extractDocumentXml(xmlText, doc.dossier, docId);
        if (!snippet) {
            throw new Error('Document not found in upstream XML (file may be updated or stored via Git LFS).');
        }

        const blob = new Blob([snippet], { type: 'application/xml;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${doc.dossier}_${docId}.xml`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(blobUrl);
    } catch (err) {
        console.error('Failed to download document XML:', err);
        if (statusEl) statusEl.textContent = 'Failed to extract XML — try the GitHub link.';
    } finally {
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = '&#11015; Download Document XML';
        }
    }
}

function updateTransform() {
    const img = document.getElementById('viewer-img');
    if (img) {
        img.style.transform = `translate(${translateX}px, ${translateY}px) scale(${currentZoom})`;
    }
    const zoomLabel = document.getElementById('zoom-level');
    if (zoomLabel) {
        zoomLabel.textContent = `${Math.round(currentZoom * 100)}%`;
    }
}

export function zoomImage(delta) {
    currentZoom = Math.min(Math.max(0.25, currentZoom + delta), 10);
    updateTransform();
}

export function resetImageZoom() {
    currentZoom = 1;
    translateX = 0;
    translateY = 0;
    updateTransform();
}

export function openModal(docId) {
    const doc = state.documentsData[docId];
    if (!doc) return;

    const streetId = getStreetId(doc.dossier);
    const xmlActionsHtml = streetId ? `
        <button class="xml-download-btn" type="button" onclick="window.downloadDocumentXml('${docId}', this)">&#11015; Download Document XML</button>
        <a class="xml-github-link" href="${XML_REPO_BLOB_BASE}/street_${streetId}.xml" target="_blank" rel="noopener noreferrer">View Street XML on GitHub &#8599;</a>
        <span id="xml-download-status" class="xml-status"></span>
    ` : '';
    const actionsHtml = `
        <div class="modal-actions">
            <button class="xml-download-btn modal-copy-link-btn" type="button" onclick="window.copyCardLink('${docId}', this)">
                <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                    <path d="M6.5 9.5 L9.5 6.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                    <path d="M8.2 5.2 L9.6 3.8 a2.3 2.3 0 0 1 3.2 3.2 L11.4 8.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                    <path d="M7.8 10.8 L6.4 12.2 a2.3 2.3 0 0 1 -3.2 -3.2 L4.6 7.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                </svg>
                <span>Copy Card Link</span>
            </button>
            ${xmlActionsHtml}
        </div>
    `;

    document.getElementById('modal-text-content').innerHTML = `
        <h2 class="modal-doc-title">Document: ${doc.y}</h2>
        <p class="modal-doc-summary">${doc.txt || 'No summary generated yet.'}</p>
        <p class="modal-doc-id">ID: ${docId}</p>
        ${actionsHtml}
    `;

    currentImages = Array.isArray(doc.img) ? doc.img : (doc.img ? [doc.img] : []);
    currentImages = currentImages.filter(url => url && url.trim() !== '');

    const viewerArea = document.getElementById('image-viewer-area');
    if (currentImages.length > 0) {
        viewerArea.style.display = 'flex';
        currentImgIndex = 0;
        updateImageViewer();
    } else {
        viewerArea.style.display = 'none';
    }
    document.getElementById('modal-overlay').style.display = 'flex';
    syncCardHash(docId);
}

export function closeModal(event) {
    if (!event || event.target.id === 'modal-overlay') {
        document.getElementById('modal-overlay').style.display = 'none';
        syncCardHash(null);
    }
}

export function changeImage(direction) {
    if (currentImages.length === 0) return;
    currentImgIndex += direction;
    if (currentImgIndex >= currentImages.length) currentImgIndex = 0;
    if (currentImgIndex < 0) currentImgIndex = currentImages.length - 1;
    updateImageViewer();
}

function updateImageViewer() {
    document.getElementById('viewer-img').src = currentImages[currentImgIndex];
    currentZoom = 1;
    translateX = 0;
    translateY = 0;
    updateTransform();
    document.getElementById('img-counter').innerText = `${currentImgIndex + 1} / ${currentImages.length}`;
    document.getElementById('prev-btn').style.display = currentImages.length > 1 ? 'block' : 'none';
    document.getElementById('next-btn').style.display = currentImages.length > 1 ? 'block' : 'none';
}

export function setupModalInteractions() {
    const viewerArea = document.getElementById('image-viewer-area');
    if (!viewerArea) return;

    viewerArea.addEventListener('wheel', function (e) {
        e.preventDefault();
        const zoomSpeed = 0.05;
        const delta = e.deltaY > 0 ? -1 : 1;
        currentZoom += delta * (currentZoom * zoomSpeed * 2);
        currentZoom = Math.min(Math.max(0.25, currentZoom), 10);
        updateTransform();
    }, { passive: false });

    viewerArea.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('.viewer-toolbar') || e.target.closest('.nav-btn')) return;
        isDragging = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        e.preventDefault();
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        updateTransform();
    });

    window.addEventListener('mouseup', () => { isDragging = false; });
}
