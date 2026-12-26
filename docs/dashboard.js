'use strict';

const $=selector=>document.querySelector(selector);
const format = value => value == null ? '—' : value.toLocaleString('en-US', {maximumFractionDigits:1});
const percent = (part, total) => total ? (part / total * 100).toFixed(1) + '%' : '—';
const escapeHTML = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const sumCitations = rows => rows.reduce((sum, p) => sum + (p.citations ?? 0), 0);
const countOpen = rows => rows.filter(p => p.access === 'Open').length;

const multiCountry = rows => rows.filter(p => p.countries.length > 1).length;
const blank='—', empty='<div class="empty">No matching papers</div>';
const pageSize=8;
let selected=[], filtered=[], matches, offset=0, sortBy='citations', descending=true;
let page, state, selection, choices=[], grids={};
const filtersByPage=pages.map(()=>({}));
const sorting={};
const renderers=[overview,modelPage,trendsPage,areasPage,collaborationPage,citationsPage,accessPage];
const dimensions={area:'AI research area',type:'Publication type',field:'Primary academic field',
  topics:'Research topic',year:'Year',countries:'Institution country',sourceType:'Source type'};

function average(rows) {
  const n=rows.filter(p=>p.citations!=null).length;
  return n?sumCitations(rows)/n:null;
}
function median(rows) {
  const values=rows.map(p=>p.citations).filter(v=>v!=null).sort((a,b)=>a-b);
  const mid=values.length>>1;
  return !values.length?null:values.length%2?values[mid]:(values[mid-1]+values[mid])/2;
}
function groupBy(rows,key,countries) {
  const groups=new Map();
  for(const p of rows) {
    const values=Array.isArray(p[key])?new Set(p[key]):[p[key]];
    for(const value of values) {
      if(countries&&!countries.has(data.institutionCountries[value])) continue;
      if(!groups.has(value)) groups.set(value,[]);
      groups.get(value).push(p);
    }
  }
  return [...groups].sort(([a,x],[b,y])=>y.length-x.length||String(a).localeCompare(String(b)));
}
function byYear(rows) {
  return groupBy(rows,'year').map(([year,rows])=>({year,rows})).sort((a,b)=>a.year-b.year);
}
function accepts(p,key,values) {
  if(key==='areaYear') return values.has(p.area+'|'+p.year);
  return Array.isArray(p[key])?p[key].some(v=>values.has(v)):values.has(p[key]);
}
function rowsFor(component) {
  return selection?.component===component?filtered:selected;
}
function pick(component,key,value,tip) {
  if(key==='statistic') return '';
  const id=choices.push({component,key,value})-1;
  const active=selection?.component===component && selection.key===key;
  const pressed=active && selection.values.has(value);
  return `data-pick="${id}" tabindex="0" role="button" aria-pressed="${pressed}" aria-label="${escapeHTML(tip)}" data-tip="${escapeHTML(tip)}" ${active&&!pressed?'data-dim':''}`;
}
function selectMark({component,key,value},multi) {
  const same=selection?.component===component&&selection.key===key;
  const values=same?selection.values:new Set();
  if(multi) {
    if(values.has(value)) values.delete(value);
    else values.add(value);
  } else if(values.has(value)&&values.size===1) values.clear();
  else { values.clear(); values.add(value); }
  selection=values.size?{component,key,values}:null;
  render(component);
}

