// js/permalink.js
// Addresses for a single dossier or index card, kept in the hash of the URL:
//   #dossier=HGB_1_113_032                     open the dossier
//   #dossier=HGB_1_113_032&year=1474           ... and move the time range to 1474
//   #dossier=HGB_1_113_032&card=<document id>  ... and open the index card
// The date suffix of a document id (`_20260528`) changes with the data export, so it is left out
// when writing and optional when reading. Actor ids are running numbers and get no address.
import { state } from './state.js';

const SUFFIX = /_\d{8}$/;
let ready = false;

export function readPermalink() {
    const params = new URLSearchParams(location.hash.slice(1));
    const dossier = params.get('dossier');
    if (!dossier) return null;
    const year = parseInt(params.get('year'), 10);
    return { dossier, year: Number.isNaN(year) ? null : year, card: params.get('card') || null };
}

function write(hash) {
    // replaceState fires no hashchange event and adds no step to the browser history
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
}

// Called whenever the selection changes; keeps year and card while the dossier stays the same.
export function syncDossierHash() {
    if (!ready) return;
    const current = readPermalink();
    const id = state.currentProperty ? state.currentProperty.id : null;
    if (!id) {
        if (current) write('');
    } else if (!current || current.dossier !== id) {
        write(`#dossier=${id}`);
    }
}

export function syncCardHash(docId) {
    const current = readPermalink();
    if (!ready || !current) return;
    const year = current.year !== null ? `&year=${current.year}` : '';
    write(`#dossier=${current.dossier}${year}${docId ? `&card=${docId.replace(SUFFIX, '')}` : ''}`);
}

function findDocumentId(card) {
    if (Object.hasOwn(state.documentsData, card)) return card;
    const bare = card.replace(SUFFIX, '');
    return Object.keys(state.documentsData).find(id => id.replace(SUFFIX, '') === bare) || null;
}

// Call once the data is loaded. `open(dossier, year)` shows a dossier, `openCard(docId)` an index card.
export function startPermalinks({ open, openCard, closeCard }) {
    const follow = () => {
        const target = readPermalink();
        if (!target) return;
        if (!state.propertyData.some(p => p.id === target.dossier)) {
            console.warn(`No dossier ${target.dossier}`);
            return;
        }
        const docId = target.card ? findDocumentId(target.card) : null;
        closeCard();
        open(target.dossier, target.year ?? (docId ? state.documentsData[docId].y : null));
        if (docId) openCard(docId);
    };
    ready = true;
    window.addEventListener('hashchange', follow);
    follow();
}
