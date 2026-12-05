// Public-facing layouts are simplified to maintain continuous walkable routes.
const door = (x, z, facing, level = 0) => ({ x, z, facing, level });
const fit = (label, width, depth, ceiling, finish, panels, signs, props, extra = {}) =>
  ({ label, width, depth, ceiling, finish, panels, signs, props, ...extra });
const repeat = (kind, x, z, count, dx, dz, rotation = 0) =>
  Array.from({ length: count }, (_, i) => [kind, x + dx * i, z + dz * i, rotation]);

// Partition rows are axis, fixed coordinate, start, end, optional doorway center and width.
export const INTERIOR_PLANS = [
  {
    id: 'w24025428', name: 'MLK Student Union',
    entries: [door(-156.25, 244.56, 1.72, 1), door(-210.15, 239.0, -1.42, 0)],
    levels: [
      fit('Floor 1 · Lower Sproul', 40, 52, 4.35, 'union',
        [['z', 9, -20, 20, -8, 4.2], ['x', 4, -24, -2, -7, 3.1], ['z', -7, 4, 20, 11, 2.5]],
        [['Dining Room', -13, -18], ['Food Vendors', 1, -6], ['Creative Lab', 12, -19], ['Cal Student Store', 5, 18]],
        [...repeat('dining', -12, -15, 4, 0, 5.1), ['counter', 1, -8], ['table', 12, -14], ['shelf', 8, 19]]),
      fit('Floor 2 · Upper Sproul lobby', 44, 58, 4.8, 'union',
        [['z', -11, -22, 22, -7, 4], ['x', 3, -29, -11, -18, 2.8], ['z', 13, -22, 22, 3, 4.8],
          ['x', 10, -10, 9, 4, 3.8]],
        [['Multicultural Community Center', -9, -23], ['Coffee', 16, -5], ['Campus Living Room', -10, -5],
          ['Information', 4, 8], ['Cal Student Store', 4, 22]],
        [['counter', 4, 7], ['counter', 15, -6], ...repeat('dining', -11, -5, 3, 0, 5.4),
          ['table', -8, -20], ...repeat('shelf', 7, 22, 3, 3.8, 0, Math.PI / 2)]),
      fit('Floor 3 · Pauley Ballroom', 40, 47, 5.8, 'hall',
        [['z', 2, -20, 20, -2, 5.1], ['x', 10, 3, 23.5, 13, 3.4]],
        [['Pauley Ballroom', 0, -16], ['Kerr Lobby', -5, 11], ['Stephens Lounge', 15, 15]],
        [['counter', -7, 11], ['table', 14, 13], ['table', 15, 19]]),
    ],
  },
  {
    id: 'w417682513', name: 'Eshleman Hall',
    entries: [door(-256.2, 273.7, -0.13)],
    levels: [
      fit('Floor 1 · Lower Sproul lobby', 44, 24, 4.45, 'union',
        [['x', 3, -12, 12, 2.2, 4.6], ['z', -5, -22, 3, -7, 3.9]],
        [['Lobby', -8, -6], ['Cafe', -12, 5], ["Bear's Lair", 12, -4]],
        [['counter', -12, 5], ['counter', 14, -5], ...repeat('dining', 8, 3, 3, 5, 0)]),
      fit('Floor 2 · Public Service Center', 46, 25, 4.1, 'union',
        [['x', 1, -12.5, 12.5, 4, 4.0], ['z', 0, -23, 1, -7, 3.2]],
        [['Public Service Center', -12, -7], ['Practice & Performance', 12, -6]],
        [...repeat('table', -16, -6, 3, 5.5, 0), ['counter', -7, 6]]),
      fit('Floor 3 · Student organizations', 45, 24, 3.9, 'union',
        [['z', 2, -22.5, 22.5, 0, 4.8], ['x', 7, 2, 12, 7, 2.4]],
        [['Student Org Workspace', 0, -5], ['Meeting rooms', 14, 8]],
        [...repeat('table', -15, -6, 5, 6.5, 0), ['dining', 12, 8]]),
    ],
  },
  {
    id: 'r21101411-0', name: 'Doe Library', entries: [door(-177.88, -136.8, Math.PI)],
    levels: [
      fit('Floor 1 · North entrance', 44, 37, 5.6, 'library',
        [['z', 2, -22, 22, 1.2, 5.0], ['x', -1, -18.5, 1.8, -7.5, 3.2]],
        [['Morrison Library', -13, -8], ['Information', 7, 8], ['North Entrance', 0, 14]],
        [['counter', 8, 6], ...repeat('shelf', -15, -13, 4, 0, 4, Math.PI / 2),
          ['table', -8, -14], ['table', -8, -3], ['column', -7, 11], ['column', 7, 11]]),
      fit('Floor 2 · Reference Hall', 48, 42, 8.0, 'library',
        [['z', -4, -24, 24, 0, 6.5]],
        [['Reference Hall', 10, 10], ['North Reading Room', 0, -14]],
        [...repeat('table', -13, -14, 4, 8, 0), ...repeat('table', -13, -9, 4, 8, 0),
          ...repeat('shelf', -14, 3, 4, 0, 4.2, Math.PI / 2), ...repeat('column', -12, -5, 4, 8, 0)]),
    ],
  },
  {
    id: 'w1410826203', name: 'Wheeler Hall', entries: [door(-146.18, 30.88, 0.17)],
    levels: [
      fit('Mezzanine · Auditorium entrance', 38, 43, 7.6, 'theater',
        [['z', 9, -19, 19, 0, 5.5]], [['Auditorium lobby', 0, 15], ['Wheeler Auditorium', 0, -16]],
        [['counter', -11, 14], ['column', -6, 13], ['column', 6, 13]],
        { auditorium: { width: 27, front: -17, back: 7, rows: 13 } }),
    ],
  },
  {
    id: 'r18934-0', name: 'Dwinelle Hall',
    entries: [door(-290.89, 12.16, 2.99), door(-227.61, 49.64, 1.56, 1)],
    levels: [
      fit('Level B · North lobby', 48, 27, 3.8, 'campus',
        [['z', -1, -24, 24, -8, 3.3], ['x', 3, -13.5, -1, -8, 2.8]],
        [['North foyer', -8, 8], ['Classroom wing', -11, -8], ['Durham Studio Theater', 12, -7]],
        [['counter', -12, 7], ['table', -11, -8], ['dining', 12, -5]]),
      fit('Level D · East classroom wing', 44, 29, 3.9, 'campus',
        [['z', -2, -22, 22, 1, 3.8], ['x', -5, -14.5, -2, -7, 3], ['x', 10, 4, 14.5, 9, 2.6]],
        [['Dwinelle Plaza entrance', 1, 5], ['Classrooms', -10, -9], ['Ishi Court', 10, -11]],
        [['counter', 8, 6], ['table', -10, -9], ['table', -15, -10], ['dining', 12, -6]]),
    ],
  },
  {
    id: 'w24025028', name: 'Sproul Hall', entries: [door(-119.8, 192.17, -1.397)],
    levels: [
      fit('West entrance · Student services', 33, 27, 5.2, 'library',
        [['z', -1, -16.5, 16.5, 0, 4.0], ['x', -3, -13.5, -1, -5, 2.7]],
        [['Cal Student Central', 9, -8], ['Student Services', -9, -8]],
        [['counter', 7, -7], ['counter', -10, -9], ['column', -5, 8], ['column', 5, 8], ['dining', -9, 4]]),
    ],
  },
  {
    id: 'w24025430', name: 'Zellerbach Hall', entries: [door(-252.33, 227.49, 1.72)],
    levels: [
      fit('Lower Sproul lobby · Orchestra', 45, 49, 9, 'theater',
        [['z', 10, -22.5, 22.5, -2, 6.0]], [['Cal Performances', 0, 16], ['Orchestra', -2, -19]],
        [['counter', -14, 15], ['column', -7, 14], ['column', 8, 14]],
        { auditorium: { width: 35, front: -19, back: 8, rows: 15 } }),
    ],
  },
  {
    id: 'w24025426', name: 'Chavez Student Center', entries: [door(-242.85, 186.75, 0.17)],
    levels: [
      fit('Main entrance · Student Learning Center', 37, 25, 4.2, 'campus',
        [['x', -3, -12.5, 12.5, 1, 4.2], ['z', 4, -3, 18.5, 5, 3.0]],
        [['Student Learning Center', -11, -6], ['Learning Commons', 9, -7], ['Welcome Desk', 7, 8]],
        [['counter', 7, 6], ...repeat('table', -12, -7, 3, 0, 4.6), ['table', 9, -7], ['dining', 12, -3]]),
    ],
  },
  {
    id: 'w24024507', name: 'Campanile', entries: [door(-19.10, -79.05, 0.268)],
    levels: [
      fit('Ground floor · Visitor lobby', 8.5, 8.5, 4.8, 'library',
        [], [['Sather Tower', 0, -2]], [['counter', 2, -1]],
        { elevator: true }),
      fit('Elevator landing', 9, 19, 4.5, 'campus',
        [], [['Observation level · 38 steps', 0, -4]], [], { flight: 19, rise: 2.95 }),
      fit('Upper stair landing', 10, 19, 4.9, 'campus',
        [], [['Observation platform', 0, -4]], [], { flight: 19, rise: 2.95 }),
      fit('Observation level', 10, 10, 5.2, 'library',
        [], [['Sather Tower · Observation level', 0, -2]], [], { elevator: true }),
    ],
  },
];
