import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";
export async function bundle(dir) {
  const load = name => readFile(resolve(dir,name),"utf8");
  const spec = JSON.parse(await load("provider.spec.json"));
  const index = await load("index.js");
  const token = "/* PROVIDER_SPEC */ null";
  if (index.split(token).length !== 2) throw Error("Missing unique spec placeholder");
  let sdk = await readFile(new URL("page-sdk.js",import.meta.url),"utf8");
  let header = "";
  if (spec.idGrammar !== undefined) {
    const {createConversationRoute} = await import("../src/domain/web-provider-catalog.js");
    createConversationRoute(spec.rootUrl,spec.conversationPrefix,spec.idGrammar);
    const marker = "/* ROUTE_FACTORY */ null";
    if (sdk.split(marker).length !== 2) throw Error("Missing unique route factory placeholder");
    sdk = sdk.replace(marker, () => createConversationRoute.toString());
    const {provider,rootUrl,conversationPrefix:route,idGrammar}=spec;
    header = "// BridgeRoute "+JSON.stringify({provider,rootUrl,route,idGrammar})+"\n";
  }
  const sandbox = {URL};
  vm.runInNewContext(sdk,sandbox);
  sandbox.ProviderSDK.validateDefinition(spec);
  const page = await load("page-provider.js");
  return {spec,source:header+[sdk,page,index.replace(token,()=>JSON.stringify(spec))].join("\n;\n")};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2] || !process.argv[3]) throw Error("node build.mjs <provider-dir> <output.js>");
  const {source} = await bundle(process.argv[2]);
  await writeFile(process.argv[3],source,{flag:"wx"});
}