const displayName=(key,value)=>key==='topics'?data.topics[value]:value||'(Blank)';
function slicer(rect,key) {
  if(key==='topics'&&!ready.has('topics')) return loadingPanel(rect,'topics');
  const values=state[key];
  const caption=!values?'All':values.size>1?'Multiple selections':displayName(key,[...values][0]);
  const clear=values?`<button class="clear" aria-label="Clear ${dimensions[key]}" data-clear="${key}">×</button>`:'';
  return box(rect,'slicer',`<label for="filter-${key}">${dimensions[key]}${clear}</label>
    <button class="select" id="filter-${key}" data-filter="${key}" aria-expanded="false"><span>${escapeHTML(caption)}</span></button>`);
}
function dismiss() {
  $('.menu')?.remove();
  $('.select[aria-expanded=true]')?.setAttribute('aria-expanded','false');
}
function openSlicer(button) {
  const key=button.dataset.filter;
  const anchor=button.parentElement;
  const width=Math.max(anchor.offsetWidth-24,key==='topics'||key==='field'?385:220);
  const menu=document.createElement('div');
  menu.className='menu';
  menu.style.cssText=`left:${Math.min(1425-width,anchor.offsetLeft+12)}px;top:${anchor.offsetTop+65}px;width:${width}px`;
  const others=Object.entries(state).filter(([k])=>k!==key);
  const candidates=data.papers.filter(p=>others.every(([k,set])=>accepts(p,k,set)));
  const values=[...new Set([...groupBy(candidates,key).map(([v])=>v),...state[key]||[]])]
    .sort((a,b)=>String(displayName(key,a)).localeCompare(String(displayName(key,b))));
  menu.innerHTML=`<input type="search" placeholder="Search" aria-label="Search ${dimensions[key]}"><div></div>`;
  const searchBox=menu.firstElementChild;
  function options() {
    const query=searchBox.value.toLowerCase();
    const item=(i,name,on)=>`<label><input type="checkbox" value="${i}" ${on?'checked':''}>${escapeHTML(name)}</label>`;
    menu.lastElementChild.innerHTML=item(-1,'Select all',!state[key])+values.map((value,i)=>{
      const name=displayName(key,value);
      return String(name).toLowerCase().includes(query)?item(i,name,state[key]?.has(value)):'';
    }).join('');
  }
  menu.onchange=event=>{
    if(event.target.type!=='checkbox') return;
    const i=Number(event.target.value);
    const set=state[key]||new Set();
    if(i<0) set.clear();
    else if(event.target.checked) set.add(values[i]);
    else set.delete(values[i]);
    if(set.size && set.size!==values.length) state[key]=set;
    else delete state[key];
    selection=null;
    render();
    $('#filter-'+key).setAttribute('aria-expanded','true');
    options();
  };
  searchBox.oninput=options;
  options();
  $('#canvas').append(menu);
  button.setAttribute('aria-expanded','true');
  searchBox.focus({preventScroll:true});
}

function grid(rect,title,component,key,columns,widths,rows,options={}) {
  const sortKey=page+component;
  let order=sorting[sortKey];
  if(!order||order.index>=columns.length) {
    const index=options.sort??1;
    order=sorting[sortKey]={index,asc:index===0||!!options.asc};
  }
  const {index,asc}=order;
  // The snapshot is already ordered by citation count, then title.
  rows.sort((a,b)=>{
    const x=a[index],y=b[index];
    const result=typeof x==='string'?x.localeCompare(y):x-y;
    return result*(asc?1:-1)||(component==='papers'?a.at(-1)-b.at(-1):String(a[0]).localeCompare(String(b[0])));
  });
  const max=rows.reduce((m,row)=>options.matrix?Math.max(m,...row.slice(1)):Math.max(m,Number(row[1])||0),1e-9);
  const header=columns.map((name,i)=>`<th ${i===index?'aria-sort="'+(asc?'ascending':'descending')+'"':''}>
    <button data-grid="${component}" data-index="${i}">${escapeHTML(name)}</button></th>`).join('');
  function rowHTML(row) {
    const value=row[options.id??0];
    if(component==='papers') {
      const paper=data.papers[value];
      if(paper.title===undefined) {
        return `<tr data-paper="${value}"><td colspan="2">Loading paper…</td>${row.slice(2,-1).map(v=>'<td class="numeric">'+escapeHTML(format(v))+'</td>').join('')}</tr>`;
      }
      row[0]=paper.title;
      row[1]=paper.id;
    }
    const tip=columns.map((col,i)=>`${col}   ${display(row[i],i)}`).join('\n');
    function display(v,i) {
      if(v==null) return '';
      if(options.percent===i||options.matrix&&i>0) return percent(v,1);
      return i>0?format(v):v;
    }
    const cells=columns.map((name,i)=>{
      const v=row[i],content=escapeHTML(display(v,i));
      const numeric=i>0&&typeof v==='number';
      if(options.matrix&&i>0&&v!=null) {
        const color=`color-mix(in srgb,#50b9c8 ${v/max*100}%,#eef6fd)`;
        return `<td class="numeric" style="background:${color}" ${pick(component,'areaYear',value+'|'+name,row[0]+' · '+name+'\n'+content)}>${content}</td>`;
      }
      if(numeric&&i===1&&!options.matrix) return `<td class="numeric bar" style="--width:${100*v/max}%">${content}</td>`;
      return `<td class="${numeric?'numeric':''}">${content}</td>`;
    }).join('');
    return `<tr ${pick(component,key,value,tip)}>${cells}</tr>`;
  }
  // Add rows in batches so a 22,096-paper table stays responsive.
  grids[component]={rows,rowHTML};
  const cols=widths.map(w=>`<col style="width:${w}px">`).join('');
  return box(rect,'panel report'+(options.matrix?' matrix':''),
    `<h2>${title}</h2><div class="grid" data-scroll="${component}"><table style="width:${widths.reduce((a,b)=>a+b)}px">
    <colgroup>${cols}</colgroup><thead><tr>${header}</tr></thead><tbody>${rows.slice(0,60).map(rowHTML).join('')}</tbody></table>${rows.length?'':empty}</div>`);
}
function loadBatch(el,count=60) {
  const grid=grids[el.dataset.scroll];
  if(!grid) return;
  const body=el.querySelector('tbody'), start=body.rows.length;
  if(start<grid.rows.length) {
    body.insertAdjacentHTML('beforeend',grid.rows.slice(start,start+count).map(grid.rowHTML).join(''));
    if(el.dataset.scroll==='papers') watchPapers();
  }
}
document.addEventListener('scroll',e=>{
  const el=e.target;
  $('#tip').hidden=true;
  if(el.matches?.('.grid')&&el.scrollHeight-el.scrollTop-el.clientHeight<250) loadBatch(el);
},true);

