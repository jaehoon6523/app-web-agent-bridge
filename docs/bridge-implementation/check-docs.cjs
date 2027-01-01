
const fs=require('node:fs')
const path=require('node:path')
const {parse}=require('acorn')
const Ajv2020=require('ajv/dist/2020')
const sets=['docs/flows','docs/bridge-implementation','docs/reference','docs/explanation','docs/how-to','docs/tutorial','docs/adr']
const listing = [path.resolve('docs/index.md'), ...sets.flatMap(directory =>
  fs.readdirSync(directory, {recursive:true})
    .filter(filename => filename.endsWith('.md'))
    .map(filename => path.resolve(directory, filename))
)]
const read=f=>fs.readFileSync(f,'utf8')
const docs=new Map(listing.map(f=>[f,read(f)]))
const failures=[],source=new Map()
const flowLinks = fs.readFileSync(path.resolve('docs/bridge-implementation/README.md'), 'utf8')
for (let i = 1; i <= 12; i++) {
  const id = 'F' + String(i).padStart(2, '0')
  const filename = 'flows/' + id + '.md'
  const flow = docs.get(path.resolve('docs', filename))
  if (!flow || !flowLinks.includes('](../' + filename + ')')) {
    failures.push([filename, 'missing flow page or index link'])
    continue
  }
  const branches = [...flow.matchAll(/^\| <a id="(f\d+-\d+)"><\/a>(F\d+-\d+) \|/gm)]
  if (branches.length === 0) failures.push([filename, 'missing branch table'])
  branches.forEach(([, anchor, label], offset) => {
    const expected = id + '-' + String(offset + 1).padStart(2, '0')
    if (label !== expected || anchor !== expected.toLowerCase()) {
      failures.push([filename, label, 'branch identifier', expected])
    }
  })
}
let links=0
for(const [f,raw] of docs){
  const text=raw.replace(/<code>.*?<\/code>/g,'').replace(/^(~~~|`{3})[^\n]*\n[\s\S]*?^\1/gm,'')
  for(const m of text.matchAll(/\]\(([^)\s]+)\)/g)){
    const href=m[1]
    if(/^[a-z]+:/i.test(href))continue
    const [part,hash]=href.split('#')
    const target=part?path.resolve(path.dirname(f),part):f
    links++
    if(!fs.existsSync(target)){
      failures.push([path.relative('.',f),href,'missing file'])
      continue
    }
    if(!hash)continue
    const local=docs.get(target)
    if(local){
      const slug=header=>header.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').trim().replace(/\s/g,'-')
      if(!local.includes('id="'+hash+'"')&&![...local.matchAll(/^#{1,6} (.+)$/gm)].some(x=>slug(x[1])===hash))
        failures.push([path.relative('.',f),href,'missing anchor'])
    }else if(/^L\d+$/.test(hash)){
      if(!source.has(target))source.set(target,read(target).split('\n').length)
      if(+hash.slice(1)>source.get(target))failures.push([path.relative('.',f),href,'source line'])
    }
  }
}
const ajv=new Ajv2020({strict:false,validateFormats:false})
for(const f of fs.readdirSync('docs/contracts/schemas').filter(f=>f.endsWith('.json')))ajv.compile(JSON.parse(read('docs/contracts/schemas/'+f)))
const functions=listing.filter(f=>f.includes(path.join('reference','modules')+path.sep)&&!f.endsWith('README.md'))
const moduleFiles=functions.map(f=>path.relative(path.resolve('docs/reference/modules'),f).replaceAll('\\','/').replace(/\.md$/,''))
let count=0
const visit=n=>{if(!n?.type)return;if(/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type))count++;for(const v of Object.values(n))if(Array.isArray(v)){for(const item of v)visit(item)}else visit(v)}
for(const f of moduleFiles)visit(parse(read(f),{ecmaVersion:'latest',sourceType:'module',allowHashBang:true}))
if(moduleFiles.length!==413||count!==8528)failures.push(['module/function census',moduleFiles.length,count])
if(failures.length){console.error(failures.slice(0,30),failures.length);process.exitCode=1}
else console.log({documents:listing.length,links,modules:moduleFiles.length,functions:count,schemas:'compiled'})
