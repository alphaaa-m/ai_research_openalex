'use strict';

// Coordinates are in the 1440 x 810 report canvas, before fit-to-page scaling.
const palette = ['#00777f','#ef992d','#2166b3','#8056aa','#ac3959','#58b9c3'];
const areas = ['AI agents','Computer vision','Deep learning','Explainable AI','LLMs','Machine learning'];
const colorFor = area => palette[areas.indexOf(area)];
const blue = '#2166b3';

function svg(width,height,content) {
  return `<svg viewBox="0 0 ${width} ${height}" style="--min:${Math.min(600,width)}px">${content}</svg>`;
}
function label(x,y,text,anchor='start',style='') {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${style}">${escapeHTML(text)}</text>`;
}
function badge(x,y,text) {
  const w = text.length*7+14;
  return `<rect x="${x-w/2}" y="${y-15}" width="${w}" height="20" rx="4" fill="#e5e9ed"/>`+label(x,y,text,'middle','label');
}
function legend(items,y,component,dimension,small=false) {
  let x=2;
  return items.map(([name,color])=>{
    const width = name.length*(small?5.65:7.3)+21;
    const item = `<g ${pick(component,dimension,name,name)}>
      <rect x="${x}" y="${y-16}" width="${width}" height="22" fill="transparent"/>
      <circle cx="${x+6}" cy="${y-5}" r="5" fill="${color}"/>
      ${label(x+14,y,name,'start',small?'label':'legend')}</g>`;
    x+=width;
    return item;
  }).join('');
}
function axis(maximum,step,left,right,top,bottom,minimum=0,suffix='') {
  const high = Math.max(maximum,step);
  const y = value=>bottom-(value-minimum)/(high-minimum)*(bottom-top);
  let lines='';
  for (let tick=Math.ceil(minimum/step)*step;tick<=high;tick+=step) {
    lines+=`<path class="axis" d="M${left} ${y(tick)}H${right}"/>`+
      label(left-8,y(tick)+4,format(tick)+suffix,'end');
  }
  return {y,lines};
}
function tickSize(n) {
  const scale=10**Math.floor(Math.log10(Math.max(1,n/5)));
  return Math.max(1,[1,2,5,10].find(value=>value*scale>=n/5)*scale);
}
function curve(points) {
  // Horizontal control points keep the smoothed segments inside the data range.
  return points.map(([x,y],i)=>{
    if(!i) return `M${x} ${y}`;
    const [prevX,prevY]=points[i-1];
    const d=(x-prevX)/3;
    const before=points[i-2]?.[1]??prevY;
    const after=points[i+1]?.[1]??y;
    const clamp=v=>Math.max(Math.min(y,prevY),Math.min(Math.max(y,prevY),v));
    const start=clamp(prevY+(y-before)/6);
    const end=clamp(y-(after-prevY)/6);
    return ` C${prevX+d} ${start} ${x-d} ${end} ${x} ${y}`;
  }).join('');
}
function areaChart(rows) {
  const series=byYear(rows);
  if(!series.length) return empty;
  const max=Math.max(...series.map(g=>g.rows.length));
  const {y,lines}=axis(max*1.04,tickSize(max),45,944,39,238);
  const names=areas.filter(name=>rows.some(p=>p.area===name));
  const x=i=>series.length===1?490:78+i*838/(series.length-1);
  let result=legend(names.map(name=>[name,colorFor(name)]),19,'trend','area')+lines;
  const totals=series.map(()=>0);
  for (const name of names) {
    const lower=totals.map((v,i)=>[x(i),y(v)]);
    const groups=series.map(g=>g.rows.filter(p=>p.area===name));
    const upper=groups.map((group,i)=>{
      totals[i]+=group.length;
      return [x(i),y(totals[i])];
    });
    const path=curve(upper);
    const color=colorFor(name);
    result+=`<path d="${path} ${curve(lower.reverse()).replace('M','L')} Z" fill="${color}" fill-opacity=".38"/>
      <path d="${path}" stroke="${color}" stroke-width="3" fill="none"/>`;
  }
  series.forEach(({year,rows},i)=>{
    const w=series.length===1?650:838/(series.length-1);
    const info=names.map(name=>{
      const part=rows.filter(p=>p.area===name);
      return `${name}   ${format(part.length)}`;
    });
    const tip=[year,...info,`Papers   ${format(rows.length)}`,`Citations   ${format(sumCitations(rows))}`,`Open access   ${percent(countOpen(rows),rows.length)}`].join('\n');
    result+=label(x(i),257,year,'middle')+`<g ${pick('trend','year',year,tip)}>
      <rect x="${x(i)-w/2}" y="38" width="${w}" height="205" fill="transparent"/>
      <circle cx="${x(i)}" cy="${y(rows.length)}" r="${series.length===1?6:2}" fill="${colorFor(names.at(-1))}"/></g>`;
  });
  return svg(949,263,result);
}

