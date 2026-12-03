// Coral Bay Grand Prix (revision) — authored track, car and rival data.
//
// The Coral Bay circuit was redrawn for this revision so its shape reads
// at a glance: a long beach straight along the south edge, a tight
// hairpin on the east side, an S-bend dip across the top, and a pinched
// chicane down the west side. No commercial track, name or layout is
// copied. Fractions below are lap fractions (0 = start/finish line).

export const WORLD_W = 2600;
export const WORLD_H = 1800;

export const TRACKS = [
  {
    id: 'coral-bay',
    name: 'CORAL BAY CIRCUIT',
    subtitle: 'Beach straight, hairpin, S-bends — and a west-side pinch',
    laps: 3,
    grassA: '#4da34d',
    grassB: '#3f9440',
    sand: '#ecd28a',
    water: '#2e86c1',
    night: false,
    halfWidth: 68,
    controlPoints: [
      [900, 1560], [1350, 1580], [1750, 1520], [2050, 1360],
      [2280, 1150], [2330, 880], [2180, 660], [1880, 560],
      [1650, 420], [1400, 540], [1150, 320], [850, 360],
      [560, 380], [390, 560], [300, 820], [340, 1100],
      [360, 1250], [500, 1450],
    ],
    boostFractions: [0.05, 0.26, 0.62],
    cornerNames: [
      { fraction: 0.13, text: 'BEACH STRAIGHT' },
      { fraction: 0.285, text: 'HAIRPIN' },
      { fraction: 0.50, text: 'S-BENDS' },
      { fraction: 0.79, text: 'THE PINCH' },
    ],
    scenery: 'coast',
  },
  {
    id: 'pinewood',
    name: 'PINEWOOD NIGHT LOOP',
    subtitle: 'Twisty forest roads under floodlights',
    laps: 3,
    grassA: '#2e5d33',
    grassB: '#285530',
    sand: '#8a7a5c',
    water: '#16324a',
    night: true,
    halfWidth: 62,
    controlPoints: [
      [1080, 1420], [1520, 1400], [1900, 1220], [2160, 920],
      [2060, 600], [1850, 380], [1500, 300], [1150, 380],
      [850, 340], [580, 460], [430, 660], [520, 900], [700, 1280],
    ],
    boostFractions: [0.06, 0.44],
    cornerNames: [
      { fraction: 0.08, text: 'FOREST STRAIGHT' },
      { fraction: 0.26, text: 'LAMP BEND' },
      { fraction: 0.48, text: 'PINE S-BEND' },
    ],
    scenery: 'forest',
  },
];

// Cars the player can pick. Top speed, acceleration and grip trade off,
// so the choice changes how the corners feel.
export const PLAYER_CARS = [
  {
    id: 'sunbeam', name: 'SUNBEAM', number: 7,
    color: '#ffcf3f', trim: '#e2571e',
    topSpeed: 540, accel: 400, grip: 5.2, steer: 2.9, shape: 'coupe',
    blurb: 'Balanced — quick everywhere, forgiving in corners',
  },
  {
    id: 'dart', name: 'DART', number: 3,
    color: '#e23b3b', trim: '#7d1010',
    topSpeed: 505, accel: 490, grip: 5.8, steer: 3.2, shape: 'wedge',
    blurb: 'Rocket off the line, brakes late, tops out early',
  },
  {
    id: 'glider', name: 'GLIDER', number: 9,
    color: '#3f9dff', trim: '#123f7d',
    topSpeed: 585, accel: 350, grip: 4.6, steer: 2.6, shape: 'teardrop',
    blurb: 'Fastest on the straights, slides wide if pushed',
  },
];

// The rival field: silhouette, colour, number and driving style distinct,
// paces tuned so the pack stays close for a whole race.
export const RIVALS = [
  {
    id: 'vex', name: 'VEX', number: 11,
    color: '#19c2b8', trim: '#0a5a56',
    topSpeed: 545, accel: 380, grip: 5.0, steer: 2.8, shape: 'wedge',
    offset: -28, aggression: 0.92,
  },
  {
    id: 'moss', name: 'MOSS', number: 5,
    color: '#7bc950', trim: '#2f5d1e',
    topSpeed: 515, accel: 460, grip: 5.6, steer: 3.0, shape: 'van',
    offset: 26, aggression: 0.86,
  },
  {
    id: 'rook', name: 'ROOK', number: 2,
    color: '#a06be0', trim: '#4b2a7d',
    topSpeed: 530, accel: 410, grip: 5.2, steer: 2.9, shape: 'longtail',
    offset: 0, aggression: 0.89,
  },
];

// Seeded trackside props, identical on every visit. Positions are
// scattered across the world; the renderer drops any that land on the
// asphalt, so props never block the road.
export function scatterProps(track, seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const kinds = track.scenery === 'coast'
    ? ['palm', 'palm', 'palm', 'umbrella', 'rock', 'tires']
    : ['pine', 'pine', 'pine', 'rock', 'lamp', 'tires'];
  const props = [];
  for (let i = 0; i < 90; i++) {
    props.push({
      x: 80 + rnd() * (WORLD_W - 160),
      y: 80 + rnd() * (WORLD_H - 160),
      kind: kinds[Math.floor(rnd() * kinds.length)],
      s: 0.7 + rnd() * 0.7,
      a: rnd() * Math.PI * 2,
    });
  }
  return props;
}
