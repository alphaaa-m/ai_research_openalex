'use strict';

// Every file uses the same paper order. Reuse both in-flight requests and
// completed data, and invalidate the browser cache only when a file changes.
const pending=new Map(), ready=new Set();
const data={papers:[]};
let previewSize=0;
async function readPart(name) {
  const version=snapshot.versions[name];
  if(!version) throw new Error('Missing dataset: '+name);
  const priority=name==='summary'?'high':['institutions','sources'].includes(name)?'low':'auto';
  const res=await fetch(`./data/${name}.json.gz?v=${version}`,{cache:'force-cache',priority});
  if(!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  // Some static hosts decode gzip during transport.
  const bytes=new Uint8Array(await res.arrayBuffer());
  if(bytes[0]!==31||bytes[1]!==139) return JSON.parse(new TextDecoder().decode(bytes));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}
function attachTitles(start,rows) {
  rows.forEach(([id,title],i)=>Object.assign(data.papers[start+i],{id,title}));
}
function attach(name,part) {
  const papers=data.papers;
  if(name==='summary') {
    const {citations,preview,...columns}=part;
    const fields=Object.entries(columns);
    for(const [rank,n] of citations.entries()) {
      const band=n===0?'A Zero':n<5?'B 1–4':n<10?'C 5–9':n<25?'D 10–24':n<100?'E 25–99':'F 100+';
      const p={rank,citations:n,band};
      for(const [key,[labels,codes]] of fields) p[key]=labels[codes[rank]];
      papers.push(p);
    }
    previewSize=preview.length;
    attachTitles(0,preview);
  } else if(name==='countries') {
    for(const [key,[labels,codes]] of Object.entries(part)) {
      papers.forEach((p,i)=>p[key]=codes[i].map(code=>labels[code]));
    }
  } else if(name==='sources') {
    const [labels,codes]=part;
    papers.forEach((p,i)=>p.source=labels[codes[i]]);
  } else if(name==='topics'||name==='institutions') {
    const [labels,links]=part;
    if(name==='institutions') {
      data.institutions=labels.map(item=>item[0]);
      data.institutionCountries=labels.map(item=>item[1]);
    } else data.topics=labels;
    papers.forEach((p,i)=>p[name]=links[i]);
  } else {
    attachTitles(previewSize+Number(name.split('-')[1])*snapshot.chunkSize,part);
  }
}
function loadPart(name) {
  if(!pending.has(name)) {
    const summary=name==='summary'?null:loadPart('summary');
    const request=Promise.all([readPart(name),summary]).then(([part])=>{
      attach(name,part);
      ready.add(name);
    }).catch(error=>{
      pending.delete(name);
      throw error;
    });
    pending.set(name,request);
  }
  return pending.get(name);
}
function titlesFor(rows) {
  const parts=new Set();
  for(const p of rows) {
    if(p.title===undefined) parts.add('papers-'+Math.floor((p.rank-previewSize)/snapshot.chunkSize));
  }
  return Promise.all([...parts].map(loadPart));
}
