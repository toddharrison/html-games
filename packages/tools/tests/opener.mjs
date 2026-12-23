// A script that opens a browser through the package and then ends in the way its argument names, for
// the kill-on-exit test (browser.test.ts). It prints `open` once the browser is up.
//
//   close   closes the browser and runs out (a script's normal end)
//   exit    calls process.exit(0) with the browser still open
//   throw   throws with the browser still open
//   wait    waits to be sent a signal

import { openBrowser } from '../src/index.mjs';

const how = process.argv[2];
const b = await openBrowser({ name: 'tools-test' });
console.log('open');
if (how === 'close') await b.close();
if (how === 'exit') process.exit(0);
if (how === 'throw') throw new Error('thrown on purpose');
if (how === 'wait') setInterval(() => {}, 1000);
