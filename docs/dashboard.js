'use strict';

const $ = selector => document.querySelector(selector);
const icons = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  lock: 'M5 10h14v11H5zM9 10V7a5 5 0 0 1 10 0M12 14v3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  reset: 'M3 4v6h6M4 10a8.5 8.5 0 1 1 1 7',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
  paper: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',
  github: 'M9 21v-3.5c-3 .7-4-1.3-4-1.3M15 21v-4c0-1-.4-1.5-.9-2 3.2-.4 6-1.4 6-6 0-1.4-.5-2.5-1.4-3.4.2-.9.2-2-.2-3-1.8 0-3.4 1-4.1 1.4a12 12 0 0 0-5 0C8.5 3.4 7 2.6 5.5 2.6c-.5 1.2-.5 2.3-.2 3C4.4 6.5 4 7.6 4 9c0 4.6 2.7 5.6 6 6-.6.6-1 1.2-1 2.5'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const pages = {
  overview: ['Research overview', 'A sample of AI articles and reviews from OpenAlex, 2015–2025.'],
  areas: ['AI research areas', 'Each paper has one reporting area and can have several OpenAlex topics.'],
  collaboration: ['International collaboration', 'Country counts reflect the locations of authors’ institutions.'],
  citations: ['Citations per paper', 'Citations recorded by December 2026, grouped by publication year.'],
  access: ['Open access', 'OpenAlex classifies papers by whether a free copy is available.']
};
const colors = ['#395ee2','#0b9f9b','#8960db','#e78b3c','#438ecf','#d56191'];
const format = value => value == null ? '—' : value.toLocaleString('en-US', {maximumFractionDigits:1});
const percent = (part, total) => total ? (part / total * 100).toFixed(1) + '%' : '—';
const escapeHTML = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const sumCitations = rows => rows.reduce((sum, p) => sum + (p.citations ?? 0), 0);
const countOpen = rows => rows.filter(p => p.access === 'Open').length;
const knownAccess = rows => rows.filter(p => ['Open','Closed'].includes(p.access)).length;
const knownCountry = rows => rows.filter(p => p.countries.length).length;
const multiCountry = rows => rows.filter(p => p.countries.length > 1).length;
const years = Array.from({length:11}, (_, i) => i + 2015);
const filters = $('#filters').elements;
const pageSize = 8;
let data, view, selected, matches, areaColors;
let sortBy = 'citations';
let descending = true;
let offset = 0;
let trend = 'papers';
let visibleYears = [];

