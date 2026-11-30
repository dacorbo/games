import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Dry Dock', tip: 'Tight corners and swinging magnets. Drift, or scrape.', theme: 'docks', half: 6.8,
  wreck: { name: 'The Commodore’s coupe', color: '#e9a13b' },
  path: [[0, 0, 0], [50, 0, 0], [92, 2, 0], [116, 30, 0], [108, 66, 2], [76, 82, 3], [46, 100, 3], [48, 132, 2], [52, 162, 0], [26, 184, 0], [-14, 182, 0], [-52, 170, 2], [-66, 134, 3], [-50, 102, 2], [-38, 74, 1], [-54, 44, 0], [-38, 12, 0]],
  strips: [[0.06, -3], [0.55, 3.5], [0.76, 0]],
  ramps: [[0.1, 3, 4.5], [0.525, -3.2, 4]],
  oil: [[0.23, -2, 2], [0.63, 3, 2.2], [0.905, 0.5, 2]],
  posts: [[0.135, 3], [0.35, 0], [0.7, 2.8]],
  magnets: [[0.31, 5, 3.8], [0.83, 5, 4.6]],
});
