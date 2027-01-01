import fs from "node:fs/promises";
const command = process.argv[2] ? await import(process.argv[2]) : await import("@asyncapi/parser");
const { Parser } = command;
const result = await new Parser().parse(await fs.readFile("docs/contracts/asyncapi.yaml", "utf8"));
const errors = result.diagnostics.filter(item => item.severity === 0);
if (!result.document || errors.length) {
  console.error(errors);
  process.exitCode = 1;
} else {
  console.log("AsyncAPI 2.6 parsed");
}