function columns(items,component,key,width,height,color,isGrowth=false) {
  if(!items.length) return empty;
  const maximum=Math.max(0,...items.map(item=>item.value));
  const minimum=Math.min(0,...items.map(item=>item.value));
  const step=isGrowth && maximum<=100 && maximum>50?50:tickSize(maximum-minimum);
  const start=42;
  const span=(width-start-6)/items.length;
  const {y,lines}=axis(isGrowth&&maximum>70&&maximum<100?100:maximum*1.13,step,start,width-4,16,height-21,minimum*1.13,isGrowth?'%':'');
  const bars=items.map(({name,value,tip},i)=>{
    const x=start+(i+.5)*span;
    const caption=isGrowth ? value.toFixed(1)+'%' : format(value);
    const barWidth=Math.min(span*.5,93);
    return `<g ${pick(component,key,name,tip)}>
      <rect x="${x-span/2}" y="0" width="${span}" height="${height}" fill="transparent"/>
      <rect x="${x-barWidth/2}" y="${Math.min(y(value),y(0))}" width="${barWidth}" height="${Math.max(1,Math.abs(y(value)-y(0)))}" fill="${color}"/>
      ${badge(x,Math.max(15,y(value)-9),caption)}${label(x,height-4,name,'middle')}</g>`;
  }).join('');
  return svg(width,height,lines+bars);
}

function citationLines(rows) {
  const groups=byYear(rows);
  if(!groups.length) return empty;
  const means=groups.map(g=>average(g.rows));
  const medians=groups.map(g=>median(g.rows));
  const max=Math.max(...means,...medians);
  const step=max>100 && max<=125 ? 50 : tickSize(max);
  const {y,lines}=axis(max*1.06,step,42,782,37,191);
  const x=i=>groups.length===1?400:58+700*i/(groups.length-1);
  let result=legend([['Average citations',palette[0]],['Median citations',palette[1]]],18,'lines','statistic',true)+lines;
  [means,medians].forEach((values,k)=>{
    const points=values.map((v,i)=>[x(i),y(v)]);
    result+=`<path d="${curve(points)}" fill="none" stroke="${palette[k]}" stroke-width="4"/>`;
    points.forEach(([cx,cy],i)=>{
      const dy=k===1 ? (cy>163?-13:22) : (cy<55?24:-16);
      result+=`<circle cx="${cx}" cy="${cy}" r="6" fill="${palette[k]}"/>`+badge(cx,cy+dy,values[i].toFixed(1));
    });
  });
  groups.forEach(({year,rows},i)=>{
    const tip=`${year}\nPapers   ${format(rows.length)}\nAverage citations   ${means[i].toFixed(1)}\nMedian citations   ${medians[i].toFixed(1)}`;
    result+=label(x(i),209,year,'middle')+`<rect ${pick('lines','year',year,tip)} x="${x(i)-31}" y="28" width="62" height="170" fill="transparent"/>`;
  });
  return svg(788,213,result);
}

