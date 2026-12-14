// Run with node scripts/check-test-access.mjs. Flags new review candidates only.
// The baseline is explicit and scoped to each file, pattern and occurrence count.
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {parse} from "acorn";

const root=fileURLToPath(new URL("../",import.meta.url));
const exceptions=JSON.parse(readFileSync(new URL("./test-access-exceptions.json",import.meta.url),"utf8"));
const findings={};
function scan(file,text) {
  const record=(rule,node)=>{
    const excerpt=text.slice(node.start,node.end).replace(/\s+/g," ").trim();
    const key=[file,rule,excerpt].join(" | ");
    (findings[key]??=[]).push(node.loc.start.line);
  };
  function visit(node) {
    if (!node || typeof node!=="object") return;
    if (node.type==="MemberExpression") {
      const name=node.computed ? node.property.value : node.property.name;
      if (name==="jobs") record("job-store",node);
      if (name==="currentJob") record("private-job",node);
    }
    if (node.type==="ImportDeclaration" && node.source.value.endsWith("/extension-world.mjs")) record("legacy-world",node);
    if (node.type==="CallExpression" && ["loadBackground","loadPopup","loadContent"].includes(node.callee.name)) record("legacy-call",node.callee);
    if (node.type==="ForStatement" || node.type==="WhileStatement") {
      const body=text.slice(node.start,node.end);
      if (/\bawait\s+tick\s*\(/.test(body) || /capabilities\(\)[\s\S]*preparation\.reply/.test(body)) record("implicit-wait",node.test??node);
    }
    if (node.type==="CallExpression" && ["slice","substring","substr"].includes(node.callee.property?.name)
      && /(?:source|script|content|background|code)\b/i.test(text.slice(node.callee.object.start,node.callee.object.end))) record("source-cut",node);
    for (const [key,value] of Object.entries(node)) if (key!=="loc") visit(value);
  }
  visit(parse(text,{ecmaVersion:"latest",sourceType:"module",locations:true,allowHashBang:true}));
}
function walk(dir) {
  for (const entry of readdirSync(join(root,dir),{withFileTypes:true})) {
    const file=dir+"/"+entry.name;
    if (entry.isDirectory()) walk(file);
    else if (entry.isFile() && /\.(?:m?js)$/.test(file)) scan(file,readFileSync(join(root,file),"utf8"));
  }
}
walk("tests");
let review=0;
for (const [key,lines] of Object.entries(findings)) {
  const item=exceptions[key];
  if (item?.reason && Number.isInteger(item.count) && lines.length<=item.count) continue;
  console.error(JSON.stringify({key,lines}));
  review++;
}
console.log(JSON.stringify({review,known:Object.keys(findings).length-review}));
if (review) process.exitCode=1;