// Load title blocks only when their rows approach the visible table.
const visiblePapers=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries) {
    if(!isIntersecting||!target.isConnected) continue;
    visiblePapers.unobserve(target);
    const paper=data.papers[Number(target.dataset.paper)];
    const grid=grids.papers;
    const row=grid.rows[target.sectionRowIndex];
    titlesFor([paper]).then(()=>{
      if(target.isConnected&&grids.papers===grid) target.outerHTML=grid.rowHTML(row);
    }).catch(()=>{
      target.cells[0].innerHTML='<button data-retry>Retry loading paper</button>';
    });
  }
},{rootMargin:'180px'});
function watchPapers() {
  document.querySelectorAll('tr[data-paper]').forEach(row=>visiblePapers.observe(row));
}

const required=['summary','summary','summary','summary','countries','summary','summary'];
const extras={3:'topics',4:'institutions',6:'sources'};
const failed=new Set();
function loadingPanel(rect,name) {
  const content=failed.has(name)?`<button data-retry>Retry loading ${name}</button>`:`Loading ${name}…`;
  return box(rect,'panel',`<div class="empty" role="status">${content}</div>`);
}
function requestPage() {
  const target=page;
  for(const name of [required[target],extras[target]]) {
    if(!name||ready.has(name)) continue;
    failed.delete(name);
    loadPart(name).catch(error=>{
      failed.add(name);
      console.error(error);
    }).finally(()=>{
      if(page===target) render(selection?.component||({3:'fields',4:'pairs',6:'papers'})[page]);
    });
  }
}
function render(keep) {
  visiblePapers.disconnect();
  $('#tip').hidden=true;
  const saved=keep && $('[data-scroll="'+keep+'"]');
  choices=[];
  grids={};
  const need=required[page],available=ready.has(need);
  $('#explore').disabled=!available;
  if(available) {
    const conditions=Object.entries(state);
    filtered=conditions.length?data.papers.filter(p=>conditions.every(([k,v])=>accepts(p,k,v))):data.papers;
    selected=selection?filtered.filter(p=>accepts(p,selection.key,selection.values)):filtered;
    $('#status').textContent=selected.length===1?'1 paper':format(selected.length)+' papers';
  } else {
    $('#status').textContent=failed.has(need)?'Data unavailable':'Loading '+need+'…';
  }
  $('#reset').disabled=!selection&&!Object.keys(state).length;
  $('#visuals').innerHTML=page<2||available?renderers[page]():heading(pages[page][1])+loadingPanel([25,113,1390,608],need);
  if(grids.papers) watchPapers();
  if(!available&&page<2&&failed.has(need)) $('#status').innerHTML='<button data-retry>Retry loading data</button>';
  if(saved) {
    const next=$('[data-scroll="'+keep+'"]');
    if(grids[keep]) loadBatch(next,saved.querySelector('tbody').rows.length-60);
    next.scrollTo(saved.scrollLeft,saved.scrollTop);
  }
}
function showPage() {
  dismiss();
  const hash=location.hash.slice(1);
  const name=hash==='areas'?'research-areas':hash==='trends'?'publication-trends':hash;
  page=Math.max(0,pages.findIndex(([slug])=>slug===name));
  state=filtersByPage[page];
  selection=null;
  $('nav').innerHTML=pages.map(([slug,text,left,width],i)=>`<a href="#${slug}" style="left:${left}px;top:743px;width:${width}px;height:50px" ${page===i?'aria-current="page"':''}>${text}</a>`).join('');
  requestPage();
  render();
  window.scrollTo(0,0);
}
function fit() {
  const mobile=matchMedia('(max-width:760px) and (orientation:portrait)').matches;
  const scale=Math.min(innerWidth/1440,Math.max(240,innerHeight-46)/810);
  $('#frame').style.width=$('.toolbar').style.width=mobile?'':1440*scale+'px';
  $('#frame').style.height=mobile?'':810*scale+'px';
  $('#canvas').style.transform=mobile?'':`scale(${scale})`;
}
document.addEventListener('click',e=>{
  if(e.target.closest('.menu')) return;
  const filter=e.target.closest('[data-filter]');
  const wasOpen=filter?.getAttribute('aria-expanded')==='true';
  dismiss();
  if(filter) { if(!wasOpen) openSlicer(filter); return; }
  const clear=e.target.closest('[data-clear]');
  const header=e.target.closest('[data-grid]');
  const mark=e.target.closest('[data-pick]');
  if(e.target.closest('[data-retry]')) { requestPage(); render(); return; }
  if(clear) {
    delete state[clear.dataset.clear];
    selection=null;
    render();
  } else if(header) {
    const key=page+header.dataset.grid,index=Number(header.dataset.index);
    const order={index,asc:sorting[key].index===index?!sorting[key].asc:true};
    if(header.dataset.grid==='papers'&&index<2) {
      // Ordering by citation count or access needs no titles. Text sorting does.
      $('#status').textContent='Loading paper details for sorting…';
      titlesFor(data.papers).then(()=>{
        if(!header.isConnected) return;
        sorting[key]=order;
        render();
      }).catch(()=>$('#status').textContent='Could not load titles. Click the column to retry.');
      return;
    }
    sorting[key]=order;
    render();
  } else if(mark) selectMark(choices[mark.dataset.pick],e.ctrlKey||e.metaKey);
  else if(selection&&e.target.closest('#canvas')&&!e.target.closest('nav')) {
    selection=null;
    render();
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('dialog[open]')) {
    if($('.menu')) dismiss();
    else {selection=null;render();}
  }
  if(['Enter',' '].includes(e.key)&&e.target.matches('[data-pick]')) {
    e.preventDefault();
    selectMark(choices[e.target.dataset.pick],e.ctrlKey||e.metaKey);
  }
});
document.addEventListener('pointermove',e=>{
  const target=e.target.closest('[data-tip]'), tip=$('#tip');
  tip.hidden=!target||e.pointerType==='touch';
  if(tip.hidden) return;
  tip.textContent=target.dataset.tip;
  tip.style.left=Math.max(0,Math.min(innerWidth-tip.offsetWidth-8,e.clientX+14))+'px';
  tip.style.top=Math.max(0,Math.min(innerHeight-tip.offsetHeight-8,e.clientY+14))+'px';
});
document.documentElement.onpointerleave=()=>$('#tip').hidden=true;
$('#reset').onclick=()=>{
  state=filtersByPage[page]={};
  selection=null;
  $('#query').value='';
  render();
};
$('#explore').onclick=()=>{ search(); $('#papers').showModal(); };
document.querySelectorAll('.close').forEach(button=>button.onclick=()=>button.closest('dialog').close());
let searchGeneration=0, tableGeneration=0;
async function search() {
  const generation=++searchGeneration;
  const message=$('#search-status');
  const query=$('#query').value.trim();
  message.textContent='';
  if(query) {
    document.querySelectorAll('[data-sort]').forEach(button=>button.disabled=true);
    ++tableGeneration;
    $('#results').textContent='';
    $('#count').textContent=$('#range').textContent='';
    $('#next').disabled=$('#prev').disabled=$('#export').disabled=true;
    message.textContent='Searching papers…';
    try {
      await Promise.all([loadPart('sources'),titlesFor(selected)]);
    } catch {
      if(generation===searchGeneration) message.textContent='Unable to search. Edit your search to retry.';
      return;
    }
    if(generation!==searchGeneration) return;
    message.textContent='';
  }
  const needle = $('#query').value.toLowerCase().trim();
  document.querySelectorAll('[data-sort]').forEach(button=>button.disabled=false);
  matches = selected.filter(p=>!needle || p.title.toLowerCase().includes(needle) || p.source.toLowerCase().includes(needle));
  offset=0;
  sortPapers();
}

