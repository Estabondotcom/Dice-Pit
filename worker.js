import { simulate } from "./simulation.js?v=16";
onmessage = (e) =>
  postMessage({ rows: simulate(e.data, (done) => postMessage({ done })) });
