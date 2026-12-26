'use strict';

const pages = [
  ['overview','Overview',25,132], ['data-model','Data Model',181,163],
  ['publication-trends','Publication Trends',361,224], ['research-areas','Research Areas',619,224],
  ['collaboration','Collaboration',866,224], ['citations','Citations',1115,134], ['access','Access',1276,138]
];

function box([x,y,w,h],css,html,attrs='') {
  return `<section class="${css}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" ${attrs}>${html}</section>`;
}
function heading(title,width=790,y=15) {
  return box([25,y,width,84],'title',`<p>OPENALEX DATASET    |    2015–2025</p><h1>${title}</h1>`);
}
function metric(rect,label,value,points=35,gold=false) {
  const style='metric'+(gold?' gold':'')+(points===54?' hero':'');
  return box(rect,style,`<strong style="font-size:${points*4/3}px">${value}</strong>${label}`);
}
function plot(rect,title,sub,content) {
  return box(rect,'panel',`<h2>${title}</h2><div class="sub">${sub}</div><div class="plot">${content}</div>`);
}
function overview() {
  return box([25,22,800,202],'cover',`<b>OPENALEX DATASET      |      2015–2025</b>
    <h1>Analysis of<br>Global AI Research Trends</h1>
    <p>Six Research Areas   /   Articles and reviews   /   30 fields</p>`)
    +metric([843,23,572,200],'Distinct Papers','22,096',54)
    +box([25,245,433,259],'note',`<b>Data Collection</b><h2>Source: OpenAlex</h2>
      Three rounds of data collection returned 26,406 results across six research areas. Removing duplicates left 22,096 unique papers.<br>
      <strong>Collected in December 2026   •   OpenAlex</strong>`)
    +box([475,245,455,259],'note',`<b>Dataset Structure</b><h2>Five Connected Tables</h2>
      Each paper has a unique ID that connects it to its publication date, research topics, institutions and collaborating countries.`)
    +box([947,245,468,259],'note',`<b>Research Coverage</b><h2>One paper, many links</h2>
      A paper can cover multiple topics and involve several institutions. The findings represent the selected sample of AI publications.`)
    +metric([25,523,337,177],'Research Topics','2,794')
    +metric([376,523,337,177],'Affiliated Countries','155',35,true)
    +metric([727,523,337,177],'Known Countries','83.3%')
    +metric([1078,523,337,177],'Known Access Status','100.0%',35,true);
}

function modelPage() {
  const cols=[[25,355],[383,206],[592,377],[972,443]];
  const rows=[
    ['Data source','Rows × columns','What each row represents','One-to-many relationships'],
    ['Calendar from Power Query','4,018 × 5','One calendar date','One date can match many papers'],
    ['publications.csv','22,096 × 30','One paper per OpenAlex ID','Paper IDs connect to the tables below'],
    ['publication_topics.csv','66,267 × 5','One topic assigned to a paper','One paper can cover several topics'],
    ['publication_affiliations.csv','45,196 × 5','One institution listed on a paper','A paper can list several institutions'],
    ['country_pairs.csv','12,150 × 4','One pair of countries on a paper','One paper can include several pairs']
  ];
  let html=heading('Data Model and Relationships',1390,12);
  html+=box([25,100,1390,55],'model pipe','OpenAlex API  →  Remove duplicates in Python  →  Export four CSVs  →  Load in Power Query  →  Calculate DAX measures  →  Build charts');
  rows.forEach((row,i)=>row.forEach((text,j)=>{
    const style=i===0?'model top':'model';
    html+=box([cols[j][0],166+i*57,cols[j][1],54],style,j===1&&i>0?`<strong class="counts">${text}</strong>`:text,`data-col="${j}"`);
  }));
  return html+box([25,519,687,207],'explain',`<b>Example from the dataset</b>
    <strong>Lensless computational imaging through deep learning</strong><br>Optica, 15 September 2017<br>
    AI research area &nbsp; | &nbsp; Deep Learning<br>3 topics and 2 institutions in Singapore and the United States<br>
    The report counts this paper and its 786 citations once.`)
    +box([725,519,690,207],'explain',`<b>How filters work</b>Each paper counts once, even if it matches several topics.<br>
      Choose two topics to include papers on either one.<br>If you also select a country, only papers with an institution in that country appear.`);
}