function counts(rows, key) {
  const totals = new Map();
  for (const paper of rows) {
    const values = Array.isArray(paper[key]) ? paper[key] : [paper[key]];
    for (const value of values) totals.set(value, (totals.get(value) || 0) + 1);
  }
  return [...totals].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function options(select, values, prompt, labels = {}) {
  select.replaceChildren();
  if (prompt) select.add(new Option(prompt, ''));
  for (const value of values) select.add(new Option(labels[value] || value, value));
}

function configure() {
  const areas = counts(data.papers, 'area').map(([key]) => key);
  areaColors = new Map(areas.map((name, i) => [name, colors[i]]));
  options(filters.from, years);
  options(filters.to, years);
  filters.to.value = years.at(-1);
  options(filters.area, areas, 'All areas');
  options(filters.country, counts(data.papers, 'countries').map(([k])=>k).sort(), 'All countries');
  options(filters.type, ['article','review'], 'All types', {article:'Articles',review:'Reviews'});
  options(filters.access, ['Open','Closed'], 'All statuses');
}

function showPage() {
  if (!data) return;
  const hash = location.hash.slice(1);
  view = Object.hasOwn(pages, hash) ? hash : 'overview';
  $('#heading').textContent = pages[view][0];
  $('#description').textContent = pages[view][1];
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('#extra').replaceChildren();
  if (view === 'areas') {
    extraFilter('field','Primary academic field','All fields');
    extraFilter('topics','OpenAlex topic','All topics',data.topics);
  }
  if (view === 'access') extraFilter('sourceType','Source type','All source types');
  applyFilters();
}

function extraFilter(key, label, prompt, dictionary) {
  const container = document.createElement('label');
  container.textContent = label;
  const select = document.createElement('select');
  select.name = key;
  const list = counts(data.papers,key).map(([k]) => k || '(Unrecorded)');
  list.sort((a,b) => (dictionary?.[a] || a).localeCompare(dictionary?.[b] || b));
  options(select,list,prompt,dictionary);
  container.append(select);
  $('#extra').append(container);
}

function applyFilters() {
  $('#tip').hidden = true;
  const from = +filters.from.value;
  const to = +filters.to.value;
  const controls = [...document.querySelectorAll('main select')];
  for (const input of controls) {
    const initial = {from:'2015',to:'2025'}[input.name] || '';
    input.classList.toggle('active',input.value !== initial);
  }
  const active = controls.filter(el => el.value && el.name !== 'from' && el.name !== 'to');
  selected = data.papers.filter(p => p.year >= from && p.year <= to && active.every(({name,value}) => {
    if (name === 'country') return p.countries.includes(value);
    if (name === 'topics') return p.topics.includes(value);
    return (p[name] || '(Unrecorded)') === value;
  }));
  const groups = years.filter(y => y >= from && y <= to).map(year => ({
    year, rows:selected.filter(p => p.year === year)
  }));
  visibleYears = groups;
  renderMetrics(groups);
  renderCharts(groups);
  search();
}

function spark(series, color, id) {
  if (series.length < 2) return '';
  const max = Math.max(1,...series);
  const path = series.map((v,i) => `${i?'L':'M'}${1+i*96/(series.length-1)},${37-v*33/max}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 42" aria-hidden="true">
    <defs><linearGradient id="s${id}" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="${color}" stop-opacity=".2"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${path} V42 H1 Z" fill="url(#s${id})"/>
    <path d="${path}" stroke="${color}" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>`;
}

function median(sorted) {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}

function renderMetrics(groups) {
  const rows = selected;
  const n = rows.length;
  const total = sumCitations(rows);
  const cited = rows.filter(p => p.citations != null);
  const known = knownCountry(rows);
  const international = multiCountry(rows);
  const open = countOpen(rows);
  const access = knownAccess(rows);
  const papers = ['paper','Papers',format(n),'Distinct publications', r => r.length];
  const citations = ['book','Citations',format(total),`${format(cited.length ? total/cited.length : null)} per paper`, sumCitations];
  const countries = ['globe','Countries',format(counts(rows,'countries').length),`${percent(known,n)} with country data`,r=>counts(r,'countries').length];
  const share = ['lock','Open access',percent(open,access),`${format(open)} open papers`,r=>countOpen(r)/knownAccess(r) || 0];
  let cards = [papers,citations,countries,share];
  if (view === 'areas') cards = [papers,['layers','Topics',format(counts(rows,'topics').length),'On matching papers'],['book','Academic fields',format(counts(rows,'field').filter(([k])=>k).length),'Primary fields'],citations];
  if (view === 'collaboration') cards = [countries,['paper','With country data',format(known),'Papers with affiliations'],['globe','International',percent(international,known),`${format(international)} shared papers`],['layers','Country pairs',format(counts(rows,'pairs').length),'Distinct partnerships']];
  if (view === 'citations') {
    const sorted = cited.map(p=>p.citations).sort((a,b)=>a-b);
    cards = [papers,citations,['layers','Median citations',format(median(sorted)),'Per paper'],['book','Cited papers', percent(sorted.filter(v=>v>0).length,sorted.length),'At least one citation']];
  }
  if (view === 'access') cards = [papers,share,['book','Closed papers',format(access-open),'No open copy recorded'],['layers','Known status',percent(access,n),'Access data coverage']];
  $('#metrics').innerHTML = cards.map(([glyph,label,value,note,metric],i) => `
    <article class="metric" style="--accent:${colors[i]}">
      <div class="metric-label">${icon(glyph)}${label}</div>
      <div class="number">${value}</div><small>${note}</small>
      ${metric && n ? spark(groups.map(g=>metric(g.rows)),colors[i],i) : ''}
    </article>`).join('');
}


function ranking(title, subtitle, entries, interactive=false) {
  const max = Math.max(1,...entries.map(item=>item[1]));
  const bars = entries.map(([label,count,display],i)=>{
    const color = interactive ? areaColors.get(label) : colors[i%colors.length];
    const tag = interactive ? 'button' : 'div';
    const action = interactive ? `data-area="${escapeHTML(label)}"` : '';
    return `<${tag} ${action} class="rank">
      <span>${escapeHTML(label || 'Unrecorded')}<b>${display ?? format(count)}</b></span>
      <span class="track"><i style="width:${100*count/max}%;--accent:${color}"></i></span></${tag}>`;
  });
  return `<article class="panel"><h2>${title}</h2><p>${subtitle}</p>
    <div class="ranking">${bars.join('') || 'No matching records'}</div></article>`;
}

function matrix(groups) {
  const heads = groups.map(g => `<th>${g.year}</th>`).join('');
  const body = counts(selected,'area').map(([area,total])=>{
    const cells = groups.map(g=>{
      const n = g.rows.filter(p=>p.area===area).length;
      const shade = Math.sqrt(n/total);
      return `<td title="${format(n)} of ${format(total)}" style="background:rgba(49,79,199,${shade});color:${shade>.60?'white':'#172952'}">${percent(n,total)}</td>`;
    }).join('');
    return `<tr><td>${escapeHTML(area)}</td>${cells}</tr>`;
  }).join('');
  return `<article class="panel"><h2>Publication timing</h2><p>Each row divides one research area's papers across the selected years.</p>
    <div class="scroll"><table class="matrix"><thead><tr><th>Area</th>${heads}</tr></thead><tbody>${body}</tbody></table></div></article>`;
}

function renderCharts(groups) {
  const charts = $('#charts');
  if (!selected.length) {
    charts.innerHTML = '<div class="panel empty">No papers match these filters. Try a wider year range or reset the filters.</div>';
    return;
  }
  const areas = () => ranking('Research areas','Select a bar to filter papers',counts(selected,'area'),true);
  const pair = (first,second) => `<div class="pair even">${first}${second}</div>`;
  const trends = `<article class="panel"><div class="panel-head"><div>
      <h2>Publication trends</h2><p id="unit"></p></div>
      <div class="toggle"><button data-trend="papers">Papers</button><button data-trend="citations">Citations</button></div>
    </div><div class="plot" id="plot"></div></article>`;
  if (view === 'overview') charts.innerHTML = `<div class="pair">${trends}${areas()}</div>`;
  if (view === 'areas') {
    const fields = counts(selected,'field').slice(0,6);
    charts.innerHTML = pair(areas(),ranking('Primary academic fields','Top fields by paper count', fields))+matrix(groups);
  }
  if (view === 'collaboration') {
    const countries = counts(selected,'countries').slice(0,8);
    const pairs = counts(selected,'pairs').slice(0,8);
    const institutions = counts(selected,'institutions').slice(0,6).map(([id,n])=>[data.institutions[id],n]);
    charts.innerHTML = pair(ranking('Countries','Papers with an affiliated institution',countries),
      ranking('Country partnerships','All country pairs on matching papers',pairs))
      +ranking('Institutions','Top institutions by distinct papers',institutions);
  }
  if (view === 'citations') {
    const brackets = [['0',0,0],['1–4',1,4],['5–9',5,9],['10–24',10,24],['25–99',25,99],['100+',100,Infinity]];
    const bands = brackets.map(([label,min,max])=>[label,selected.filter(p=>p.citations!=null && p.citations>=min && p.citations<=max).length]);
    const averages = counts(selected,'area').map(([area])=>{
      const rows = selected.filter(p=>p.area===area && p.citations!=null);
      const average = rows.length ? sumCitations(rows)/rows.length : 0;
      const middle = median(rows.map(p=>p.citations).sort((a,b)=>a-b));
      return [area,average,`${format(average)} / ${format(middle)}`];
    }).sort((a,b)=>b[1]-a[1]);
    charts.innerHTML = pair(ranking('Citation distribution','Papers in each citation range',bands),
      ranking('Citations by area','Average / median per paper · bar length shows the average',averages));
  }
  if (view === 'access') {
    const sources = counts(selected,'source').filter(([name])=>name).slice(0,6);
    const byType = counts(selected,'sourceType').map(([name,n])=>{
      const group = selected.filter(p=>p.sourceType===name);
      return [name,n,`${format(n)} · ${percent(countOpen(group),knownAccess(group))} open`];
    });
    charts.innerHTML = pair(ranking('Source types','Paper count and open share by outlet type',byType),
      ranking('Publication sources','Top named sources by paper count',sources));
  }
  if (view==='overview') {
    const draw = ()=>drawPlot(groups);
    charts.querySelectorAll('[data-trend]').forEach(button=>button.onclick=()=>{
      trend=button.dataset.trend;
      draw();
    });
    draw();
  }
}

function drawPlot(groups) {
  const plot = $('#plot');
  const width = plot.clientWidth;
  const height = plot.clientHeight;
  const points = groups.map(g=>trend==='papers' ? g.rows.length : sumCitations(g.rows));
  const maximum = Math.max(...points,1);
  const unit = 10**Math.floor(Math.log10(maximum/4));
  const step = Math.max(1,Math.ceil(maximum/4/unit)*unit);
  const x = i => groups.length===1 ? width/2 : 46+(width-68)*i/(groups.length-1);
  const y = value => height-32-(height-48)*value/(step*4);
  $('#unit').textContent = trend==='papers' ? 'Papers by publication year' : 'Total citations by publication year';
  document.querySelectorAll('[data-trend]').forEach(b=>{
    b.classList.toggle('chosen',b.dataset.trend===trend);
    b.setAttribute('aria-pressed',b.dataset.trend===trend);
  });
  const grid = Array.from({length:5},(_,i)=>{
    const value = step*i;
    const label = value>=1000 ? format(value/1000)+'k' : value;
    return `<text x="35" y="${y(value)+4}" text-anchor="end">${label}</text>
      <path d="M44 ${y(value)} H${width-16}" stroke="#e2e8f1" stroke-dasharray="4 4"/>`;
  }).join('');
  const line = points.map((v,i)=>`${i?'L':'M'}${x(i)},${y(v)}`).join(' ');
  const stride = Math.max(1,Math.ceil(groups.length*38/(width-50)));
  const labels = [];
  const dots = groups.map((g,i)=>{
    const prev=points[i-1];
    const growth = prev && points[i] && trend==='papers' ? `\n${percent(points[i]-prev,prev)} vs ${g.year-1}` : '';
    const note = `${g.year}\n${format(points[i])} ${trend}${growth}`;
    if (i===0 || (groups.length-1-i)%stride===0 && i>=stride) {
      labels.push(`<text x="${x(i)}" y="${height-6}" text-anchor="middle">${g.year}</text>`);
    }
    const left = i ? (x(i-1)+x(i))/2 : 40;
    const right = i===groups.length-1 ? width-2 : (x(i)+x(i+1))/2;
    return `<circle cx="${x(i)}" cy="${y(points[i])}" r="4" fill="#395ee2" stroke="white" stroke-width="2"/>
      <g class="hit" tabindex="0" role="img" aria-label="${note}">
        <rect x="${left}" width="${right-left}" height="${y(0)}" fill="transparent"/>
        <line x1="${x(i)}" x2="${x(i)}" y1="${y(points[i])}" y2="${y(0)}" stroke="#395ee2" stroke-dasharray="4 3"/>
        <circle cx="${x(i)}" cy="${y(points[i])}" r="6" fill="#395ee2" stroke="white" stroke-width="2"/>
      </g>`;
  }).join('');
  plot.innerHTML = `<svg width="100%" height="100%" aria-label="${trend} by publication year">
    <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#4268ed" stop-opacity=".28"/>
      <stop offset="1" stop-color="#4268ed" stop-opacity=".025"/></linearGradient></defs>
    ${grid}<path d="${line} V${y(0)} H${x(0)} Z" fill="url(#fade)"/>
    <path d="${line}" stroke="#395ee2" stroke-width="3" stroke-linejoin="round" fill="none"/>
    ${labels.join('')}${dots}</svg>`;
  const tip=$('#tip');
  for (const hit of plot.querySelectorAll('.hit')) {
    const show = ()=>{
      const bounds=hit.querySelector('circle').getBoundingClientRect();
      tip.textContent=hit.getAttribute('aria-label');
      tip.hidden=false;
      tip.style.left=Math.max(4,Math.min(innerWidth-tip.offsetWidth-5,bounds.left-tip.offsetWidth/2))+'px';
      tip.style.top=Math.max(4,bounds.top-tip.offsetHeight-6)+'px';
    };
    hit.onpointerenter=hit.onfocus=show;
    hit.onpointerleave=hit.onblur=()=>tip.hidden=true;
  }
}


function search() {
  const needle = $('#query').value.toLowerCase().trim();
  matches = selected.filter(p=>!needle || p.title.toLowerCase().includes(needle) || p.source.toLowerCase().includes(needle));
  offset=0;
  sortPapers();
}

function sortPapers() {
  matches.sort((a,b)=>(descending?-1:1)*(a[sortBy]-b[sortBy]) || b.citations-a.citations || a.id.localeCompare(b.id));
  for (const button of document.querySelectorAll('[data-sort]')) {
    const active = button.dataset.sort===sortBy;
    button.parentElement.setAttribute('aria-sort',active ? (descending?'descending':'ascending') : 'none');
    button.textContent = (button.dataset.sort==='year'?'Year':'Citations')+(active ? (descending?' ↓':' ↑') : ' ↕');
  }
  table();
}

function table() {
  $('#count').textContent=format(matches.length);
  const end=Math.min(offset+pageSize,matches.length);
  $('#range').textContent=matches.length ? `${format(offset+1)}–${format(end)} of ${format(matches.length)}` : '0 results';
  $('#prev').disabled = offset===0;
  $('#next').disabled = end===matches.length;
  $('#export').disabled = !matches.length;
  $('#results').innerHTML=matches.slice(offset,end).map(p=>`<tr>
    <td><a href="https://openalex.org/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${escapeHTML(p.title || p.id)} ↗</a>
      <small>${escapeHTML(p.source || 'Source unknown')}</small></td>
    <td>${escapeHTML(p.area)}</td><td>${p.year}</td><td>${format(p.citations)}</td>
    <td><span class="status ${p.access==='Open'?'open':''}">${escapeHTML(p.access)}</span></td>
  </tr>`).join('') || '<tr><td colspan="5">No matching papers. Try another title or source.</td></tr>';
}

function exportPapers() {
  const keys=['id','title','year','area','field','type','source','sourceType','countries','citations','access'];
  const csvCell = value=>{
    let text = Array.isArray(value) ? value.join(' | ') : String(value ?? '');
    if (/^\s*[=+@-]/.test(text)) text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  const csv=[keys.join(','),...matches.map(p=>keys.map(k=>csvCell(p[k])).join(','))].join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8;'}));
  link.download='openalex-papers.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

$('#about').onclick=()=>$('#method').showModal();
$('.close').onclick=()=>$('#method').close();
$('#reset').disabled=true;
async function start() {
  const response=await fetch('./research.json.gz');
  if (!response.ok) throw new Error('Data request failed');
  const bytes=new Uint8Array(await response.arrayBuffer());
  const stream=new Blob([bytes]).stream();
  const json=bytes[0]===31 && bytes[1]===139 ? stream.pipeThrough(new DecompressionStream('gzip')) : stream;
  data=await new Response(json).json();
  configure();
  $('#dashboard').hidden=false;
  showPage();
  $('#status').hidden=true;
  $('#reset').disabled=false;
  $('#reset').onclick=()=>{
    $('#filters').reset();
    filters.to.value=years.at(-1);
    $('#query').value='';
    trend='papers';
    sortBy='citations';
    descending=true;
    showPage();
  };
  $('#filters').onchange=event=>{
    if (+filters.from.value > +filters.to.value) {
      if (event.target===filters.from) filters.to.value=filters.from.value;
      else filters.from.value=filters.to.value;
    }
    applyFilters();
  };
  $('#extra').onchange=applyFilters;
  $('#charts').onclick=event=>{
    const bar=event.target.closest('[data-area]');
    if (!bar) return;
    filters.area.value=filters.area.value===bar.dataset.area?'':bar.dataset.area;
    applyFilters();
  };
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
  let resizeTimer;
  window.onresize=()=>{
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{
      if ($('#plot')) drawPlot(visibleYears);
    },150);
  };
}
start().catch(error=>{
  console.error(error);
  $('#dashboard').hidden=true;
  $('#status').hidden=false;
  $('#status').textContent='Could not load the data. Open the hosted site in a current browser and refresh the page.';
});
