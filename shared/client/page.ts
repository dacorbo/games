// The parts of the page that are there from the start (index.html).
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
