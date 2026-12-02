// js/personSearch.js
// Fuzzy, anchor-aware person name search over Basel historical property owners.

const PARTICLES = new Set([
    'von', 'vom', 'zum', 'zur', 'im', 'am', 'an', 'in', 'uf', 'uff',
    'zu', 'de', 'du', 'der', 'die', 'das', 'des', 'dem', 'den',
    'by', 'bey', 'bei', 'of'
]);

const SPLIT_SURNAME_PARTICLES = new Set(['von', 'vom', 'zum', 'zur', 'am', 'im', 'an', 'uf', 'uff']);

const HONORIFICS = new Set([
    'herr', 'herren', 'hr', 'hrn', 'meister', 'mstr', 'mr', 'dr',
    'doctor', 'doktor', 'junker', 'juncker', 'frau', 'frow', 'fraw',
    'alt', 'jung', 'junger', 'sel', 'selig', 'seligen', 'magister',
    'haubtmann', 'hauptmann', 'ratsherr'
]);

const ORTH_CHAR_MAP = {
    y: 'i',
    j: 'i',
    v: 'f',
    p: 'b',
    d: 't',
    c: 'k',
    g: 'k'
};

/**
 * Lowercase and fold German/historical diacritics to ASCII.
 */
export function foldDiacritics(str) {
    if (!str) return '';
    return String(str)
        .toLowerCase()
        .replace(/ä/g, 'a')
        .replace(/ö/g, 'o')
        .replace(/ü/g, 'u')
        .replace(/ß/g, 'ss')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Early-modern Basel orthographic normalizer (mirrors pipeline/city_matching.py).
 */
export function baselOrthNorm(str) {
    if (!str) return '';
    let s = foldDiacritics(str).trim().replace(/[^a-z]/g, '');
    if (!s) return '';

    s = s.replace(/sch/g, 'S');
    if (s.startsWith('sw')) {
        s = 'Sw' + s.slice(2);
    }
    s = s
        .replace(/ch/g, 'X')
        .replace(/ph/g, 'f')
        .replace(/pf/g, 'f')
        .replace(/ck/g, 'k')
        .replace(/th/g, 't')
        .replace(/dt/g, 't')
        .replace(/tz/g, 'z')
        .replace(/[yjvpdcg]/g, ch => ORTH_CHAR_MAP[ch] || ch);

    let out = '';
    let prev = '';
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch !== prev) {
            out += ch;
            prev = ch;
        }
    }
    return out;
}

/**
 * Coarse Basel phonetic+vowel skeleton for blocking (mirrors pipeline/city_matching.py).
 */
export function baselBlockKey(str) {
    if (!str) return '';
    let s = foldDiacritics(str).trim().replace(/[^a-z]/g, '');
    if (!s) return '';

    s = s
        .replace(/sch/g, 'S')
        .replace(/ph/g, 'f')
        .replace(/pf/g, 'f')
        .replace(/v/g, 'f')
        .replace(/ck/g, 'k')
        .replace(/qu/g, 'kw')
        .replace(/th/g, 't')
        .replace(/dt/g, 't')
        .replace(/d/g, 't')
        .replace(/tz/g, 'Z')
        .replace(/z/g, 'Z')
        .replace(/p/g, 'b')
        .replace(/g/g, 'k')
        .replace(/c/g, 'k');

    for (const dip of ['ei', 'ey', 'ai', 'ay', 'eu', 'oi']) {
        s = s.split(dip).join('E');
    }
    s = s.replace(/au/g, 'A').replace(/[jy]/g, 'E');

    let dedup = '';
    let prev = '';
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch !== prev) {
            dedup += ch;
            prev = ch;
        }
    }

    let out = '';
    let keptVowel = false;
    for (let i = 0; i < dedup.length; i++) {
        const ch = dedup[i];
        if ('aeiouEA'.includes(ch)) {
            const vCls = 'eiE'.includes(ch) ? 'E' : 'A';
            if (i === 0 || !keptVowel) {
                out += vCls;
                keptVowel = true;
            }
        } else if (ch !== 'h') {
            out += ch;
        }
    }
    return out;
}

/**
 * Standard Hans Joachim Postel (1969) Kölner Phonetik encoder.
 */
