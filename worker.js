import { simulate } from "./simulation.js?v=22";
onmessage = (e) =>
  postMessage({ rows: simulate(e.data, (done) => postMessage({ done })) });
