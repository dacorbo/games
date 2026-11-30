import { defineLevel, goody, rect, spinner } from '../level.ts';

export default defineLevel({
  name: 'Spin Doctor', tip: 'Wait for it. Wait for it.', par: 3, theme: 'candy',
  green: [rect(0, 1, 23, 10)],
  blocks: [rect(5, 1, 0.8, 3), rect(5, 8, 0.8, 3), rect(16, 1, 0.8, 3), rect(16, 8, 0.8, 3)],
  tee: [2, 6], cup: [21, 6],
  parts: [spinner(8.4, 6, { arms: 4, len: 2, period: 5 }), spinner(13, 6, { arms: 4, len: 2, period: -5 }), spinner(18.6, 6, { arms: 2, len: 1.3, period: 3 }), goody(10.7, 2), goody(10.7, 10)],
});
