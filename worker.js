import { simulate } from "./simulation.js?v=25";
onmessage = (e) =>
  postMessage({ rows: simulate(e.data, (done) => postMessage({ done })) });
