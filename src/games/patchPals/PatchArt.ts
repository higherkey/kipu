/**
 * Simple stitched motifs for Patch Pals, one per kind, drawn for this game.
 * Each patch also has its own dye so kinds differ by shape and by colour.
 */
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

export const MOTIFS = [
  // cat face
  svg('<path fill="currentColor" d="M4 4.5 8.6 8a9 9 0 0 1 6.8 0L20 4.5l-.6 7.2A8 8 0 0 1 20.5 15c0 3.6-3.8 6-8.5 6s-8.5-2.4-8.5-6a8 8 0 0 1 1.1-3.3Z"/><g fill="var(--patch-dye)"><ellipse cx="9" cy="13.5" rx="1.2" ry="1.6"/><ellipse cx="15" cy="13.5" rx="1.2" ry="1.6"/><path d="M10.8 16.6h2.4L12 18Z"/></g>'),
  // paw print
  svg('<g fill="currentColor"><ellipse cx="12" cy="16" rx="4.6" ry="3.8"/><ellipse cx="6" cy="10.2" rx="1.9" ry="2.4"/><ellipse cx="9.6" cy="6.6" rx="1.9" ry="2.5"/><ellipse cx="14.4" cy="6.6" rx="1.9" ry="2.5"/><ellipse cx="18" cy="10.2" rx="1.9" ry="2.4"/></g>'),
  // fish
  svg('<path fill="currentColor" d="M2.5 12c2.6-4 6.2-6 9.6-6 3.3 0 5.8 2 7.3 4.3L22 7.5v9l-2.6-2.8C17.9 16 15.4 18 12.1 18c-3.4 0-7-2-9.6-6Z"/><circle cx="7.4" cy="11" r="1.2" fill="var(--patch-dye)"/>'),
  // yarn ball
  svg('<circle cx="12" cy="12" r="8" fill="currentColor"/><g fill="none" stroke="var(--patch-dye)" stroke-width="1.3" stroke-linecap="round"><path d="M6 8.5c4 1 8 4.5 9.8 10"/><path d="M4.6 12.5c4.2.3 8.5 3 10.6 7"/><path d="M9.5 4.4c2.6 2 4.8 5 5.6 9"/><path d="M17.5 6.5c-.6 3.6-3.4 7-8 9"/></g><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M19 17c1.5 1 2.5 2.4 2.5 4"/>'),
  // bell
  svg('<path fill="currentColor" d="M12 3a1.6 1.6 0 0 1 1.6 1.6v.4c3 .8 4.8 3.4 4.8 6.6v3.3L20 17H4l1.6-2.1v-3.3c0-3.2 1.8-5.8 4.8-6.6v-.4A1.6 1.6 0 0 1 12 3Z"/><circle cx="12" cy="19.4" r="2" fill="currentColor"/><path fill="none" stroke="var(--patch-dye)" stroke-width="1.2" d="M7.5 13h9"/>'),
  // mouse toy
  svg('<path fill="currentColor" d="M3.5 16.5c0-4.6 3.8-8.5 8.6-8.5 3 0 5.4 1.5 6.8 3.8l1.6.8-1.2 1c.2.9.2 2 0 2.9Z"/><circle cx="12.2" cy="7.6" r="2.8" fill="currentColor"/><circle cx="15.6" cy="12" r="1" fill="var(--patch-dye)"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M3.6 16.4C2.2 18.4 3 20.6 5.6 20.6"/>'),
  // feather
  svg('<path fill="currentColor" d="M19.5 3.5c-7 0-12.5 4.8-13.3 12.2l-.2 1.8 2 .2c7.2-.8 12-6.6 11.5-14.2Z"/><path fill="none" stroke="var(--patch-dye)" stroke-width="1.3" stroke-linecap="round" d="M18 5.5 4 20.5M13 9.6l-3.4-.4M10.6 13l-3.2-.2M15 11.4l-.2 2.2"/>'),
  // milk bowl
  svg('<path fill="currentColor" d="M2.5 11h19c0 4.6-3.6 8-9.5 8s-9.5-3.4-9.5-8Z"/><ellipse cx="12" cy="11" rx="9.5" ry="2.4" fill="currentColor"/><ellipse cx="12" cy="11" rx="7.6" ry="1.4" fill="var(--patch-dye)"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M9 6.5c.6-1 .6-2 0-3M13 6.5c.6-1 .6-2 0-3"/>'),
];
