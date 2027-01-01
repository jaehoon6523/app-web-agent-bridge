import {cpSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../../",import.meta.url));
export function stageProviderCatalog(destination,{workflow=false}={}) {
  const inputs=["extension","provider-sdk/page-sdk.js","scripts/sync-provider-catalog.mjs",
    ...(workflow ? ["src","public","package.json"] : ["src/domain","src/runtime/web/provider-registry.js"])];
  for(const file of inputs)cpSync(join(root,file),join(destination,file),{recursive:true});
}
