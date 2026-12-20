import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    // Two pages: the game, and the face desk (face-desk.html), which runs no game.
    rolldownOptions: { input: { main: 'index.html', desk: 'face-desk.html' } },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // CI runs 2.5x to 5x slower than a laptop (SPEC 13.6). A test over about a second here gets its own explicit
    // timeout, of at least ten times what it takes here.
    testTimeout: 20000,
  },
});