export function colognePhonetics(str) {
    if (!str) return '';
    const s = foldDiacritics(str).replace(/[^a-z]/g, '');
    const n = s.length;
    if (n === 0) return '';

    let rawCodes = '';
    for (let i = 0; i < n; i++) {
        const ch = s[i];
        const prevCh = i > 0 ? s[i - 1] : '';
        const nextCh = i + 1 < n ? s[i + 1] : '';

        if ('aeijouy'.includes(ch)) {
            rawCodes += '0';
        } else if (ch === 'h') {
            // ignored
        } else if (ch === 'b' || ch === 'p') {
            rawCodes += (ch === 'p' && nextCh === 'h') ? '3' : '1';
        } else if (ch === 'd' || ch === 't') {
            rawCodes += (nextCh && 'csz'.includes(nextCh)) ? '8' : '2';
        } else if ('fvw'.includes(ch)) {
            rawCodes += '3';
        } else if ('gkq'.includes(ch)) {
            rawCodes += '4';
        } else if (ch === 'c') {
            if (i === 0) {
                rawCodes += (nextCh && 'ahkloqrux'.includes(nextCh)) ? '4' : '8';
            } else if (prevCh && 'sz'.includes(prevCh)) {
                rawCodes += '8';
            } else if (nextCh && 'ahkoqux'.includes(nextCh)) {
                rawCodes += '4';
            } else {
                rawCodes += '8';
            }
        } else if (ch === 'x') {
            rawCodes += (prevCh && 'ckq'.includes(prevCh)) ? '8' : '48';
        } else if (ch === 'l') {
            rawCodes += '5';
        } else if (ch === 'm' || ch === 'n') {
            rawCodes += '6';
        } else if (ch === 'r') {
            rawCodes += '7';
        } else if (ch === 's' || ch === 'z') {
            rawCodes += '8';
        }
    }

    if (!rawCodes) return '';

    let dedup = rawCodes[0];
    for (let i = 1; i < rawCodes.length; i++) {
        if (rawCodes[i] !== rawCodes[i - 1]) {
            dedup += rawCodes[i];
        }
    }

    let out = dedup[0];
    for (let i = 1; i < dedup.length; i++) {
        if (dedup[i] !== '0') {
            out += dedup[i];
        }
    }
    return out;
}

/**
 * Strips genitive (-s, -en) and feminine (-inn, -in) suffixes from a surname token.
 */
export function cleanSurname(raw) {
    let s = foldDiacritics(raw).trim().replace(/[^a-z]/g, '');
    if (!s) return '';

    if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) {
        s = s.slice(0, -1);
    }
    if (s.length > 5 && s.endsWith('en') && !/(sen|stein|bein|hein)$/.test(s)) {
        s = s.slice(0, -2);
    }
    if (s.length > 5) {
        if (s.endsWith('inn')) {
            const cand = s.slice(0, -3);
            if (cand.length >= 3) {
                s = cand;
            }
        } else if (s.endsWith('in') && !/(lin|ein|sin|win|min)$/.test(s)) {
            s = s.slice(0, -2);
        }
    }
    return s;
}

/**
 * Normalized Levenshtein similarity in [0, 1] using O(min(m,n)) space.
 */
export function levenshteinSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;

    let s1 = a;
    let s2 = b;
    if (s1.length < s2.length) {
        s1 = b;
        s2 = a;
    }
    const len1 = s1.length;
    const len2 = s2.length;

    let prev = new Array(len2 + 1);
    let curr = new Array(len2 + 1);
    for (let j = 0; j <= len2; j++) prev[j] = j;

    for (let i = 1; i <= len1; i++) {
        curr[0] = i;
        const c1 = s1.charCodeAt(i - 1);
        for (let j = 1; j <= len2; j++) {
            const cost = c1 === s2.charCodeAt(j - 1) ? 0 : 1;
            const del = prev[j] + 1;
            const ins = curr[j - 1] + 1;
            const sub = prev[j - 1] + cost;
            curr[j] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
        }
        const tmp = prev;
        prev = curr;
        curr = tmp;
    }

    return 1 - prev[len2] / len1;
}

/**
 * Parses prepare_data/fname_manual.tsv into an anchor-name resolver.
 */