function sortPapers() {
  matches.sort((a,b)=>(descending?-1:1)*(a[sortBy]-b[sortBy]) || b.citations-a.citations || a.rank-b.rank);
  for (const button of document.querySelectorAll('[data-sort]')) {
    const active = button.dataset.sort===sortBy;
    button.parentElement.setAttribute('aria-sort',active ? (descending?'descending':'ascending') : 'none');
    button.textContent = (button.dataset.sort==='year'?'Year':'Citations')+(active ? (descending?' ↓':' ↑') : ' ↕');
  }
  table();
}

async function table() {
  const generation=++tableGeneration;
  $('#count').textContent=format(matches.length);
  const end=Math.min(offset+pageSize,matches.length);
  $('#range').textContent=matches.length ? `${format(offset+1)}–${format(end)} of ${format(matches.length)}` : '0 results';
  $('#prev').disabled = offset===0;
  $('#next').disabled = end===matches.length;
  $('#export').disabled = !matches.length;
  const visible=matches.slice(offset,end);
  const status=$('#search-status');
  $('#results').textContent='';
  status.textContent='Loading paper details…';
  try {
    await Promise.all([loadPart('sources'),titlesFor(visible)]);
  } catch {
    if(generation===tableGeneration) {
      status.innerHTML='<button>Retry loading paper details</button>';
      status.firstChild.onclick=table;
    }
    return;
  }
  if(generation!==tableGeneration) return;
  status.textContent='';
  $('#results').innerHTML=visible.map(p=>`<tr>
    <td><a href="https://openalex.org/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${escapeHTML(p.title || p.id)} ↗</a>
      <small>${escapeHTML(p.source || 'Source unknown')}</small></td>
    <td>${escapeHTML(p.area)}</td><td>${p.year}</td><td>${format(p.citations)}</td>
    <td><span class="status ${p.access==='Open'?'open':''}">${escapeHTML(p.access)}</span></td>
  </tr>`).join('') || '<tr><td colspan="5">No matching papers. Try another title or source.</td></tr>';
}