function trendsPage() {
  const comparison=selection?.key==='area'?selected:filtered;
  const yearly=byYear(rowsFor('growth')).map(({year,rows})=>{
    const prior=comparison.filter(p=>p.year===year-1).length;
    return {year,n:rows.length,prior,growth:prior?100*(rows.length-prior)/prior:null};
  });
  const bars=yearly.filter(v=>v.growth!=null).map(v=>({
    name:v.year,value:v.growth,tip:`${v.year}\nAnnual change   ${v.growth.toFixed(1)}%\nPapers in prior year   ${format(v.prior)}\nPapers   ${format(v.n)}`
  }));
  const latest=selection?.key==='year'?Math.max(...selection.values):2025;
  const current=selected.filter(p=>p.year===latest).length;
  const previous=comparison.filter(p=>p.year===latest-1).length;
  const rows=byYear(rowsFor('years')).map(({year,rows})=>{
    const prior=comparison.filter(p=>p.year===year-1).length;
    return [year,rows.length,prior?(rows.length-prior)/prior:null];
  });
  return heading('Publication Trends')
    +slicer([839,18,314,80],'area')+slicer([1167,18,248,80],'type')
    +plot([25,113,973,350],'Papers published each year by research area','Papers, Citations and Open access (%) by Year and AI research area',areaChart(rowsFor('trend')))
    +metric([1014,113,401,121],'Growth in the latest full year',current && previous?percent(current-previous,previous):blank,28,true)
    +grid([1014,248,401,473],'Publications by year','years','year',['Year','Papers','Change (%)'],[74,118,121],rows,{sort:0,percent:2})
    +plot([25,478,973,243],'Annual change in the number of papers (%)','Annual change, Papers in prior year and Papers by Year',columns(bars,'growth','year',949,172,'#b64d06',true));
}

function areasPage() {
  const fields=groupBy(rowsFor('fields'),'field').map(([name,rows])=>[name,rows.length]);
  const records=rowsFor('matrix');
  const years=byYear(records).map(g=>g.year);
  const rows=groupBy(records,'area').map(([area,items])=>[area,...years.map(year=>{
    const count=items.filter(p=>p.year===year).length;
    return count?count/items.length:null;
  })]);
  return heading('AI Research Areas',730)
    +slicer([786,18,279,80],'field')+slicer([1080,18,335,80],'topics')
    +plot([25,112,796,292],'Papers by AI research area','Papers, Research topics and Citations by AI research area',treemap(rowsFor('tree')))
    +grid([836,112,579,292],'Papers by primary academic field','fields','field',['Primary academic field','Papers'],[340,168],fields)
    +grid([25,419,1390,300],'Share of papers published each year within each research area','matrix','area',['AI research area',...years],[210,...years.map(()=>97)],rows,{sort:0,matrix:true});
}

function collaborationPage() {
  const known=selected.filter(p=>p.countries.length>0).length;
  const showInstitutions=ready.has('institutions');
  const pairs=groupBy(rowsFor('pairs'),'pairs').map(([name,rows])=>{
    const tip=`${name}\nPapers   ${format(rows.length)}\nCitations   ${format(sumCitations(rows))}${showInstitutions?'\nInstitutions   '+format(new Set(rows.flatMap(p=>p.institutions)).size):''}`;
    return {name,n:rows.length,tip};
  });
  const bars=pairs.map(({name,n,tip})=>`<button class="pair" ${pick('pairs','pairs',name,tip)}>
    <span>${escapeHTML(name)}</span><i style="width:${280*n/pairs[0].n}px"></i><em>${format(n)}</em></button>`);
  const countries=groupBy(rowsFor('countries'),'countries').filter(([country])=>!state.countries || state.countries.has(country))
    .map(([name,rows])=>[name,rows.length,multiCountry(rows)]);
  const countryFilter=selection?.key==='countries'?selection.values:state.countries;
  const institutions=!showInstitutions?[]:groupBy(rowsFor('institutions'),'institutions',countryFilter)
    .map(([id,rows])=>[data.institutions[id],rows.length,sumCitations(rows),id]);
  return heading('International Collaboration',690)
    +slicer([716,18,163,80],'year')+slicer([891,18,237,80],'area')+slicer([1140,18,275,80],'countries')
    +box([25,113,670,505],'panel',`<h2>Papers by country pair</h2><p class="sub">Papers, Citations and Institutions by Country pair</p><div class="pairs" data-scroll="pairs">${bars.join('')||empty}</div>`)
    +metric([710,113,344,106],'International % (country known)',percent(multiCountry(selected),known),28,true)
    +metric([1068,113,347,106],'Papers with country data',format(known),28)
    +grid([710,233,705,232],'Papers by country of affiliation','countries','countries',['Country','Papers','International papers'],[245,145,174],countries)
    +(!showInstitutions?loadingPanel([710,479,705,242],'institutions'):grid([710,479,705,242],'Papers and citations by institution','institutions','institutions',['Institution','Papers','Citations'],[356,125,130],institutions,{id:3}))
    +box([25,631,670,90],'explain muted','A paper with three countries has three pairs. The country filter keeps all three, even the pair without the selected country.');
}

