import { simulate } from "./simulation.js";
onmessage = (e) =>
  postMessage({ rows: simulate(e.data, (done) => postMessage({ done })) });
