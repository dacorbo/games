import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Scrap Loop', tip: 'Wide and friendly. Mind the magnet by the crusher.', theme: 'scrapyard', half: 7.5,
  wreck: { name: 'June’s pink wreck', color: '#f06fa0' },
  path: [[0, 0, 0], [56, -4, 0], [108, 4, 1], [144, 38, 3], [138, 86, 3], [94, 106, 1], [58, 84, 0], [24, 80, 0], [-4, 106, 1], [-46, 114, 2.5], [-78, 82, 2], [-72, 32, 0], [-42, 4, 0]],
  strips: [[0.17, -4], [0.46, 0], [0.71, 4]],
  ramps: [[0.07, 4, 4.5]],
  oil: [[0.11, 3.6, 2.4], [0.33, -3.5, 2.2], [0.61, 2, 2.2]],
  posts: [[0.395, -0.5], [0.42, 3.2], [0.87, 0]],
  magnets: [[0.52, 5.5, 4.2]],
});
