import { simulate } from "./simulation.js?v=23";
onmessage = (e) =>
  postMessage({ rows: simulate(e.data, (done) => postMessage({ done })) });
