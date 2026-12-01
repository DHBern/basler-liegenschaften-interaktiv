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
    priceGraphMode: 'absolute', // 'absolute' or 'relative'

    potentialMatches: {},
    potentialMatchHomonyms: {},
    potentialMatchesLoaded: false,
    actorProperties: {},
    showingAllMatchesOnMap: false,
    potentialMatchesExpanded: false,
    potentialMatchesHelpOpen: false
};
