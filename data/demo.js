/* Testdaten für ?demo=1: eine erfundene Gruppe mit gemeinsamen und gleichzeitigen Talks.
 * Wird nur mit ?demo=1 geladen, liegt in eigenen localStorage-Schlüsseln und wird nie geteilt.
 * Talks als Code aus dem Fahrplan. Zusatz: ! = festgelegt, - = übersprungen. */
window.DEMO = {
  label: 'Demo-Crew',
  me: {
    name: 'Kim',
    talks: [
      // Tag 1: drei Optionen, dann festgelegt mit Alternative, dann einzelne Talks
      '9YJPRF', 'WGRWLH', 'V7EXWG', '78DYGK', '8L8WCR!', '9CM33G', 'JDVCR9', 'HVP3VZ', 'ZQFDRM', 'WJ7NJD', 'EBXRWX', 'M7Y3HM', 'EC7K99', 'YB7L7E', 'W7VJFV',
      // Tag 2
      'NCMNFN', 'WLXP8U', 'ETXVG3', 'P9NMLW!', 'NPKGUY', '7S9VPD', '8JK9YX', 'NVMEVX', 'VBLXHS-', '893QEW', '7ZTQLZ',
      // Tag 3
      'Q8TJKC', 'B8ETJZ', 'QGGUHV', 'Q8ZRPT', 'A33BCB', 'AYXXEQ', 'FLMYME', 'EENWWZ', 'RBRQVV', 'ZCSRLW', 'XVL8F8',
      // Tag 4
      '8TBHUA', 'D8GFFV', 'GLYEGK', 'YRKRRR', 'KRLG3E', 'VRXNC3',
    ],
    notes: { '9YJPRF': 'Früh da sein, wird voll', JDVCR9: 'Treffpunkt am Eingang links' },
  },
  members: [
    {
      name: 'Anna',   // viel gemeinsam mit mir
      talks: [
        '9YJPRF', 'WGRWLH!', '3ABCHF', '8L8WCR', 'JDVCR9', 'HVP3VZ', 'WJ7NJD', 'EBXRWX', 'M7Y3HM', 'YB7L7E',
        'WLXP8U', 'P9NMLW', '7S9VPD', '8JK9YX', 'NVMEVX', '7ZTQLZ',
        'Q8TJKC', 'B8ETJZ', 'QGGUHV', 'Q8ZRPT', 'AYXXEQ', 'ZCSRLW', 'XVL8F8',
        '8TBHUA', 'YRKRRR', 'KRLG3E', 'VRXNC3',
      ],
    },
    {
      name: 'Bo',   // unentschlossen: viele Talks zur selben Zeit
      talks: [
        '9YJPRF', 'WGRWLH', 'V7EXWG', 'DEZLDY', '78DYGK', 'TGRAXH', '9CM33G', '7EDETJ', 'PUMT7J', '3KSHPT', '7RTLNP', 'ZQFDRM', 'E7A7WD', 'KPBNAV', 'XWQNDC', '9PLNHP', 'V8H7XY',
        'NCMNFN', 'BH9UJC', '7TMGKC', 'P9NMLW', 'NPKGUY', '33GLDX', '7S9VPD', 'GZXQES', 'NFTEU3', 'NVMEVX', '893QEW', '3C3LWV',
        'ANNEFE', 'NLPF99', 'RVWTQH', 'LQ9CLK', 'BHLLYX', 'JLLFVE', 'FLMYME', 'EENWWZ', 'RBRQVV', 'XVL8F8',
        'D8GFFV', 'KMVTZV', 'TDBBDS', 'YRKRRR', 'VRXNC3',
      ],
    },
    {
      name: 'Cem',   // meist woanders, festgelegt, mit Lücken
      talks: [
        'V7EXWG', 'SMBNHL', 'UTBXYC', '98FXZR', 'RBXEML', 'EBXRWX', 'VPZECZ', 'GQVZSA',
        'WHBEMZ', 'RVHP7B', 'X7QXU7', 'QDZKZH', '8JK9YX', 'J7VPGW',
        'T93R8F', 'LMEGDY', 'Q8ZRPT', 'CSWEKY', 'UPS3UA', 'K8DVD9', 'XVL8F8',
        'GLYEGK', 'ZAVTDM', 'KRLG3E', 'VRXNC3',
      ],
    },
  ],
};
