// Coral Bay Grand Prix — track definitions.
//
// Each circuit is an original closed loop described by control points in
// world pixels. The geometry module turns these points into a smooth
// sampled centreline; this file only holds the authored data: the shape of
// each track, where its boost pads sit, and the scenery sprinkled beside it.
// No commercial track, name or layout is copied here.

export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 1800;

// Boost pads are placed by lap fraction so they sit on straights, just
// before a corner, where a speed burst rewards a brave line.
export const TRACKS = [
  {
    id: 'coral-bay',
    name: 'CORAL BAY CIRCUIT',
    subtitle: 'Sun, surf and one very tight hairpin',
    laps: 3,
    sky: '#7ec8e3',
    grassA: '#4da34d',
    grassB: '#45a047',
    sand: '#ecd28a',
    water: '#2e86c1',
    night: false,
    halfWidth: 58,
    controlPoints: [
      [430, 1380], [760, 1520], [1150, 1540], [1560, 1490],
      [1960, 1360], [2240, 1120], [2330, 820], [2240, 540],
      [1980, 360], [1620, 300], [1240, 310], [880, 330],
      [590, 430], [390, 620], [310, 880], [330, 1140],
    ],
    boostFractions: [0.10, 0.46, 0.78],
    // Hairpin sits near fraction 0.55 on this loop; the long beach
    // straight runs along the bottom edge.
    scenery: 'coast',
  },
  {
    id: 'pinewood',
    name: 'PINEWOOD NIGHT LOOP',
    subtitle: 'Twisty forest roads under floodlights',
    laps: 3,
    sky: '#1b2a4a',
    grassA: '#2e5d33',
    grassB: '#2a5530',
    sand: '#8a7a5c',
    water: '#16324a',
    night: true,
    halfWidth: 52,
    controlPoints: [
      [520, 900], [720, 1300], [1120, 1420], [1560, 1380],
      [1980, 1180], [2200, 880], [2120, 560], [1780, 380],
      [1320, 340], [900, 400], [620, 560], [460, 700],
    ],
    boostFractions: [0.22, 0.62],
    scenery: 'forest',
  },
];

// The three cars the player can pick. Each trades top speed, acceleration
// and grip against the others, so the choice changes how corners feel.
export const PLAYER_CARS = [
  {
    id: 'sunbeam',
    name: 'SUNBEAM',
    color: '#ffcf3f',
    trim: '#e2571e',
    topSpeed: 540,
    accel: 400,
    grip: 5.2,
    steer: 2.9,
    shape: 'coupe',
    blurb: 'Balanced — quick everywhere, forgiving in corners',
  },
  {
    id: 'dart',
    name: 'DART',
    color: '#e23b3b',
    trim: '#7d1010',
    topSpeed: 505,
    accel: 490,
    grip: 5.8,
    steer: 3.2,
    shape: 'wedge',
    blurb: 'Rocket off the line, brakes late, tops out early',
  },
  {
    id: 'glider',
    name: 'GLIDER',
    color: '#3f9dff',
    trim: '#123f7d',
    topSpeed: 585,
    accel: 350,
    grip: 4.6,
    steer: 2.6,
    shape: 'teardrop',
    blurb: 'Fastest on the straights, slides wide if pushed',
  },
];

// The rival field. Silhouette, colour and driving style are all distinct,
// and each rival's pace is tuned so the pack stays close for a whole race.
export const RIVALS = [
  {
    id: 'vex',
    name: 'VEX',
    color: '#19c2b8',
    trim: '#0a5a56',
    topSpeed: 545,
    accel: 380,
    grip: 5.0,
    steer: 2.8,
    shape: 'wedge',
    offset: -26,
    aggression: 0.92,
  },
  {
    id: 'moss',
    name: 'MOSS',
    color: '#7bc950',
    trim: '#2f5d1e',
    topSpeed: 515,
    accel: 460,
    grip: 5.6,
    steer: 3.0,
    shape: 'van',
    offset: 24,
    aggression: 0.86,
  },
  {
    id: 'rook',
    name: 'ROOK',
    color: '#a06be0',
    trim: '#4b2a7d',
    topSpeed: 530,
    accel: 410,
    grip: 5.2,
    steer: 2.9,
    shape: 'longtail',
    offset: 0,
    aggression: 0.89,
  },
];

// Decorative props are generated from a seeded scatter so every visit to a
// track looks the same. Positions are world coordinates, picked by hand
// ranges that keep them off the asphalt.
export function scatterProps(track, seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const props = [];
  const kinds = track.scenery === 'coast'
    ? ['palm', 'palm', 'palm', 'umbrella', 'rock', 'tires']
    : ['pine', 'pine', 'pine', 'rock', 'lamp', 'tires'];
  for (let i = 0; i < 90; i++) {
    const x = 80 + rnd() * (WORLD_WIDTH - 160);
    const y = 80 + rnd() * (WORLD_HEIGHT - 160);
    props.push({ x, y, kind: kinds[Math.floor(rnd() * kinds.length)], s: 0.7 + rnd() * 0.7, a: rnd() * Math.PI * 2 });
  }
  return props;
}
