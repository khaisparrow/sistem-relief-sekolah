import ts from 'typescript';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve, dirname, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
const name=process.argv[2];
if(!['dev-server','migrate'].includes(name))throw new Error('Pilih dev-server atau migrate.');
for(const folder of ['shared','worker','scripts']) {
  for(const entry of await readdir(folder)) {
    if(!entry.endsWith('.ts'))continue;
    const source=await readFile(resolve(folder,entry),'utf8');
    const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,esModuleInterop:true}}).outputText;
    const code=compiled.replace(/(from\s+|import\s*)(['"])(\.[^'"]+)\2/g,(_,prefix,quote,path)=>prefix+quote+(extname(path)?path:path+'.js')+quote);
    const output=resolve('.local/runtime',folder,entry.replace(/\.ts$/,'.js'));
    await mkdir(dirname(output),{recursive:true});await writeFile(output,code);
  }
}
await import(pathToFileURL(resolve(`.local/runtime/scripts/${name}.js`)).href);
