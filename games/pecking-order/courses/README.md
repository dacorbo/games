# Adding a course

1. Create `courses/my-course.ts` like the others here, with `defineCourse` (documented in [course.ts](../course.ts)).
2. Import it in `courses/index.ts` and put it in the list. It joins the host's Course menu by itself.
3. Run `npm test`. Every course is checked: it can be finished without climbing, simulated chickens finish it, and it survives heavy editing.

Units are metres. Y runs downhill; every x is measured from the middle of the hill there. A chicken is about 1 metre wide and covers 12 metres a second.