function paperGrid(access) {
  const items=rowsFor('papers').map(p=>access?[p.title,p.id,p.access,p.citations,p.rank]:[p.title,p.id,p.citations,p.rank]);
  if(access) return grid([718,455,697,267],'Access and citations by paper','papers','rank',['Title','Paper ID','Access','Citations'],[310,133,90,86],items,{sort:3,id:4});
  return grid([851,424,564,297],'Most cited papers','papers','rank',['Title','Paper ID','Citations'],[289,127,86],items,{sort:2,id:3});
}

function citationsPage() {
  const bands=groupBy(rowsFor('bands'),'band').sort(([a],[b])=>a.localeCompare(b)).map(([name,rows])=>({
    name,value:rows.length,tip:`${name}\nPapers   ${format(rows.length)}\nCitations   ${format(sumCitations(rows))}\nCited   ${percent(rows.filter(p=>p.citations>0).length,rows.length)}`
  }));
  return heading('Citations per Paper',660)
    +slicer([704,18,180,80],'year')+slicer([898,18,238,80],'area')+slicer([1150,18,265,80],'type')
    +plot([25,114,843,295],'How many citations did each paper receive?','Papers, Citations and Papers cited at least once (%) by Citations per paper',columns(bands,'bands','band',819,222,blue))
    +metric([884,114,260,140],'Average citations',average(selected)?.toFixed(1)??blank,35,true)
    +metric([1157,114,258,140],'Median citations',median(selected)?.toFixed(1)??blank)
    +box([884,267,531,142],'explain muted','<h3>Why the average can be high</h3>A few highly cited papers can raise the average. Newer papers have had less time to attract citations.')
    +plot([25,424,812,297],'Average and median citations by publication year','Average citations, Median citations and Papers by Year',citationLines(rowsFor('lines')))
    +paperGrid(false);
}

function accessPage() {
  const summarize=(source,key)=>groupBy(rowsFor(source),key).map(([name,rows])=>[name,rows.length,countOpen(rows)/rows.length]);
  // These two cards have explicit NoFilter interactions in the Power BI page.
  const open=countOpen(filtered);
  return heading('Open Access by Source',655)
    +slicer([696,18,172,80],'year')+slicer([882,18,241,80],'area')+slicer([1137,18,278,80],'sourceType')
    +plot([25,112,425,327],'Papers by access status','Papers, Average citations and Median citations by Access',donut(rowsFor('donut')))
    +grid([465,113,514,326],'Papers by source type (blank if unknown)','sourceTypes','sourceType',['Source type','Papers','Open (%)'],[205,134,125],summarize('sourceTypes','sourceType'),{asc:true,percent:2})
    +metric([990,113,424,156],'Open access Percentage',percent(open,filtered.length),32)
    +metric([990,283,206,156],'Total Open Access Papers',format(countOpen(selected)),32,true)
    +metric([1210,283,206,156],'Closed works',format(filtered.length-open),32,true)
    +(!ready.has('sources')?loadingPanel([25,454,678,267],'sources'):grid([25,454,678,267],'Sources with the most papers','sources','source',['Source','Papers','Open (%)'],[365,112,115],summarize('sources','source'),{percent:2}))
    +paperGrid(true);
}
