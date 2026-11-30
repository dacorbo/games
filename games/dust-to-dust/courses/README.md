# Adding a course

1. Create `courses/my-course.ts` like the others here, with `defineCourse` (documented in [course.ts](../course.ts)).
2. Import it in `courses/index.ts` and put it in the list. It joins the host's Course menu by itself.
3. Run `npm test`. Every course is checked: hearses can climb it, every stretch has a lane without a hazard, routes never hide the lane behind them, and drivers finish it.

Units are metres. A hearse is 4.6 long, tops out near 19 a second and takes off from crests that drop away quickly. Ramps are 9 long.
