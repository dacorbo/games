# Adding a museum

1. Copy one of the files here and draw the floor plan in `tiles`, one character per square.
2. Import it in `index.ts` and put it in the list. It joins the host's Museum menu by itself.
3. Run `npm test`, which checks that every case, plinth, exit and the cell can be reached.

- `#` wall, `.` floor, `P` plinth, `C` display case, `X` exit (put it in the outer wall).
- `J` holding cell, `D` the square thieves are freed from, `G` where the guard starts. Use one `D` and one `G`.
- `galleries` are `[name, x, y, width, height]`. They name the alarms and say how far the room lights reach. Where two overlap, the first wins.
