import { buildBlindInput } from "../src/orchestration/blind-input.js";
const [root,base,target] = process.argv.slice(2);
console.log(JSON.stringify(buildBlindInput(root,base,target).manifest,null,2));