export function parseFnameManualTsv(tsvText) {
    const varToAnchor = new Map();
    const anchorDisplay = new Map();

    if (tsvText) {
        const lines = tsvText.trim().split(/\r?\n/);
        if (lines.length > 1) {
            const headers = lines[0].split('\t').map(h => h.trim());
            const varIdx = headers.indexOf('variant_name');
            const normIdx = headers.indexOf('norm_name');

            if (varIdx !== -1 && normIdx !== -1) {
                for (let i = 1; i < lines.length; i++) {
                    const cols = lines[i].split('\t');
                    if (cols.length <= Math.max(varIdx, normIdx)) continue;
                    const rawVar = (cols[varIdx] || '').trim();
                    const rawNorm = (cols[normIdx] || '').trim();
                    if (!rawVar || !rawNorm) continue;

                    const vFold = foldDiacritics(rawVar).replace(/[^a-z]/g, '');
                    const nFold = foldDiacritics(rawNorm).replace(/[^a-z]/g, '');
                    if (!vFold || !nFold) continue;

                    if (!anchorDisplay.has(nFold)) {
                        anchorDisplay.set(nFold, rawNorm);
                    }
                    varToAnchor.set(vFold, nFold);
                    // Ensure canonical anchor names resolve to themselves even when omitted from variant_name
                    if (!varToAnchor.has(nFold)) {
                        varToAnchor.set(nFold, nFold);
                    }
                    if (vFold.includes('ss')) {
                        const sAlias = vFold.replace(/ss/g, 's');
                        if (!varToAnchor.has(sAlias)) {
                            varToAnchor.set(sAlias, nFold);
                        }
                    }
                }
            }
        }
    }

    const orthSets = new Map();
    for (const [v, anchor] of varToAnchor.entries()) {
        if (v.length < 4) continue;
        const orth = baselOrthNorm(v);
        if (orth.length < 3) continue;
        let set = orthSets.get(orth);
        if (!set) {
            set = new Set();
            orthSets.set(orth, set);
        }
        set.add(anchor);
    }

    const orthToAnchor = new Map();
    for (const [orth, set] of orthSets.entries()) {
        if (set.size === 1) {
            orthToAnchor.set(orth, set.values().next().value);
        }
    }

    function resolveAnchor(rawToken) {
        const clean = foldDiacritics(rawToken).replace(/[^a-z]/g, '');
        if (!clean) return null;

        if (varToAnchor.has(clean)) return varToAnchor.get(clean);

        if (clean.includes('ss')) {
            const sAlias = clean.replace(/ss/g, 's');
            if (varToAnchor.has(sAlias)) return varToAnchor.get(sAlias);
        }

        if (clean.length > 4 && clean.endsWith('en')) {
            const stem = clean.slice(0, -2);
            if (varToAnchor.has(stem)) return varToAnchor.get(stem);
        }
        if (clean.length > 4 && clean.endsWith('es')) {
            const stem = clean.slice(0, -2);
            if (varToAnchor.has(stem)) return varToAnchor.get(stem);
        }
        if (clean.length > 3 && clean.endsWith('s')) {
            const stem = clean.slice(0, -1);
            if (varToAnchor.has(stem)) return varToAnchor.get(stem);
        }

        if (clean.length >= 4) {
            const orth = baselOrthNorm(clean);
            if (orthToAnchor.has(orth)) return orthToAnchor.get(orth);
        }
        return null;
    }

    return {
        varToAnchor,
        orthToAnchor,
        anchorDisplay,
        resolveAnchor
    };
}

function addToBucket(map, key, entryIdx) {
    if (!key) return;
    let arr = map.get(key);
    if (!arr) {
        arr = [entryIdx];
        map.set(key, arr);
    } else if (arr[arr.length - 1] !== entryIdx) {
        arr.push(entryIdx);
    }
}

function computeTrigrams(str) {
    const out = [];
    if (str.length < 3) return out;
    for (let i = 0; i <= str.length - 3; i++) {
        out.push(str.slice(i, i + 3));
    }
    return out;
}

/**
 * Builds an inverted, chunked, fuzzy + anchor-aware search index over property owners.
 */
