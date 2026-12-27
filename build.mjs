// Rebuild the GitHub field guide and photo credits. Pass --bundle for a single HTML file.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const local = path => new URL(path,import.meta.url);
const html = readFileSync(local('index.html'),'utf8');
function extract(id) {
  return JSON.parse(html.split('<script type="application/json" id="'+id+'">')[1].split('</script>')[0]);
}
export const {records,sources} = extract('guideData');
export const {cases,licences} = extract('slideData');
const link = ([label,url]) => url ? '['+label+']('+url+')' : label;
export function credits() {
  const lines = ['# Image credits', '',
    'These six original photographs come from Wikimedia Commons. Each file is included unchanged under its own licence or public domain dedication. Click its title to see the source and attribution details. The project does not relicense these photographs.', '',
    '| File | Original photograph | Creator | Terms |','|---|---|---|---|'];
  for (const {file,link:url,credit:[title,author,lic]} of cases)
    lines.push('| '+link([file,file])+' | '+link([title,url])+' | '+author+' | '+link(licences[lic])+' |');
  lines.push('','The same terms apply to the images embedded in the portable copy. The app can enlarge areas or show temporary colour, edge and annotation overlays for study. The included photo files are unchanged. No endorsement by the creators is implied.','');
  lines.push('## Cell examples and model', '',
    'The five enlarged RGB examples in White cell practice come from BloodMNIST, [MedMNIST v2](https://doi.org/10.5281/zenodo.10519652) by Yang et al. (2023), based on [Acevedo et al. (2020)](https://doi.org/10.1016/j.dib.2020.105474). The source crops use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The validation indices in display order are 0, 3, 4, 1 and 9. The arrays retain the original released RGB samples. The model parameters were trained locally on the training split. See [SCANNING.md](SCANNING.md) for methods and results.','');
  return lines.join('\n');
}
export function manual() {
  const groups = [...new Set(records.map(r=>r.group))];
  const lines = ['# Reading a microscope field','',
    'Use a permitted teaching slide. Decide whether it is a tissue section, a ground section or a blood film. Check focus and the stain before naming anything. At low power, trace the boundaries and look for a repeating unit. At higher power, describe the cells that make the unit. Return to low power to locate the organ and compare a possible abnormality with preserved tissue.', '',
    '**A quick exercise.** Find a pale space. Does a flattened lining surround it? Look for a vessel. Do cuboidal cells share its lumen? Check for a duct or a renal tubule. Does a thin rim belong to one cell in a honeycomb? Consider an adipocyte. If you cannot follow a lining, leave the structure unresolved and examine another field.', '',
    groups.map((g,i)=>'['+g+' ('+records.filter(r=>r.group===g).length+')](#part-'+(i+1)+')').join(' · '),'',
    'A student study guide for normal human histology, peripheral films and selected tissue changes. Entries describe typical appearances and exceptions. They are not diagnostic criteria. Source numbers link to teaching material at the end.',''];
  for(const [i,g] of groups.entries()){
    lines.push('<a id="part-'+(i+1)+'"></a>','','## '+g,'','| Pattern | What to look for | Where to check | Lookalike or limit |','|---|---|---|---|');
    for(const r of records.filter(r=>r.group===g)){
      const refs=r.refs.map(k=>'['+(Object.keys(sources).indexOf(k)+1)+'](#src-'+k.toLowerCase()+')').join(', ');
      lines.push('| **'+r.name+'** <br> '+refs+' | '+r.look+' | '+r.place+' | '+r.trap+' |');
    }
    lines.push('');
  }
  lines.push('## Further study','','Open a linked chapter or field to compare the pattern at another scale. The three print references give figure numbers. The descriptions above are original study notes.','');
  Object.entries(sources).forEach(([k,s],i)=>lines.push((i+1)+'. <a id="src-'+k.toLowerCase()+'"></a>'+link(s)));
  return lines.join('\n')+'\n';
}
export function bundle(){
  // Replace only the JSON file keys, preserving the original JPEG bytes.
  let result=html;
  for(const [file,tag,kind] of [
    ['lab.css','<link rel="stylesheet" href="lab.css">','style'],
    ['analysis.js','<script src="analysis.js"></script>','script'],
    ['lab.js','<script src="lab.js"></script>','script'],
    ['scan.css','<link rel="stylesheet" href="scan.css">','style'],
    ...['scanCore','weights','network','fieldWeights','pearlWeights','tissueBank','fieldDescriptors','patterns','patternView','scanner'].map(k=>[k+'.js','<script src="'+k+'.js"></script>','script'])
  ]){
    const code=readFileSync(local(file),'utf8');
    if(result.split(tag).length!==2||code.includes('</'+kind+'>'))throw Error('Cannot bundle '+file);
    result=result.replace(tag,()=>'<'+kind+'>\n'+code+'</'+kind+'>');
  }
  for(const {file} of cases){
    const tag='"file": "'+file+'"';
    if(result.split(tag).length!==2) throw Error('Expected exactly one photo entry for '+file);
    result=result.replace(tag,'"file": "data:image/jpeg;base64,'+readFileSync(local(file)).toString('base64')+'"');
  }
  return result;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  writeFileSync(local('PATTERNS.md'),manual());
  writeFileSync(local('CREDITS.md'),credits());
  if(process.argv.includes('--bundle')) writeFileSync(local('HistoField-0.8.0.html'),bundle());
}