// Lay out descending paper counts as strips, minimizing the worst rectangle aspect ratio.
function treemap(rows) {
  const groups=groupBy(rows,'area');
  if(!groups.length) return empty;
  const width=770,height=174;
  const tiles=groups.map(([name,group])=>({name,group,size:width*height*group.length/rows.length}));
  let x=0,y=0,w=width,h=height,result='';
  let index=0;
  while(index<tiles.length) {
    const vertical=w>=h;
    const edge=Math.min(w,h);
    const strip=[];
    let sum=0,score=Infinity;
    while(index<tiles.length) {
      const tile=tiles[index];
      const next=sum+tile.size;
      // Power BI favors rectangles close to the golden ratio.
      const ideal=edge**2*1.618;
      const ratio=Math.max((strip[0]||tile).size*ideal/next**2,next**2/(tile.size*ideal));
      if(ratio>score) break;
      score=ratio;
      sum=next;
      strip.push(tile);
      index++;
    }
    const span=sum/edge;
    let offset=0;
    for(const {name,group,size} of strip) {
      const length=size/span;
      const left=x+(vertical?0:offset),top=y+(vertical?offset:0);
      const tw=vertical?span:length,th=vertical?length:span;
      const topics=ready.has('topics')?format(new Set(group.flatMap(p=>p.topics)).size):'Loading…';
      const tip=`${name}\nPapers   ${format(group.length)}\nResearch topics   ${topics}\nCitations   ${format(sumCitations(group))}`;
      const chars=Math.floor((tw-9)/8);
      const caption=name.length>chars ? name.slice(0,Math.max(0,chars-1))+'…' : name;
      const count=group.length>=1000 ? Math.round(group.length/1000)+'K':format(group.length);
      result+=`<g ${pick('tree','area',name,tip)}>
        <rect class="split" x="${left}" y="${top}" width="${tw}" height="${th}" fill="${colorFor(name)}"/>
        ${tw>26&&th>20?label(left+5,top+18,caption,'start','legend light'):''}
        ${tw>28&&th>43?label(left+5,top+th-5,count,'start','light'):''}</g>`;
      offset+=length;
    }
    if(vertical) {x+=span;w-=span;}
    else {y+=span;h-=span;}
  }
  return svg(772,203,result+legend(groups.map(([name])=>[name,colorFor(name)]),197,'tree','area'));
}

function donut(rows) {
  if(!rows.length) return empty;
  let result='',start=0;
  const segments=[['Closed',palette[0]],['Open',palette[1]]];
  for(const [name,color] of segments) {
    const subset=rows.filter(p=>p.access===name);
    if(!subset.length) continue;
    const share=subset.length/rows.length;
    const angle=2*Math.PI*(start+share/2);
    const side=Math.sin(angle)>=0?1:-1;
    const cx=200+Math.sin(angle)*92,cy=100-Math.cos(angle)*91;
    const number=subset.length>=1000 ? Math.round(subset.length/1000)+'K':format(subset.length);
    const text=`${number} (${(share*100).toFixed(2)}%)`;
    const tip=`${name}\nPapers   ${format(subset.length)}\nAverage citations   ${average(subset).toFixed(1)}\nMedian citations   ${median(subset).toFixed(1)}`;
    result+=`<g ${pick('donut','access',name,tip)}>
      <circle cx="200" cy="100" r="73" fill="none" stroke="${color}" stroke-width="15" pathLength="100" stroke-dasharray="${Math.max(.01,share*100-.25)} 100" stroke-dashoffset="${-start*100}" transform="rotate(-90 200 100)"/>
      <path d="M${200+Math.sin(angle)*83} ${100-Math.cos(angle)*83} L${cx} ${cy}h${side*10}" stroke="#778da1" fill="none"/>
      ${label(cx+side*14,cy+4,text,side===1?'start':'end')}</g>`;
    start+=share;
  }
  return svg(401,239,result+legend(segments,230,'donut','access'));
}
