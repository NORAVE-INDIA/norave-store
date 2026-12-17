import { setConsoleFunction } from "three";

// shortcut: @react-three/fiber 9 still makes a THREE.Clock for every canvas, and three r183+ calls that deprecated on
// each one, so every 3D scene printed a warning on the live store. Only that notice is dropped; every other three
// message reaches the console as before. Remove this file once @react-three/fiber 10 (THREE.Timer) is stable.
const CLOCK = "THREE.Clock: This module has been deprecated";

setConsoleFunction((type, message, ...params) => {
  if (message.startsWith(CLOCK)) return;
  console[type](message, ...params);
});