export function createPersonSearchIndex({ personsData, actorProperties, anchorResolver }) {
    const resolveAnchor = anchorResolver ? anchorResolver.resolveAnchor : () => null;
    const anchorDisplayMap = anchorResolver ? anchorResolver.anchorDisplay : new Map();

    const ownerIds = [];
    for (const actorId of Object.keys(actorProperties || {})) {
        const actor = personsData[actorId];
        if (!actor || actor.c !== 'per') continue;
        if (!actor.n && (!actor.variants || actor.variants.length === 0)) continue;
        ownerIds.push(actorId);
    }

    const tokenCache = new Map();
    function makeUnit(rawToken) {
        let cached = tokenCache.get(rawToken);
        if (cached) return cached;

        const cs = cleanSurname(rawToken) || rawToken;
        const anc = resolveAnchor(rawToken);
        const orth = baselOrthNorm(cs) || baselOrthNorm(rawToken);
        const blk = baselBlockKey(cs) || baselBlockKey(rawToken);
        const col = colognePhonetics(cs) || colognePhonetics(rawToken);

        cached = { raw: rawToken, cs, anc, orth, blk, col };
        tokenCache.set(rawToken, cached);
        return cached;
    }

    function splitRawTokens(rawName) {
        const folded = foldDiacritics(rawName).replace(/[,;()"'/\\]/g, ' ');
        const parts = folded.split(/\s+/);
        const rawToks = [];
        for (let i = 0; i < parts.length; i++) {
            const clean = parts[i].replace(/[^a-z]/g, '');
            if (clean) rawToks.push(clean);
        }
        return rawToks;
    }

    function tokenizeVariant(rawName) {
        const rawToks = splitRawTokens(rawName);
        if (rawToks.length === 0) {
            return { rawName, normStr: '', compact: '', units: [] };
        }

        const filteredHon = rawToks.filter(t => !HONORIFICS.has(t));
        const noHon = filteredHon.length > 0 ? filteredHon : rawToks;

        const filteredPart = noHon.filter(t => !PARTICLES.has(t));
        const content = filteredPart.length > 0 ? filteredPart : noHon;

        const candTokens = [...content];
        const seenStr = new Set(candTokens);

        const pushToken = tok => {
            if (tok && tok.length >= 3 && !seenStr.has(tok)) {
                seenStr.add(tok);
                candTokens.push(tok);
            }
        };

        // Join tail after particles like von/zum/zur (handles "Hansen von Amer bach")
        for (let i = 0; i < noHon.length - 1; i++) {
            if (SPLIT_SURNAME_PARTICLES.has(noHon[i])) {
                const tail = noHon.slice(i + 1).join('');
                if (tail.length >= 3) pushToken(tail);
            }
        }

        // Adjacent bigrams in content and noHon (handles "Hanns Am berbachs")
        for (const arr of [content, noHon]) {
            for (let i = 0; i < arr.length - 1; i++) {
                if (i === 0 && resolveAnchor(arr[0])) continue;
                const bg = arr[i] + arr[i + 1];
                if (bg.length >= 4) pushToken(bg);
            }
        }

        // Joined trailing non-anchor suffix when first token is an anchor
        if (content.length >= 3 && resolveAnchor(content[0])) {
            let tailStart = 1;
            while (tailStart < content.length - 1 && resolveAnchor(content[tailStart])) {
                tailStart++;
            }
            if (content.length - tailStart >= 2) {
                const joinedTail = content.slice(tailStart).join('');
                if (joinedTail.length >= 4) pushToken(joinedTail);
            }
        }

        const units = [];
        const seenKeys = new Set();
        for (let i = 0; i < candTokens.length; i++) {
            const u = makeUnit(candTokens[i]);
            const k = `${u.cs}|${u.anc || ''}|${u.orth}`;
            if (!seenKeys.has(k)) {
                seenKeys.add(k);
                units.push(u);
            }
        }

        return {
            rawName,
            normStr: content.join(' '),
            compact: content.join(''),
            units
        };
    }

    const entries = new Array(ownerIds.length);
    const byAnchor = new Map();
    const byOrth = new Map();
    const byBlock = new Map();
    const byCologne = new Map();
    const byPrefix3 = new Map();
    const byTrigram = new Map();

    let nextBuildIdx = 0;

    function indexEntry(idx) {
        const actorId = ownerIds[idx];
        const actor = personsData[actorId];
        const props = actorProperties[actorId] || [];

        let minY = null;
        let maxY = null;
        for (let i = 0; i < props.length; i++) {
            const p = props[i];
            if (p.minY !== null && p.minY !== undefined && (minY === null || p.minY < minY)) minY = p.minY;
            if (p.maxY !== null && p.maxY !== undefined && (maxY === null || p.maxY > maxY)) maxY = p.maxY;
        }

        const primaryName = actor.n || '';
        const names = [];
        if (primaryName) names.push(primaryName);
        if (Array.isArray(actor.variants)) {
            for (let i = 0; i < actor.variants.length; i++) {
                const v = actor.variants[i];
                if (v && v !== primaryName && !names.includes(v)) {
                    names.push(v);
                }
            }
        }

        const parsedVars = new Array(names.length);
        for (let i = 0; i < names.length; i++) {
            const pv = tokenizeVariant(names[i]);
            parsedVars[i] = pv;
            for (let j = 0; j < pv.units.length; j++) {
                const u = pv.units[j];
                if (u.anc) addToBucket(byAnchor, u.anc, idx);
                if (u.orth.length >= 2) addToBucket(byOrth, u.orth, idx);
                if (u.blk.length >= 2) addToBucket(byBlock, u.blk, idx);
                if (u.col.length >= 3) addToBucket(byCologne, u.col, idx);
                if (u.raw.length >= 3) addToBucket(byPrefix3, u.raw.slice(0, 3), idx);
                if (u.orth.length >= 3) addToBucket(byPrefix3, u.orth.slice(0, 3), idx);

                // Trigram index only for non-anchor surname-like tokens to keep index lean
                if (!u.anc && u.orth.length >= 4) {
                    const tgs = computeTrigrams(u.orth);
                    for (let t = 0; t < tgs.length; t++) {
                        addToBucket(byTrigram, tgs[t], idx);
                    }
                }
            }
        }

        entries[idx] = {
            actorId,
            name: primaryName || names[0] || actorId,
            nameLower: (primaryName || '').toLowerCase(),
            props,
            minY,
            maxY,
            occ: Array.isArray(actor.occ) ? actor.occ : [],
            vars: parsedVars
        };
    }

    function buildNextChunk(chunkSize = 4000) {
        const end = Math.min(ownerIds.length, nextBuildIdx + chunkSize);
        while (nextBuildIdx < end) {
            indexEntry(nextBuildIdx);
            nextBuildIdx++;
        }
        return nextBuildIdx >= ownerIds.length;
    }

    function ensureReady() {
        if (nextBuildIdx < ownerIds.length) {
            buildNextChunk(ownerIds.length - nextBuildIdx);
        }
    }

    function isReady() {
        return nextBuildIdx >= ownerIds.length;
    }

    function parseQueryForms(query) {
        const rawToks = splitRawTokens(query);
        if (rawToks.length === 0) return null;

        const filteredHon = rawToks.filter(t => !HONORIFICS.has(t));
        const noHon = filteredHon.length > 0 ? filteredHon : rawToks;

        const primaryTokens = [];
        let i = 0;
        while (i < noHon.length) {
            const t = noHon[i];
            if ((t === 'von' || t === 'zum' || t === 'zur') && i + 2 <= noHon.length - 1) {
                primaryTokens.push(noHon.slice(i + 1).join(''));
                break;
            }
            if (!PARTICLES.has(t)) {
                primaryTokens.push(t);
            }
            i++;
        }
        const effectiveTokens = primaryTokens.length > 0 ? primaryTokens : noHon;
        const primaryUnits = effectiveTokens.map(makeUnit);

        const content = noHon.filter(t => !PARTICLES.has(t));
        const effContent = content.length > 0 ? content : noHon;
        const normStr = effContent.join(' ');
        const compact = effContent.join('');

        // Optional secondary form: collapse last 2 non-anchor tokens (e.g. "Hans Amer bach")
        let joinedFormUnits = null;
        if (effectiveTokens.length >= 3) {
            const lastTwo = effectiveTokens.slice(-2);
            if (!resolveAnchor(lastTwo[0]) && !resolveAnchor(lastTwo[1])) {
                const joinedToks = [...effectiveTokens.slice(0, -2), lastTwo.join('')];
                joinedFormUnits = joinedToks.map(makeUnit);
            }
        } else if (effectiveTokens.length === 2 && !resolveAnchor(effectiveTokens[0]) && !resolveAnchor(effectiveTokens[1])) {
            joinedFormUnits = [makeUnit(effectiveTokens.join(''))];
        }

        return {
            normStr,
            compact,
            primaryUnits,
            joinedFormUnits
        };
    }

    function scoreUnit(qu, vu) {
        if (qu.raw === vu.raw) {
            return { score: 1.0, kind: 'exact', anchorUsed: null };
        }
        if (qu.cs === vu.cs) {
            return { score: 0.97, kind: 'exact', anchorUsed: null };
        }
        if (qu.orth && qu.orth === vu.orth) {
            return { score: 0.96, kind: 'variant', anchorUsed: null };
        }
        if (qu.anc && vu.anc && qu.anc === vu.anc) {
            return { score: 0.96, kind: 'anchor', anchorUsed: qu.anc };
        }

        let bestScore = 0;
        let bestKind = 'fuzzy';

        if (qu.raw.length >= 2 && (vu.raw.startsWith(qu.raw) || vu.cs.startsWith(qu.cs))) {
            const ratio = Math.min(1, qu.raw.length / Math.max(vu.raw.length, 1));
            const sc = 0.82 + 0.13 * ratio;
            if (sc > bestScore) {
                bestScore = sc;
                bestKind = 'prefix';
            }
        }

        if (qu.orth.length >= 3 && vu.orth.startsWith(qu.orth)) {
            const ratio = Math.min(1, qu.orth.length / Math.max(vu.orth.length, 1));
            const sc = 0.80 + 0.12 * ratio;
            if (sc > bestScore) {
                bestScore = sc;
                bestKind = 'prefix';
            }
        }

        if (qu.blk && qu.blk === vu.blk) {
            const orthSim = levenshteinSimilarity(qu.orth, vu.orth);
            if (orthSim >= 0.62) {
                const sc = Math.max(0.74, orthSim * 0.94);
                if (sc > bestScore) {
                    bestScore = sc;
                    bestKind = 'fuzzy';
                }
            }
        }

        if (qu.col.length >= 3 && qu.col === vu.col) {
            const orthSim = levenshteinSimilarity(qu.orth, vu.orth);
            if (orthSim >= 0.66) {
                const sc = orthSim * 0.90;
                if (sc > bestScore) {
                    bestScore = sc;
                    bestKind = 'fuzzy';
                }
            }
        }

        if (qu.orth.length >= 3 && vu.orth.length >= 3) {
            const sim = Math.max(
                levenshteinSimilarity(qu.cs, vu.cs),
                levenshteinSimilarity(qu.orth, vu.orth)
            );
            const minSim = qu.orth.length >= 6 ? 0.67 : 0.72;
            if (sim >= minSim) {
                const sc = sim * 0.90;
                if (sc > bestScore) {
                    bestScore = sc;
                    bestKind = 'fuzzy';
                }
            }
        }

        return { score: bestScore, kind: bestKind, anchorUsed: null };
    }

    function scoreVariantUnits(qUnits, vUnits) {
        let num = 0;
        let den = 0;
        let matchedAnchor = null;
        let sawVariant = false;
        let sawFuzzy = false;
        let sawPrefix = false;

        for (let i = 0; i < qUnits.length; i++) {
            const qu = qUnits[i];
            const weight = qu.anc ? 1.0 : 1.5;

            let bestUnitRes = { score: 0, kind: 'fuzzy', anchorUsed: null };
            for (let j = 0; j < vUnits.length; j++) {
                const res = scoreUnit(qu, vUnits[j]);
                if (res.score > bestUnitRes.score) {
                    bestUnitRes = res;
                }
            }

            if (!qu.anc && qUnits.length >= 2 && bestUnitRes.score < 0.64) {
                return null;
            }

            if (bestUnitRes.kind === 'anchor' && bestUnitRes.anchorUsed) {
                // Only flag as anchor match if the raw tokens actually differed (e.g. Johann vs Hans)
                if (!matchedAnchor) matchedAnchor = bestUnitRes.anchorUsed;
            } else if (bestUnitRes.kind === 'variant') {
                sawVariant = true;
            } else if (bestUnitRes.kind === 'prefix') {
                sawPrefix = true;
            } else if (bestUnitRes.kind === 'fuzzy') {
                sawFuzzy = true;
            }

            num += weight * bestUnitRes.score;
            den += weight;
        }

        if (den === 0) return null;
        const score = 100 * (num / den);

        let kind = 'exact';
        if (matchedAnchor) kind = 'anchor';
        else if (sawFuzzy) kind = 'fuzzy';
        else if (sawVariant) kind = 'variant';
        else if (sawPrefix) kind = 'prefix';

        return { score, kind, anchorKey: matchedAnchor };
    }

    function scoreEntry(idx, forms, qNorm, qCompact) {
        const entry = entries[idx];
        let bestScore = -1;
        let bestVar = entry.name;
        let bestKind = 'exact';
        let bestAnchorKey = null;

        for (let vIdx = 0; vIdx < entry.vars.length; vIdx++) {
            const pv = entry.vars[vIdx];
            const isPrimary = vIdx === 0;

            let varScore = -1;
            let varKind = 'exact';
            let varAnchor = null;

            if (qNorm === pv.normStr) {
                varScore = 100;
                varKind = 'exact';
            } else if (qCompact === pv.compact) {
                varScore = 99;
                varKind = 'exact';
            } else {
                for (let fIdx = 0; fIdx < forms.length; fIdx++) {
                    const res = scoreVariantUnits(forms[fIdx], pv.units);
                    if (res && res.score > varScore) {
                        varScore = res.score;
                        varKind = res.kind;
                        varAnchor = res.anchorKey;
                    }
                }
            }

            if (varScore > 0) {
                // Check if anchor was genuinely a cross-variant match (not identical stem)
                if (varKind === 'anchor' && varAnchor) {
                    const qRawMatchesVar = forms[0].some(qu => qu.anc === varAnchor && pv.units.some(vu => vu.raw === qu.raw));
                    if (qRawMatchesVar) {
                        varAnchor = null;
                        varKind = 'exact';
                    }
                }
                if (isPrimary && varScore < 99.5) {
                    varScore = Math.min(99.5, varScore + 0.5);
                }
                if (varScore > bestScore) {
                    bestScore = varScore;
                    bestVar = pv.rawName;
                    bestKind = varKind;
                    bestAnchorKey = varAnchor;
                }
            }
        }

        if (bestScore < 0) return null;
        return {
            score: bestScore,
            matchedVariant: bestVar,
            matchKind: bestKind,
            anchorDisplay: bestAnchorKey ? (anchorDisplayMap.get(bestAnchorKey) || bestAnchorKey) : null
        };
    }

    function getUnitBucket(u, includePrefix, includeCologne) {
        const set = new Set();
        const addArr = arr => {
            if (!arr) return;
            for (let i = 0; i < arr.length; i++) set.add(arr[i]);
        };
        if (u.anc) addArr(byAnchor.get(u.anc));
        addArr(byOrth.get(u.orth));
        addArr(byBlock.get(u.blk));
        if (includePrefix) {
            if (u.raw.length >= 3) addArr(byPrefix3.get(u.raw.slice(0, 3)));
            if (u.orth.length >= 3) addArr(byPrefix3.get(u.orth.slice(0, 3)));
        }
        if (includeCologne && u.col.length >= 3) {
            const colArr = byCologne.get(u.col);
            if (colArr && colArr.length <= 3500) addArr(colArr);
        }
        return set;
    }

    function gatherCandidates(forms, limit) {
        const CANDIDATE_CAP = 2500;
        const primaryUnits = forms[0];
        const candSet = new Set();

        const addToCands = iterable => {
            if (!iterable) return;
            for (const id of iterable) {
                candSet.add(id);
                if (candSet.size >= CANDIDATE_CAP) return true;
            }
            return false;
        };

        if (primaryUnits.length === 1) {
            const u = primaryUnits[0];
            if (u.anc) addToCands(byAnchor.get(u.anc));
            if (candSet.size < CANDIDATE_CAP) addToCands(byOrth.get(u.orth));
            if (candSet.size < CANDIDATE_CAP && u.raw.length >= 3) addToCands(byPrefix3.get(u.raw.slice(0, 3)));
            if (candSet.size < CANDIDATE_CAP && u.orth.length >= 3) addToCands(byPrefix3.get(u.orth.slice(0, 3)));
            if (candSet.size < CANDIDATE_CAP) addToCands(byBlock.get(u.blk));
            if (candSet.size < CANDIDATE_CAP && u.col.length >= 3) addToCands(byCologne.get(u.col));
        } else {
            const nonAnc = primaryUnits.filter(u => !u.anc);
            const ancUnits = primaryUnits.filter(u => u.anc);
            const seedUnits = nonAnc.length > 0 ? nonAnc : primaryUnits;

            // Tier 1: tight orth/block/anchor buckets
            const seedBuckets = seedUnits.map(u => getUnitBucket(u, false, false));
            seedBuckets.sort((a, b) => a.size - b.size);
            const smallestSeed = seedBuckets[0];

            if (smallestSeed && smallestSeed.size > 0 && smallestSeed.size <= 400) {
                // Small surname bucket: score directly so unusual first-name variants are never pruned
                addToCands(smallestSeed);
            }

            if (candSet.size < limit) {
                // Intersect smallest seed with remaining units (with prefix allowance on anchor/other units)
                const allOtherBuckets = [];
                for (let i = 1; i < seedBuckets.length; i++) {
                    allOtherBuckets.push(seedBuckets[i]);
                }
                for (let i = 0; i < ancUnits.length; i++) {
                    allOtherBuckets.push(getUnitBucket(ancUnits[i], true, false));
                }

                if (smallestSeed && smallestSeed.size > 0) {
                    for (const id of smallestSeed) {
                        let ok = true;
                        for (let b = 0; b < allOtherBuckets.length; b++) {
                            if (!allOtherBuckets[b].has(id)) {
                                ok = false;
                                break;
                            }
                        }
                        if (ok) {
                            candSet.add(id);
                            if (candSet.size >= CANDIDATE_CAP) break;
                        }
                    }
                }
            }

            // Tier 2: expand non-anchor units with prefix3 + cologne, preferring anchor intersection
            if (candSet.size < limit) {
                const expandedSeeds = seedUnits.map(u => getUnitBucket(u, true, true));
                expandedSeeds.sort((a, b) => a.size - b.size);
                const anchorSets = ancUnits.map(u => getUnitBucket(u, true, false));

                const primaryExpanded = expandedSeeds[0];
                if (primaryExpanded) {
                    if (anchorSets.length > 0) {
                        for (const id of primaryExpanded) {
                            let hasAllAnchors = true;
                            for (let a = 0; a < anchorSets.length; a++) {
                                if (!anchorSets[a].has(id)) {
                                    hasAllAnchors = false;
                                    break;
                                }
                            }
                            if (hasAllAnchors) {
                                candSet.add(id);
                                if (candSet.size >= CANDIDATE_CAP) break;
                            }
                        }
                    }
                    if (candSet.size < limit) {
                        addToCands(primaryExpanded);
                    }
                }
            }
        }

        // Also include secondary joined-surname form buckets if present
        if (forms.length > 1 && candSet.size < CANDIDATE_CAP) {
            const joinedUnits = forms[1];
            const lastU = joinedUnits[joinedUnits.length - 1];
            addToCands(byOrth.get(lastU.orth));
            if (candSet.size < CANDIDATE_CAP) addToCands(byBlock.get(lastU.blk));
            if (candSet.size < CANDIDATE_CAP && lastU.raw.length >= 3) addToCands(byPrefix3.get(lastU.raw.slice(0, 3)));
        }

        return candSet;
    }

    function search(query, { limit = 20 } = {}) {
        ensureReady();
        const foldedClean = foldDiacritics(query).replace(/[^a-z\s]/g, '').trim();
        if (foldedClean.replace(/\s+/g, '').length < 2) {
            return { results: [], totalMatches: 0 };
        }

        const parsed = parseQueryForms(query);
        if (!parsed || parsed.primaryUnits.length === 0) {
            return { results: [], totalMatches: 0 };
        }

        const forms = parsed.joinedFormUnits
            ? [parsed.primaryUnits, parsed.joinedFormUnits]
            : [parsed.primaryUnits];

        const minScore = parsed.primaryUnits.length >= 2 ? 64 : 68;
        const candSet = gatherCandidates(forms, limit);

        const matched = [];
        for (const idx of candSet) {
            const res = scoreEntry(idx, forms, parsed.normStr, parsed.compact);
            if (res && res.score >= minScore) {
                matched.push({ idx, ...res });
            }
        }

        // Tier 3: trigram fallback for OCR/typo errors when few matches were found
        if (matched.length < 10) {
            const nonAnc = parsed.primaryUnits
                .filter(u => !u.anc && u.orth.length >= 4)
                .sort((a, b) => b.orth.length - a.orth.length);

            if (nonAnc.length > 0) {
                const targetOrth = nonAnc[0].orth;
                const trigrams = computeTrigrams(targetOrth);
                const hitCounts = new Map();
                for (let t = 0; t < trigrams.length; t++) {
                    const bucket = byTrigram.get(trigrams[t]);
                    if (!bucket || bucket.length > 5000) continue;
                    for (let k = 0; k < bucket.length; k++) {
                        const id = bucket[k];
                        if (candSet.has(id)) continue;
                        hitCounts.set(id, (hitCounts.get(id) || 0) + 1);
                    }
                }

                const minHits = targetOrth.length >= 5 ? 2 : 1;
                const fallbackIds = [];
                for (const [id, count] of hitCounts.entries()) {
                    if (count >= minHits) fallbackIds.push([id, count]);
                }
                fallbackIds.sort((a, b) => b[1] - a[1]);

                const topFallback = fallbackIds.slice(0, 300);
                for (let f = 0; f < topFallback.length; f++) {
                    const id = topFallback[f][0];
                    const res = scoreEntry(id, forms, parsed.normStr, parsed.compact);
                    if (res && res.score >= minScore) {
                        matched.push({ idx: id, ...res });
                    }
                }
            }
        }

        matched.sort((a, b) => {
            if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score;
            const ea = entries[a.idx];
            const eb = entries[b.idx];
            if (eb.props.length !== ea.props.length) return eb.props.length - ea.props.length;
            const ay = ea.minY ?? 9999;
            const by = eb.minY ?? 9999;
            if (ay !== by) return ay - by;
            return ea.nameLower < eb.nameLower ? -1 : (ea.nameLower > eb.nameLower ? 1 : 0);
        });

        const results = matched.slice(0, limit).map(m => {
            const e = entries[m.idx];
            return {
                actorId: e.actorId,
                name: e.name,
                matchedVariant: m.matchedVariant,
                score: Math.round(m.score * 10) / 10,
                matchKind: m.matchKind,
                anchorDisplay: m.anchorDisplay,
                props: e.props,
                minY: e.minY,
                maxY: e.maxY,
                occ: e.occ
            };
        });

        return {
            results,
            totalMatches: matched.length
        };
    }

    return {
        ownerCount: ownerIds.length,
        buildNextChunk,
        ensureReady,
        isReady,
        search
    };
}
