// js/hlsLinks.js
// Verified links to the Historisches Lexikon der Schweiz (HLS) and Wikipedia for securely identified Basel property owners.

export const HLS_ARTICLES = {
    johannes_amerbach: {
        id: '015300',
        label: 'Johannes Amerbach',
        url: 'https://hls-dhs-dss.ch/de/articles/015300/'
    },
    bonifacius_amerbach: {
        id: '015827',
        label: 'Bonifacius Amerbach',
        url: 'https://hls-dhs-dss.ch/de/articles/015827/'
    },
    johann_froben: {
        id: '010611',
        label: 'Johann Froben',
        url: 'https://hls-dhs-dss.ch/de/articles/010611/'
    },
    hieronymus_froben: {
        id: '041754',
        label: 'Hieronymus Froben',
        url: 'https://hls-dhs-dss.ch/de/articles/041754/'
    },
    urs_graf: {
        id: '018294',
        label: 'Urs Graf (der Ältere)',
        url: 'https://hls-dhs-dss.ch/de/articles/018294/'
    },
    hans_holbein: {
        id: '018297',
        label: 'Hans Holbein (der Jüngere)',
        url: 'https://hls-dhs-dss.ch/de/articles/018297/'
    },
    thomas_platter: {
        id: '010787',
        label: 'Thomas Platter (der Ältere)',
        url: 'https://hls-dhs-dss.ch/de/articles/010787/'
    },
    felix_platter: {
        id: '012203',
        label: 'Felix Platter',
        url: 'https://hls-dhs-dss.ch/de/articles/012203/'
    },
    caspar_bauhin: {
        id: '014280',
        label: 'Caspar Bauhin',
        url: 'https://hls-dhs-dss.ch/de/articles/014280/'
    },
    johann_oporinus: {
        id: '021523',
        label: 'Johannes Oporinus',
        url: 'https://hls-dhs-dss.ch/de/articles/021523/'
    },
    johann_rudolf_wettstein: {
        id: '019086',
        label: 'Johann Rudolf Wettstein',
        url: 'https://hls-dhs-dss.ch/de/articles/019086/'
    },
    konrad_witz: {
        source: 'Wikipedia',
        badge: 'Wiki',
        label: 'Konrad Witz',
        url: 'https://de.wikipedia.org/wiki/Konrad_Witz'
    },
    isaak_keller: {
        source: 'Wikipedia',
        badge: 'Wiki',
        label: 'Isaak Keller',
        url: 'https://de.wikipedia.org/wiki/Isaak_Keller'
    }
};

export const ACTOR_HLS_MAP = {
    // Konrad Witz (c. 1400–1446)
    actor_39955: 'konrad_witz',

    // Johannes Amerbach (c. 1440–1513)
    actor_61592: 'johannes_amerbach',
    actor_104388: 'johannes_amerbach',

    // Bonifacius Amerbach (1495–1562)
    actor_104401: 'bonifacius_amerbach',

    // Johann Froben (c. 1460–1527)
    actor_37276: 'johann_froben',
    actor_55224: 'johann_froben',
    actor_67871: 'johann_froben',
    actor_88272: 'johann_froben',
    actor_97648: 'johann_froben',
    actor_153096: 'johann_froben',
    actor_153272: 'johann_froben',

    // Hieronymus Froben (1501–1563)
    actor_35166: 'hieronymus_froben',
    actor_78772: 'hieronymus_froben',
    actor_92978: 'hieronymus_froben',

    // Urs Graf (c. 1485–1528)
    actor_142151: 'urs_graf',

    // Hans Holbein der Jüngere (1497–1543)
    actor_67711: 'hans_holbein',

    // Thomas Platter der Ältere (1499–1582)
    actor_41997: 'thomas_platter',
    actor_42072: 'thomas_platter',

    // Felix Platter (1536–1614)
    actor_42039: 'felix_platter',
    actor_42076: 'felix_platter',
    actor_92648: 'felix_platter',
    actor_95953: 'felix_platter',

    // Isaak Keller (1530–1596)
    actor_65085: 'isaak_keller',
    actor_86926: 'isaak_keller',
    actor_96923: 'isaak_keller',
    actor_97803: 'isaak_keller',
    actor_114846: 'isaak_keller',
    actor_139456: 'isaak_keller',
    actor_139520: 'isaak_keller',
    actor_151960: 'isaak_keller',

    // Caspar Bauhin (1560–1624)
    actor_36912: 'caspar_bauhin',
    actor_61160: 'caspar_bauhin',
    actor_64628: 'caspar_bauhin',
    actor_134603: 'caspar_bauhin',

    // Johannes Oporinus (1507–1568)
    actor_80213: 'johann_oporinus',
    actor_126352: 'johann_oporinus',
    actor_150995: 'johann_oporinus',

    // Johann Rudolf Wettstein (1594–1666)
    actor_32966: 'johann_rudolf_wettstein',
    actor_79522: 'johann_rudolf_wettstein',
    actor_83514: 'johann_rudolf_wettstein',
    actor_85687: 'johann_rudolf_wettstein',
    actor_86268: 'johann_rudolf_wettstein',
    actor_89247: 'johann_rudolf_wettstein',
    actor_96301: 'johann_rudolf_wettstein',
    actor_130804: 'johann_rudolf_wettstein',
    actor_141365: 'johann_rudolf_wettstein',
    actor_149833: 'johann_rudolf_wettstein'
};

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function getHlsEntry(actorId) {
    if (!actorId) return null;
    const key = ACTOR_HLS_MAP[actorId];
    return key ? (HLS_ARTICLES[key] || null) : null;
}

export function renderHlsFootnote(actorId) {
    const entry = getHlsEntry(actorId);
    if (!entry) return '';
    const badge = entry.badge || 'HLS';
    const sourceLabel = entry.source === 'Wikipedia'
        ? 'Wikipedia'
        : 'Historisches Lexikon der Schweiz (HLS)';
    return `<sup class="hls-footnote"><a class="hls-footnote-link" href="${entry.url}" target="_blank" rel="noopener noreferrer" title="${sourceLabel}: ${escapeHtml(entry.label)}" onclick="event.stopPropagation()">[${escapeHtml(badge)}]</a></sup>`;
}
