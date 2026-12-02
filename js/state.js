// js/state.js
export const state = {
    propertyData: [],
    personsData: {},
    documentsData: {},
    institutionData: [],

    currentProperty: null,
    selectedPerson: null,
    selectedInstitution: null,
    profileStack: [],
    sidebarCollapsed: false,

    currentSelectedYear: 1450,
    startYear: 1450,
    endYear: 1460,
    isPlaying: false,
    playStep: 1,
    priceMapScaleMode: 'relative', // 'raw' or 'relative'
    activeConflictGroups: {},
    activeConflictByPropertyId: {},
    currentView: 'owners',
    activeFilter: null,

    colorMode: 'group',
    occupationLookup: {},
    palettes: {
        group: {},
        concept: {},
        zunft: {},
        gewerbe: {}
    },
    COLOR_OTHER: '#8E887E',
    priceScales: {},
    priceGraphMode: 'relative', // 'absolute' or 'relative'

    potentialMatches: {},
    potentialMatchHomonyms: {},
    potentialMatchesLoaded: false,
    actorProperties: {},
    showingAllMatchesOnMap: false,
    potentialMatchesExpanded: false,
    potentialMatchesHelpOpen: false,

    searchMode: 'all',
    personSearchIndex: null,
    fnameAnchorResolver: null
};