async function exportPapers() {
  const records=matches.slice();
  const button=$('#export');
  button.disabled=true;
  button.textContent='Preparing CSV…';
  try {
    await Promise.all([loadPart('sources'),loadPart('countries'),titlesFor(records)]);
  } catch {
    $('#search-status').textContent='Could not prepare the CSV. Try exporting again.';
    return;
  } finally {
    button.textContent='Export CSV';
    button.disabled=!matches.length;
  }
  const keys=['id','title','year','area','field','type','source','sourceType','countries','citations','access'];
  const csvCell = value=>{
    let text = Array.isArray(value) ? value.join(' | ') : String(value ?? '');
    if (/^\s*[=+@-]/.test(text)) text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  const csv=[keys.join(','),...records.map(p=>keys.map(k=>csvCell(p[k])).join(','))].join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8;'}));
  link.download='openalex-papers.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

$('#about').onclick=()=>$('#method').showModal();
$('#query').oninput=search;
$('#export').onclick=exportPapers;
$('#next').onclick=()=>{offset+=pageSize;table();};
$('#prev').onclick=()=>{offset-=pageSize;table();};
for (const button of document.querySelectorAll('[data-sort]')) {
  button.onclick=()=>{
    descending=sortBy===button.dataset.sort ? !descending : true;
    sortBy=button.dataset.sort;
    offset=0;
    sortPapers();
  };
}

window.onhashchange=showPage;
window.onresize=()=>{dismiss();fit();};
fit();
showPage();
