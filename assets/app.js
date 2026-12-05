"use strict";
const civicFootprints=new Set(Object.entries(D.civic).flatMap(([id,site])=>
 site.blocks?.map(block=>block.osmId)??(site.ring?[id]:[])));
const el=id=>document.getElementById(id);
const canvas=el("map"), ctx=canvas.getContext("2d"), groups=["Природа","Транспорт","Застройка","Наследие"];
const needle=document.querySelector(".compass .needle");
const active=new Set(groups), labels=["Без классификации","Поля и сады","Луга и зелень","Городская застройка","Промзона","Лес","Парк","Вода"];
const colors=["#d5d1a6","#c9bd82","#b8c88c","#d9c5a4","#bba99c","#86a075","#a0b77d","#74aaaa"];
const hexWidth=250, stepY=hexWidth*Math.sqrt(3)/2, R=hexWidth/Math.sqrt(3);
const state={x:0,y:0,s:0,fit:0,w:0,h:0,selected:null,place:null,expanded:false,drawQueued:false};
let atlas3d=null,mapIn3d=false;
const font="Georgia, 'Times New Roman', serif", btn=document.createElement.bind(document,"button");
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const dom=(tag,text,cls)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(cls)a.className=cls;return a};
const mobile=()=>matchMedia("(max-width:760px)").matches;
function panel(show){document.body.classList.toggle("panel",show);el("menu").setAttribute("aria-expanded",String(show))}
el("menu").onclick=()=>panel(!document.body.classList.contains("panel"));
el("closePanel").onclick=()=>{panel(false);el("menu").focus()};
el("about").onclick=()=>el("sources").showModal();
el("dismiss").onclick=()=>el("sources").close();
function sourceUrl(p){
 if(/^[wnr]\d+$/.test(p.id))return "https://www.openstreetmap.org/"+({w:"way",n:"node",r:"relation"})[p.id[0]]+"/"+p.id.slice(1);
 return "https://www.openstreetmap.org/?mlat="+(D.north-p.y/D.my).toFixed(6)+"&mlon="+(D.west+p.x/D.mx).toFixed(6)+"#map=17/"+(D.north-p.y/D.my).toFixed(6)+"/"+(D.west+p.x/D.mx).toFixed(6)
}
function link(title,url){const a=dom("a",title);a.href=url;a.target="_blank";a.rel="noopener";return a}
function hexAt(x,y){
  const r=y/stepY,q=x/250-r/2,c=-q-r;
  let a=Math.round(q),b=Math.round(r);const d=Math.round(c);
  const da=Math.abs(a-q),db=Math.abs(b-r),dc=Math.abs(d-c);
  if(da>db&&da>dc)a=-b-d;else if(db>dc)b=-a-d;
  return a+","+b;
}
function hexCenter(key){const [q,r]=key.split(",").map(Number);return [250*(q+r/2),r*stepY]}
function ringPath(c,x,y){for(let i=0;i<6;i++){const a=(60*i-90)*Math.PI/180;const u=x+R*Math.cos(a),v=y+R*Math.sin(a);if(i)c.lineTo(u,v);else c.moveTo(u,v)}c.closePath()}
function xy(x,y){
 if(mapIn3d)return atlas3d.project(x,y)||[NaN,NaN];
 const u=(x-state.x)*state.s,v=(y-state.y)*state.s;
 return engravedOrientation()?[state.w/2-v,state.h/2+u]:[state.w/2+u,state.h/2+v];
}
function world(x,y){
 if(mapIn3d)return atlas3d.ground(x,y);
 const u=(x-state.w/2)/state.s,v=(y-state.h/2)/state.s;
 return engravedOrientation()?[state.x+v,state.y-u]:[state.x+u,state.y+v];
}
function hash(a,b=0){let v=Math.imul(a+374761393,668265263)^Math.imul(b+1274126177,374761393);v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967296}
function poly(c,p,color,stroke){c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fillStyle=color;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=.65;c.stroke()}}
function line(c,p,col,w){c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
function tree(c,x,y,s,pine){
  c.save();c.translate(x,y);c.scale(s,s);poly(c,[-6,1,1,-2,8,1,1,4],"#626e4255");c.fillStyle="#66523a";c.fillRect(-.8,-5,1.7,6);
  if(pine){poly(c,[-5,-2,0,-13,5,-2,0,0],"#486747");poly(c,[-5,-2,0,-13,0,0],"#71915c");poly(c,[-3.8,-6,0,-14,3.4,-6,0,-4],"#587c4e");poly(c,[-3.8,-6,0,-14,-.3,-5],"#91a872")}
  else{poly(c,[-5,-3,-6,-7,-3,-11,1,-13,5,-10,6,-6,3,-3,0,-2],"#476c4d");poly(c,[-5,-5,-5,-8,-2,-11,1,-12,3,-10,2,-7,-1,-5],"#809855");poly(c,[-4,-8,-2,-10,.5,-11,-.5,-9],"#b3b778")}
  c.restore()
}
function cottage(c,x,y,s,roof="#a66143"){c.save();c.translate(x,y);c.scale(s,s);
  poly(c,[-7,0,-1,-3,7,-1,9,1,1,4],"#796d4850");poly(c,[-5,-4,0,-2,0,2,-5,0],"#dccb9e");poly(c,[0,-2,6,-5,6,-1,0,2],"#bda478");
  poly(c,[-7,-4,-3,-9,3,-7,0,-2],roof);poly(c,[0,-2,3,-7,7,-5],"#754d37");c.fillStyle="#5b5946";c.fillRect(2,-2,1.3,2);c.restore()}
function sprite(c,kind,x,y,s){
  c.save();c.translate(x,y);c.scale(s,s);c.lineJoin="round";c.lineCap="round";
  if(kind.startsWith("wonder-"))drawWonder(c,kind.slice(7));
  else if(kind==="park"){tree(c,-7,3,.85,false);tree(c,3,1,1.15,false);tree(c,7,4,.76,true)}
  else if(kind==="house"){cottage(c,-4,1,1,"#a46347");cottage(c,4,5,1.1)}
  else if(kind==="bridge"){line(c,[-13,4,10,-3],"#4e574d",3);line(c,[-13,3,10,-4],"#d6c69c",1.4);for(const n of [-5,4]){line(c,[n,4-n*.27,n,-8-n*.27],"#6c6150",2);line(c,[n,-8-n*.27,n-7,2-(n-7)*.27],"#7f7053",.9);line(c,[n,-8-n*.27,n+6,2-(n+6)*.27],"#7f7053",.9)}}
  else if(kind==="train"){cottage(c,-6,1,1.3,"#526f62");cottage(c,4,-1,1.3,"#526f62");poly(c,[-3,-5,0,-10,4,-8,5,-3,1,-2],"#a88750");line(c,[-12,5,11,-1],"#626254",1.4);line(c,[-12,7,11,1],"#626254",1)}
  else if(kind==="tracks"){
    for(const n of [-8,-4,0,4,8])line(c,[n-2,3-n*.38,n+2,7-n*.38],"#97714e",1.8);
    for(const n of [1,5])line(c,[-12,n+4.5,12,n-4.5],"#4f594f",1.4);
  }
  else if(kind==="stadium"||kind==="rink"){
    const field=kind==="stadium";
    c.beginPath();c.ellipse(0,0,12,7,-.23,0,Math.PI*2);c.fillStyle=field?"#6e8a61":"#7d9fba";c.fill();
    c.strokeStyle=field?"#685644":"#526b78";c.lineWidth=1.5;c.stroke();
    line(c,[-1.5,-5,1.5,5],"#f3ebcd",.85);
    c.beginPath();c.arc(0,0,2.6,0,Math.PI*2);c.stroke();
  }
  else if(kind==="food"){poly(c,[-9,1,0,5,9,1,7,-4,-7,-4],"#9d6f3e");poly(c,[-8,-4,-4,-10,5,-10,9,-4,0,-2],"#cf9b51");for(const x of [-4,0,4])line(c,[x,-9,x+1,-6],"#f0d48f",.9)}
  else if(kind==="tower"||kind==="monument"){poly(c,[-6,3,0,0,6,2,1,5],"#8b825c");poly(c,[-3,1,-3,-10,1,-12,3,-11,3,1,0,3],"#a38051");poly(c,[-3,-10,-4,-12,0,-17,4,-13,3,-10,0,-9],"#526d58");line(c,[0,-17,0,-19],"#504f3b",1)}
  else if(kind==="quay"){line(c,[-11,5,10,-3],"#557e7a",3);line(c,[-10,2,11,-6],"#b78d59",3);for(const n of [-7,2,8])line(c,[n,-n*.38,n,-4-n*.38],"#5f6950",1.4)}
  else if(kind==="museum"){cottage(c,0,1,1.55,"#73856b");for(const n of [-4,-1,2])line(c,[n,-4,n,0],"#f2e6bd",1.3)}
  else{poly(c,[-10,2,-1,-2,11,2,1,6],"#7a775849");poly(c,[-8,-5,-1,-2,-1,4,-8,1],"#e7dfbb");poly(c,[-1,-2,8,-6,8,0,-1,4],"#c5ba8c");poly(c,[-9,-5,0,-9,9,-6,-1,-2],"#697e66");
    for(const [dx,dy,k] of [[-5,-5,.7],[5,-6,.78],[0,-7,1.06]]){c.save();c.translate(dx,dy);c.scale(k,k);poly(c,[-2,1,-2,-4,2,-5,2,0],"#ece2ba");poly(c,[-3,-4,-3,-6,-1,-8,0,-10,1,-8,3,-6,3,-4,0,-3],"#a88743");line(c,[0,-9,0,-12],"#665d43",.7);line(c,[-1,-11,1,-11],"#665d43",.6);c.restore()}line(c,[2,1,2,-1],"#6d705a",1.2)}
  c.restore()
}
function mini(kind){const box=dom("span",undefined,"mini"),c=dom("canvas");c.width=68;c.height=64;const g=c.getContext("2d");g.scale(2,2);sprite(g,kind,17,21,.99);box.append(c);return box}
const areaKinds=new Set(D.terrain.slice(1));
function geometry(data,area){
  const path=new Path2D();let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  for(const ring of area?data:[data]){path.moveTo(ring[0],ring[1]);for(let i=0;i<ring.length;i+=2){const x=ring[i],y=ring[i+1];l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);if(i)path.lineTo(x,y)}if(area)path.closePath()}
  return {path,l,t,r,b}
}
const shapes={};
for(const [kind,fs] of Object.entries(D.features))shapes[kind]=fs.map(f=>geometry(f,areaKinds.has(kind)));
const styledHouseId=492740206;
const styledHouseRoof=(()=>{
 const flat=D.features.building[D.houses.findIndex(row=>row[0]===styledHouseId)];
 const eaves=[];
 for(let i=0;i<flat.length-2;i+=2)eaves.push([flat[i],flat[i+1],0]);
 const cx=eaves.reduce((sum,p)=>sum+p[0],0)/eaves.length;
 const cy=eaves.reduce((sum,p)=>sum+p[1],0)/eaves.length;
 const tier=(scale,height)=>eaves.map(([x,y])=>[cx+(x-cx)*scale,cy+(y-cy)*scale,height]);
 const rim=tier(.46,2.45),crown=tier(.34,2.65),peak=[cx,cy,3.85];
 const teal=["#376e6b","#50908a","#294f52","#427d79"];
 const copper=["#bd783f","#e4aa61","#995931","#cc8b49"];
 const faces=[];
 for(let i=0;i<eaves.length;i++){
   const j=(i+1)%eaves.length;
   faces.push({ring:[eaves[i],eaves[j],rim[j],rim[i]],color:teal[i]},
     {ring:[rim[i],rim[j],crown[j],crown[i]],color:"#e7c383"},
     {ring:[crown[i],crown[j],peak],color:copper[i]});
 }
 return faces;
})();
function paintStyledRoof(ctx){
 for(const {ring,color} of styledHouseRoof){
   ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(ring[0][0],ring[0][1]);
   for(let i=1;i<ring.length;i++)ctx.lineTo(ring[i][0],ring[i][1]);
   ctx.closePath();ctx.fill();
 }
}
const outline=geometry(D.boundary,true).path;
const tiles=Object.entries(D.cells).map(([id,data],idx)=>{const [x,y]=hexCenter(id);const path=new Path2D();ringPath(path,x,y);return {id,x,y,data,idx,path}});
const grid=new Path2D();for(const t of tiles)grid.addPath(t.path);
const placeAt=new Map();for(const p of D.poi){const id=hexAt(p.x,p.y);if(!placeAt.has(id))placeAt.set(id,[]);placeAt.get(id).push(p)}
function resize(){const rect=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
 const was=state.fit;state.w=rect.width;state.h=rect.height;state.dpr=dpr;canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr);
 state.fit=Math.min((state.w-38)/9100,(state.h-64)/11600);
 if(was)state.s=state.s*state.fit/was;else reset(false);
 redraw()}
function reset(update=true){state.x=(42.032-west())*D.mx;state.y=(D.north-55.574)*D.my;state.s=state.fit;state.place=null;state.selected=null;selectedHouse=null;if(update){atlas3d?.resetView();endTour();app.picking=null;updateCard();renderList();redraw();panel(false)}}
function west(){return D.west}
function limitCamera(){state.x=clamp(state.x,0,D.W);state.y=clamp(state.y,0,D.H)}
function zoom(f,px=state.w/2,py=state.h/2){
 const [x,y]=world(px,py);
 state.s=clamp(state.s*f,state.fit*.82,Math.max(1.5,state.fit*18,mapIn3d?atlas3d.zoomLimit():0));
 if(mapIn3d)atlas3d.updateCamera();
 const [u,v]=world(px,py);state.x+=x-u;state.y+=y-v;
 limitCamera();redraw()
}
function redraw(){if(!state.drawQueued){state.drawQueued=true;requestAnimationFrame(()=>{state.drawQueued=false;draw()})}}
let hitMarkers=[];
function draw(){
 if(mapIn3d){
   ctx.setTransform(state.dpr,0,0,state.dpr,0,0);ctx.clearRect(0,0,state.w,state.h);
   atlas3d.draw(selectedHouse,active.has(groups[0]),active.has(groups[1]),active.has(groups[2]));
   if(app.tab==="walk")drawElevatedWalk();
   drawAnnotations(atlas3d.isVisible);
   return;
 }
 const {s,w,h,dpr}=state,turned=engravedOrientation();
 const [x0,y0]=world(0,0),[x1,y1]=world(w,h);
 const left=Math.min(x0,x1),right=Math.max(x0,x1),top=Math.min(y0,y1),bottom=Math.max(y0,y1);
 needle.style.rotate=turned?"90deg":"";
 const nat=active.has(groups[0]),transport=active.has(groups[1]),town=active.has(groups[2]);
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle="#e4dfc6";ctx.fillRect(0,0,w,h);
 // Engraved diagonal hatch marks the paper beyond the edge of the survey.
 ctx.strokeStyle="#d1cbb1";ctx.lineWidth=.6;ctx.beginPath();for(let i=-h;i<w;i+=9){ctx.moveTo(i,0);ctx.lineTo(i+h,h)}ctx.stroke();
 ctx.save();ctx.translate(w/2,h/2);if(turned)ctx.rotate(Math.PI/2);
 ctx.scale(s,s);ctx.translate(-state.x,-state.y);ctx.beginPath();ctx.rect(0,0,D.W,D.H);ctx.clip();
 ctx.fillStyle=colors[0];ctx.fillRect(0,0,D.W,D.H);
 function batch(kind,color,width=0){ctx.fillStyle=color;ctx.strokeStyle=color;ctx.lineWidth=width||1;for(const a of shapes[kind]||[]){if(a.r<left||a.l>right||a.b<top||a.t>bottom)continue;if(width)ctx.stroke(a.path);else ctx.fill(a.path,"evenodd")}}
 for(let i=1;i<8;i++){const k=D.terrain[i];if((i===3||i===4)?town:nat)batch(k,colors[i])}
 const visible=tiles.filter(t=>t.x>=left-150&&t.x<=right+150&&t.y>=top-150&&t.y<=bottom+150);
 ctx.lineJoin="round";ctx.lineCap="round";
 drawLens(ctx,visible);
 for(const t of visible){if(app.lens!=="base")continue;const v=hash(t.idx,23);ctx.fillStyle=v>.52?"rgba(255,248,203,"+((v-.5)*.25)+")":"rgba(62,74,42,"+((.5-v)*.14)+")";ctx.fill(t.path);
   const k=t.data[0],b=t.data[1];
   if(nat&&k===7){const u=t.x+(v-.5)*90,y=t.y+40*(hash(t.idx,34)-.5);line(ctx,[u-23,y,u-8,y+3,u+8,y+3,u+22,y],"#d9e8cc77",Math.min(4,1.0/s))}
   if(nat&&(k===5||k===6)){for(let j=0;j<4;j++){const x=t.x+(hash(t.idx,j+1)-.5)*150,y=t.y+(hash(t.idx,j+12)-.5)*135;tree(ctx,x,y,4.1+hash(t.idx,j+34)*2.6,j%3!==0)}}
   if(town&&s<.15&&b>2&&k!==7){for(let j=0;j<Math.min(4,Math.ceil(b/7));j++)cottage(ctx,t.x+(hash(t.idx,j+42)-.5)*150,t.y+(hash(t.idx,j+53)-.5)*105,4.8+v*1.6,k===4?"#7e7e74":j%2?"#b37750":"#995e43")}
 }
 if(nat){batch("stream","#729e98",Math.max(3,.6/s));batch("river","#709e9d",Math.max(3,.6/s))}
 if(town&&s>=.14&&app.lens==="base"){batch("building","#a58a6d");if(s>.5)batch("building","#756951",.7/s);paintStyledRoof(ctx)}
 if(transport){
   if(s>.14)batch("path","#baa982",Math.max(2,.65/s));
   batch("street","#a38e6f",Math.max(5,1.25/s));batch("street","#f3e3b7",Math.max(3,.8/s));
   batch("main","#a78459",Math.max(11,2.5/s));batch("main","#f7dca1",Math.max(7,1.45/s));
   batch("rail","#535f58",Math.max(6,1.25/s));ctx.setLineDash([7/s,4/s]);batch("rail","#d8d2b5",.56/s);ctx.setLineDash([]);
   batch("bridgeRoad","#727766",Math.max(5,1.6/s));batch("bridgeRoad","#e8d4a4",Math.max(3,.85/s));
   batch("bridgeRail","#4e5b55",Math.max(6,1.7/s));
 }
 ctx.strokeStyle="rgba(56,75,54,.20)";ctx.lineWidth=clamp(.42/s,1,12);ctx.stroke(grid);
 ctx.strokeStyle="#526443";ctx.lineWidth=1.15/s;ctx.setLineDash([4/s,3/s]);ctx.stroke(outline);ctx.setLineDash([]);
 drawHistoricPlan(ctx);
 if(state.selected){const [x,y]=hexCenter(state.selected);ctx.beginPath();ringPath(ctx,x,y);ctx.fillStyle="#ffdb5960";ctx.fill();ctx.strokeStyle="#614a23";ctx.lineWidth=2/s;ctx.stroke()}
 if(selectedHouse&&town){ctx.fillStyle="#dca246";ctx.fill(selectedHouse.shape.path,"evenodd");ctx.strokeStyle="#653b24";ctx.lineWidth=2/s;ctx.stroke(selectedHouse.shape.path)}
 drawStudyLines(ctx);
 ctx.restore();
 drawAnnotations(shape=>shape.r>=left&&shape.l<=right&&shape.b>=top&&shape.t<=bottom);
 drawShubinPins(ctx);
}
function drawAnnotations(visible){
 const {s,w,h}=state,nat=active.has(groups[0]);
 // Place emblems stay legible in screen space. Nearby ones separate on zoom.
 const models=mapIn3d?atlas3d.modelBounds:null;
 const protectedBoxes=models?[...models.values()]:[];
 hitMarkers=[];hitPlaceLabels=[];const boxes=[...protectedBoxes];
 function overlaps(a,b){return a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]}
 const coveredByModel=box=>protectedBoxes.some(bounds=>overlaps(bounds,box));
 function titleAt(x,y,title,size,col,italic=false){ctx.font=(italic?"italic ":"600 ")+size+"px "+font;ctx.textAlign="center";ctx.lineWidth=3;ctx.strokeStyle="#e7e2bd";ctx.strokeText(title,x,y);ctx.fillStyle=col;ctx.fillText(title,x,y)}
 const overview=s<state.fit*1.9;
 const banks=mapIn3d&&atlas3d.bankSection();
 drawStudyPins();
 if(overview){const [x,y]=xy((42.010-D.west)*D.mx,(D.north-55.578)*D.my);titleAt(x,y,"г.Муром",clamp(w/30,17,29),"#364837");boxes.push([x-67,y-26,x+67,y+3])}
 if(nat){const [x,y]=xy(9764,7867);if(Number.isFinite(x)){ctx.save();ctx.translate(x,y);ctx.rotate(mapIn3d?0:1.175-(engravedOrientation()?Math.PI/2:0));titleAt(0,0,"Ока",18,"#386d75",true);ctx.restore()}}
 if(banks){
   for(const point of banks){
     const projected=atlas3d.project(point.x,point.y,.8);
     if(!projected)continue;
     const [x,y]=projected;
     if(x<14||x>w-14||y<48||y>h-18)continue;
     const label=point.label+" · "+point.meters+" м",fontSize=mobile()?12:14;
     ctx.font="600 "+fontSize+"px "+font;
     const half=ctx.measureText(label).width/2+6,px=clamp(x,half+9,w-half-9),py=y-31;
     ctx.save();
     line(ctx,[x,y,px,py+5],"#eee7ce",2);
     ctx.beginPath();ctx.arc(x,y,3.1,0,Math.PI*2);ctx.fillStyle="#263a2e";ctx.fill();
     ctx.restore();
     titleAt(px,py,label,fontSize,"#263a2e");
     boxes.push([px-half,py-15,px+half,py+3]);
   }
 }
 const priority=["w227006129","w492650824","w432811525","w24419098","n250901766","n1268429168","w163053573","r8379148","w931328654"];
 const ordered=[...D.poi].sort((a,b)=>{function rank(p){return p.id===state.place?.id?-2:priority.includes(p.id)?priority.indexOf(p.id):99}return rank(a)-rank(b)});
 if(models&&!shubinState.open){
   const labelBoxes=[...models.entries()].filter(([id])=>D.civic[id]?.kind!=="industry").map(([,box])=>box);
   for(const p of ordered){
     if(!p.label3d||!active.has(p.group)||(app.tab==="places"&&!matchesPlaceCategory(p)&&p!==state.place))continue;
     const bounds=models.get(p.id);
     const selected=p===state.place;
     if(overview&&!bounds&&!selected)continue;
     const [anchorX,anchorY]=bounds?[(bounds[0]+bounds[2])/2,bounds[1]-9]:xy(p.x,p.y);
     if(!Number.isFinite(anchorX)||anchorX<0||anchorX>w||anchorY<0||anchorY>h)continue;
     const size=mobile()?11:13;
     ctx.font="600 "+size+"px "+font;
     const half=ctx.measureText(p.label3d).width/2+6;
     const defaultY=anchorY-(bounds?0:26);
     const candidates=[[anchorX,defaultY],[anchorX,defaultY-19],[anchorX,defaultY-39],
       [anchorX,defaultY-60],[anchorX+half,defaultY-24],[anchorX-half,defaultY-24]];
     if(selected)candidates.push([anchorX,defaultY-84],[anchorX,defaultY+21],[anchorX,defaultY+43]);
     const labelOptions=candidates.map(([x,y])=>{
       x=clamp(x,half+5,w-half-5);y=clamp(y,21,h-12);
       return {x,y,box:[x-half,y-size-2,x+half,y+4]};
     });
     const label=labelOptions.find(({box})=>!labelBoxes.some(b=>overlaps(b,box)))??(selected?labelOptions.at(-1):null);
     if(!label)continue;
     titleAt(label.x,label.y,p.label3d,size,"#263a2e");
     boxes.push(label.box);labelBoxes.push(label.box);hitPlaceLabels.push({p,box:label.box});
   }
 }
 for(const p of shubinState.open||mapIn3d&&atlas3d.civicDetail()?[]:ordered){
   if(models&&(p.label3d||D.civic[p.id]?.markerFree||models.has(p.id)||models.has(templeForPlace(p)?.osmId)))continue;
   if(p.previewOf&&p!==state.place)continue;
   if(p.id==="p-oksky-lookout"&&p!==state.place&&(app.tab!=="places"||matchesPlaceCategory(byId.get(p.sharedMarker))))continue;
   if(banks&&p!==state.place&&(p.x<banks[0].x-560||p.x>banks[1].x+100||Math.abs(p.y-banks[0].y)>850))continue;
   if((app.tab==="houses"&&!overview)||!active.has(p.group)||(app.tab==="places"&&!matchesPlaceCategory(p)&&p!==state.place))continue;const [x,y]=xy(p.x,p.y);if(!Number.isFinite(x)||x<12||y<15||x>w-12||y>h-15)continue;
   const selected=p.id===state.place?.id, m=overview?1.1:1.25;
   const rated=p.rating&&(selected||placeTheme==="food"&&app.tab==="places");
   if(coveredByModel([x-17,y-25,x+17,y+(rated?16:8)])||
     hitMarkers.some(m=>Math.hypot(m.x-x,m.y-y)<(overview?27:21))||
     boxes.some(b=>overlaps(b,[x-10,y-17,x+10,y+2])))continue;
   ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.ellipse(0,1,13*m,5*m,-.05,0,2*Math.PI);ctx.fillStyle=selected?"#e3bf65":"#f4e9bdde";ctx.fill();sprite(ctx,placeIcon(p),0,0,m);ctx.restore();
   hitMarkers.push({p,x,y});
   if(rated){
     const stars=ratingStars(p),badgeWidth=3+9*stars.length;
     ctx.fillStyle="#fff4d2";ctx.fillRect(x-badgeWidth/2,y+4,badgeWidth,11);
     ctx.font="10px system-ui";ctx.fillStyle="#825019";ctx.textAlign="center";ctx.textBaseline="middle";
     ctx.fillText(stars,x,y+9.5);
     boxes.push([x-badgeWidth/2,y+4,x+badgeWidth/2,y+15]);
   }
   const short=({"w227006129":"Троицкий монастырь","w492650824":"Муром-1","w24419098":"Ж/д мост","w432811525":"Муромский мост"})[p.id]||p.title;
   ctx.font="600 "+(overview?11:12)+"px "+font;const tw=ctx.measureText(short).width,ty=y+(rated?28:16),box=[x-tw/2-2,ty-11,x+tw/2+2,ty+2];
   if(!coveredByModel(box)&&(selected||(!boxes.some(b=>overlaps(b,box))&&(!overview||priority.indexOf(p.id)>=0)))){
     titleAt(x,ty,short,overview?11:12,"#304132");boxes.push(box)
   }
 }
 for(const {x,y} of hitMarkers)boxes.push([x-13,y-20,x+13,y+7]);
 drawStreetLabels(ctx,mapIn3d?(x,y)=>atlas3d.project(x,y):xy,visible,w,h,boxes);
 if(app.tab==="walk"&&!app.tour)drawWalkMarkers();
 const meters=[1,2,5,10,20,50,100,250,500,1000,2000,5000].reduce((a,b)=>Math.abs(b*s-70)<Math.abs(a*s-70)?b:a);
 el("bar").style.width=(meters*s)+"px";el("scaleText").textContent=meters>=1000?(meters/1000)+" км":meters+" м";
 el("maplabel").textContent=selectedHouse?.display||state.place?.title||(overview?"Обзор города":state.selected?"Выбранная ячейка":"Городской план");
}
function renderLayers(){el("layers").replaceChildren();for(const g of groups){const b=btn();b.className="switch";b.textContent=g;b.setAttribute("aria-label",g);b.setAttribute("aria-pressed",String(active.has(g)));b.onclick=()=>{if(active.has(g))active.delete(g);else active.add(g);b.setAttribute("aria-pressed",String(active.has(g)));if(state.place&&!active.has(state.place.group))state.place=null;updateCard();renderList();redraw()};el("layers").append(b)}}
function entry(p){const b=btn();b.className="entry";const t=dom("span");t.append(dom("b",p.title),dom("small",p.address||placeThemes[themesOf(p)[0]]));if(p.rating)t.append(dom("strong",ratingStars(p),"ratingStars"));b.append(mini(placeIcon(p)),t,dom("i","›"));b.onclick=()=>go(p);
 b.onpointerenter=()=>{if(!mobile())showPlacePreview(p,...xy(p.x,p.y))};b.onpointerleave=hidePlacePreview;
 b.onfocus=()=>{if(!mobile())showPlacePreview(p,...xy(p.x,p.y))};b.onblur=hidePlacePreview;return b}
function norm(t){return t.toLowerCase().replaceAll("ё","е").replace(/[^а-яa-z0-9]/g,"")}
function renderList(){const q=el("query").value.trim(),all=D.poi.filter(p=>active.has(p.group)&&matchesPlaceCategory(p)&&matchesPlaceQuery(p,q));const shortlist=["w163053573","w227006129","w492650824","w432811525"];
 const filtered=placeTheme!=="all",list=!q&&!state.expanded&&!filtered?all.filter(p=>shortlist.includes(p.id)):all;
 const host=el("placeList");host.replaceChildren();el("total").textContent=String(all.length).padStart(2,"0");
 if(!q&&!filtered&&state.expanded){
   for(const [key,label] of Object.entries(placeThemes)){
     const group=list.filter(p=>themesOf(p)[0]===key);
     if(group.length)host.append(dom("h3",label,"catalogTheme"),...group.map(entry));
   }
 }else host.append(...list.map(entry));
 if(!all.length)el("placeList").append(dom("p","Совпадений нет. Проверьте запрос, категорию и слои.","key"));
 const more=el("showAll");more.hidden=!!q||filtered||all.length===list.length&&!state.expanded;more.textContent=state.expanded?"Свернуть список":"Все достопримечательности ("+all.length+")";
}
function go(p,keepView=false){hidePlacePreview();if(app.picking!==null){assignSlot(app.picking,hexAt(p.x,p.y),p.title);return}closeShubin();state.place=p;state.selected=hexAt(p.x,p.y);
 if(!keepView){
   state.x=p.x;state.y=p.y;state.s=Math.max(state.fit*4,.32);
   const temple=mapIn3d&&templeForPlace(p);
   if(temple)frameTemple(temple);
 }
 updateCard();redraw();if(mobile())panel(false);el("announcement").textContent=p.title
}
function placeDescription(host,p){
 host.append(dom("p",p.desc));
 if(p.dating)host.append(dom("p","Датировка: "+p.dating,"key"));
 if(!p.sources?.length)return;
 const details=dom("details"),list=dom("ul");
 details.className="placeSources";
 for(const source of p.sources){
   const item=dom("li"),url=source.match(/https?:\/\/[^\s]+/);
   if(url)item.append(source.slice(0,url.index),link(url[0],url[0]),source.slice(url.index+url[0].length));
   else item.textContent=source;
   list.append(item);
 }
 details.append(dom("summary","Источники"),list);host.append(details);
}
function updateCard(){const host=el("card");host.replaceChildren();syncPanels();if(!state.selected||host.hidden)return;
 const id=state.selected,cell=D.cells[id];if(!cell)return;const [x,y]=hexCenter(id),lat=D.north-y/D.my,lon=D.west+x/D.mx,p=state.place;
 const back=btn();back.className="back";back.textContent="‹ К достопримечательностям";back.onclick=()=>{state.selected=null;state.place=null;updateCard();renderList();redraw()};host.append(back);
 host.append(dom("div",p?themesOf(p).map(theme=>placeThemes[theme]).join(" · "):"Ячейка "+id,"over"),dom("h2",p?p.title:"Участок карты"));
 if(p?.address)host.append(dom("p",p.address,"placeAddress"));
 if(p){placeAlbum(host,p);placeRating(host,p)}
 const temple=p&&templeForPlace(p);
 if(temple)host.append(action("Рассмотреть храм в 3D",()=>showTempleView(temple)));
 const enclosure=p&&monasteryWallsByPlace.get(p.id);
 if(enclosure)host.append(action("Рассмотреть ограду в 3D",()=>showWallView(p,enclosure)));
 const civic=p&&D.civic[p.id];
 if(civic)host.append(action("Рассмотреть в 3D",()=>showCivicView(p)));
 if(p?.alternateScene){
   const alternate=byId.get(p.alternateScene);
   host.append(action(alternate.previewOf?"Показать историческую танцплощадку":"Вернуться к колесу обозрения",()=>{go(alternate);showCivicView(alternate)}));
 }
 if(p?.id===D.river3d.pontoon.id)host.append(action("Рассмотреть в 3D",showDockView));
 if(civic?.plaque){
   const details=dom("details");
   details.append(dom("summary","Текст памятной таблички"),dom("p",civic.plaque.join(" ")));
   host.append(details);
 }
 if(p)appendShubinLinks(host,p.id);
 if(p){placeDescription(host,p);if(wonders[p.id])wonderStory(host,p);if(p.source)host.append(link("Источник о месте ↗",p.source),dom("br"));host.append(link("Объект в OpenStreetMap ↗",sourceUrl(p)))}
 if(p?.visitNote)host.append(dom("p",p.visitNote,"key"));
 if(p?.coreNote){const details=dom("details");details.append(dom("summary","Краткая справка"),dom("p",p.coreNote.text),link("Источник справки ↗",p.coreNote.source));host.append(details)}
 if(p?.sharedMarker)host.append(action(byId.get(p.sharedMarker).title,()=>{go(byId.get(p.sharedMarker));if(mobile())panel(true)}));
 if(p?.ensemble){const parent=byId.get(p.ensemble);host.append(action("В составе ансамбля: "+parent.title,()=>go(parent)))}
 if(p){const buildings=D.poi.filter(place=>place.ensemble===p.id);if(buildings.length)host.append(dom("h3","В составе ансамбля"),...buildings.map(entry))}
 if(p)appendVisitInfo(host,p);
 const house=p&&housesById.get(p.id);
 if(house)host.append(action("Карточка здания",()=>showHouse(house,true)));
 host.append(dom("h3","В ячейке"));const chips=dom("div");for(const i of cell[3])if(i)chips.append(dom("span",labels[i],"chip"));host.append(chips);
 host.append(metricGrid(cell));
 const compare=action("Сравнить эту ячейку",()=>startComparisonHere(id,p?.title));
 compare.id="compareHere";host.append(compare);
 if(cell[2].length)host.append(dom("p",cell[2].map(i=>D.names[i]).join(" · ")));
 const local=(placeAt.get(id)||[]).filter(q=>q.id!==p?.id&&active.has(q.group));
 for(const q of local)host.append(entry(q));
 if(!chips.children.length&&!cell[1]&&!cell[2].length&&!local.length&&!p)host.append(dom("p","В выборке нет описанных объектов для этой ячейки."));
 host.append(dom("p",lat.toFixed(5)+"° с. ш. · "+lon.toFixed(5)+"° в. д.","coord"),link("Центр ячейки на OSM ↗","https://www.openstreetmap.org/#map=17/"+lat.toFixed(5)+"/"+lon.toFixed(5)));
}
let hitPlaceLabels=[],previewPlace=null,hoverFrame=0;
function markerAt(px,py){
 return hitPlaceLabels.find(({box})=>px>=box[0]&&px<=box[2]&&py>=box[1]&&py<=box[3])?.p||
   hitMarkers.find(m=>Math.hypot(m.x-px,m.y-6-py)<13)?.p;
}
function modelPlace(model){return model?.place||byId.get(model?.house?.osmId)}
function hidePlacePreview(){
 if(hoverFrame)cancelAnimationFrame(hoverFrame);
 hoverFrame=0;previewPlace=null;el("placePreview").hidden=true;canvas.style.cursor="";
}
function showPlacePreview(place,x,y){
 const box=el("placePreview");
 if(previewPlace!==place){
   previewPlace=place;box.replaceChildren(dom("strong",place.title));
   if(place.address)box.append(dom("small",place.address));
   if(place.desc)box.append(dom("p",place.desc));
 }
 box.hidden=false;
 let left=Number.isFinite(x)&&x>=0&&x<=state.w?x+13:10;
 const top=Number.isFinite(y)&&y>=0&&y<=state.h?y-box.offsetHeight-13:113;
 const bounds=mapIn3d?atlas3d.modelBounds.get(place.id):null;
 if(bounds&&bounds[2]+box.offsetWidth+18<=state.w)left=bounds[2]+10;
 else if(bounds&&bounds[0]>=box.offsetWidth+18)left=bounds[0]-box.offsetWidth-10;
 box.style.left=clamp(left,8,state.w-box.offsetWidth-8)+"px";
 box.style.top=clamp(top,8,state.h-box.offsetHeight-8)+"px";
}
function previewAt(px,py){
 const place=markerAt(px,py)||(mapIn3d?modelPlace(atlas3d.pickModel(px,py)):null);
 if(!place){hidePlacePreview();return}
 showPlacePreview(place,px,py);canvas.style.cursor="pointer";
}
function selectAt(px,py){hidePlacePreview();if(shubinState.open){pickShubinPin(px,py);return}
 if(app.tab==="walk"&&!app.tour&&pickWalkMarker(px,py))return;
 if(app.tab==="walk"){
   const place=markerAt(px,py)||(mapIn3d?modelPlace(atlas3d.pickModel(px,py)):null);
   if(place){setTab("places",false);go(place,true);if(mobile())panel(true)}
   return;
 }
 if(app.tab==="events"){setTab("places",false)}if(app.picking!==null){const [x,y]=world(px,py),key=hexAt(x,y);
 if(x>=0&&x<=D.W&&y>=0&&y<=D.H&&D.cells[key])assignSlot(app.picking,key);return}
 if(app.tab==="explorer"){const key=hexAt(...world(px,py));if(D.cells[key])findArea(key);return}
 if(app.tab==="compare")return;
 const model=mapIn3d&&atlas3d.pickModel(px,py);
 if(app.tab==="houses"){if(model?.house)showHouse(model.house);else selectHouseAt(px,py);return}
 if(model?.place){go(model.place,true);if(mobile())panel(true);return}
 const place=markerAt(px,py);if(place){go(place);if(mobile())panel(true);return}
 if(model?.house){showHouse(model.house);return}
 if(app.lens==="base"&&selectHouseAt(px,py))return;
 const [x,y]=world(px,py),id=hexAt(x,y);if(x<0||x>D.W||y<0||y>D.H||!D.cells[id])return;state.place=null;state.selected=id;updateCard();redraw();if(mobile())panel(true);el("announcement").textContent="Выбрана ячейка "+id}
el("query").oninput=renderList;el("showAll").onclick=()=>{state.expanded=!state.expanded;renderList()};
el("plus").onclick=()=>zoom(1.55);el("minus").onclick=()=>zoom(1/1.55);el("home").onclick=()=>reset();
canvas.addEventListener("wheel",e=>{e.preventDefault();hidePlacePreview();zoom(Math.exp(clamp(-e.deltaY*.002,-.7,.7)),e.offsetX,e.offsetY)},{passive:false});
const fingers=new Map();let moved=false,origin=null;
function point(e){const b=canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
let turnDrag=false;
canvas.onpointerdown=e=>{hidePlacePreview();canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,point(e));if(fingers.size===1){moved=false;origin=point(e);turnDrag=e.button===2||e.shiftKey}else moved=true};
canvas.oncontextmenu=e=>{if(mapIn3d)e.preventDefault()};
canvas.onpointerleave=hidePlacePreview;
canvas.onpointermove=e=>{if(!fingers.has(e.pointerId)){
 if(e.pointerType==="mouse"&&!shubinState.open&&["places","walk"].includes(app.tab)&&!hoverFrame){
   const [x,y]=point(e);hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;previewAt(x,y)});
 }
 return;
 }const prev=fingers.get(e.pointerId),next=point(e);
 if(fingers.size===2){const other=[...fingers.entries()].find(([id])=>id!==e.pointerId)[1],a=Math.hypot(prev[0]-other[0],prev[1]-other[1]),b=Math.hypot(next[0]-other[0],next[1]-other[1]);if(a&&b)zoom(b/a,(other[0]+next[0])/2,(other[1]+next[1])/2)}
 else {if(Math.hypot(next[0]-origin[0],next[1]-origin[1])>4)moved=true;if(moved){
   if(mapIn3d&&turnDrag)atlas3d.rotate((next[0]-prev[0])*.009,(prev[1]-next[1])*.006);
   else panMap(prev,next)
   redraw()
 }}
 fingers.set(e.pointerId,next)};
canvas.onpointerup=e=>{if(!fingers.has(e.pointerId))return;fingers.delete(e.pointerId);if(!moved&&e.button===0)selectAt(...point(e))};
canvas.onpointercancel=e=>{fingers.delete(e.pointerId);moved=true};
canvas.onkeydown=e=>{const middle=[state.w/2,state.h/2],[x,y]=middle;switch(e.key){
 case "ArrowRight":panMap([x+65,y],middle);break;case "ArrowLeft":panMap([x-65,y],middle);break;
 case "ArrowUp":panMap([x,y-65],middle);break;case "ArrowDown":panMap([x,y+65],middle);break;
 case "+":case "=":zoom(1.5);break;case "-":zoom(1/1.5);break;
 case "Enter":selectAt(...middle);break;case "Home":reset();break;default:return}
 e.preventDefault();redraw()
};
const museum="https://museum-murom.ru/";
const wonders={
 w163053573:{art:"garden",date:"1852",text:"На Кремлёвской горе устроили городской бульвар с двумя липовыми аллеями и деревянной беседкой. Князь Трубецкой передал его городу. Сегодня отсюда видны Ока и пойма за рекой.",credit:"Муромский историко-художественный музей",url:museum+"scientific-work/materialy-konferencij-muzeya/konferenciya-uvarovskie-chteniya/uvarovskie-chteniya-x/glushhenko-smirnov-kremlevskaya-gora-v-gorodskom-prostranstve-muroma"},
 w227006129:{art:"domes",date:"1643",text:"Каменный Троицкий храм строили в 1642 и 1643 годах. При нём основали женский монастырь. На карте хорошо видно его соседство с Благовещенской обителью.",credit:"Муромская епархия",url:"https://meparhiya.ru/eparh/31/35"},
 w374689896:{art:"waterTower",date:"1863–1864",text:"Башню возвели для городского водопровода по проекту инженера Егора Ержемского. Название сохранило память о городском голове Алексее Ермакове.",credit:"Муромский историко-художественный музей",url:museum+"projects/virtual-history/vodonapornaya-bashnya"},
 w492650824:{art:"terminal",date:"1912",text:"Вокзал построили для Московско-Казанской железной дороги. На плане перед зданием открывается Привокзальная площадь, а с другой стороны тянутся станционные пути.",credit:"Муромский историко-художественный музей",url:museum+"projects/virtual-history/vokzal"},
 w432811525:{art:"cable",date:"2009",text:"Вантовый мост через Оку открыли 1 октября 2009 года. Севернее проходит ещё одна вантовая переправа, по которой реку пересекает трасса М-12.",credit:"Министерство транспорта России",url:"https://mintrans.gov.ru/press-center/photo-gallery/985"}
};
const tours={
 history:{title:"Краевед",subtitle:"От монастырской площади к Оке",stops:[
 ["w227006129","Найдите соседний Благовещенский монастырь. Два ансамбля можно рассмотреть на одном плане площади."],
 ["w122430563","Сравните положение двух монастырей и проследите, как улицы вокруг них выходят к центру города."],
 ["w374689896","Ермаковская башня отмечает историю городского водопровода. Отсюда перенесёмся к реке, откуда город получал воду."],
 ["w163053573","Окский парк занимает высокий левый берег. Переключите вид карты на рельеф и откройте профиль берегов."],
 ["w36483977","Набережная идёт у подножия склона. Сравните её высоту с парком и посмотрите, как через русло меняется поверхность поймы."]]},
 rail:{title:"Путеец",subtitle:"Вокзал и три переправы",stops:[
 ["w492650824","С одной стороны вокзала видна площадь, с другой расходятся пути. Проследите железную дорогу на восток к Оке."],
 ["w24419098","Здесь железнодорожная линия пересекает Оку. Посмотрите, как ориентированы пути относительно русла."],
 ["w432811525","Эта автомобильная переправа находится севернее железнодорожной. Виден другой подход к реке и изгиб Оки."],
 ["w931328654","Мост трассы М-12 проходит рядом с Муромским. Отдалите карту на один шаг, чтобы увидеть обе линии и их подходы."]]}
};
const app={tab:"places",lens:"base",slots:[null,null],picking:null,tour:null,stop:0,showProfile:false,compareNote:"",compareOrigin:null};
const tabTitles={places:"Достопримечательности",houses:"Здания",walk:"Прогулки",events:"Афиша",explorer:"Исследовать"};
const metrics=[
 {key:"buildings",title:"Здания",col:1,unit:"",limits:[0,5,15,40],swatches:["#e9e5cf","#dbc79d","#c79d6c","#ab754c","#825039"]},
 {key:"green",title:"Зелень",col:4,unit:"%",limits:[0,25,50,75],swatches:["#e8e4cb","#d5dfaa","#afc58c","#7f9f6f","#4e795d"]},
 {key:"water",title:"Вода",col:5,unit:"%",limits:[0,25,50,75],swatches:["#ebe6ce","#d1e0ca","#9cc8bf","#6eaaa9","#427e8d"]},
 {key:"height",title:"Высота",col:6,unit:" м"}
];
const elevationImage=new Image();elevationImage.onload=redraw;elevationImage.src=D.relief.image;
function action(label,click){const b=btn();b.className="studyButton";b.textContent=label;b.onclick=click;return b}
function placeIcon(p){return wonders[p.id]?"wonder-"+wonders[p.id].art:p.icon}
function setTab(tab,openPanel=true){
 hidePlacePreview();
 if(tab==="walk"&&app.tour){endTour();state.place=null;state.selected=null}
 if(tab!=="places")closeShubin();
 if(tab!==app.tab){endTour();app.picking=null;app.compareNote="";state.place=null;state.selected=null;selectedHouse=null}
 if(tab!=="compare")app.compareOrigin=null;
 app.tab=tab;
 if(tab==="compare"&&mapIn3d)setMapMode(false);
 if(tab==="houses"&&app.lens!=="base")setLens("base");
 if(tab==="walk"){visit.index=null;fitWalk()}
 if(tab==="explorer")setLens(survey.metric);
 syncWalkHash(tab);updateCard();renderList();redraw();if(openPanel&&mobile())panel(true)
}
function syncPanels(){
 const details=!!state.selected&&app.tab==="places";
 el("directory").hidden=app.tab!=="places"||details;el("card").hidden=!details;
 el("explorer").hidden=["places","houses"].includes(app.tab)||details;
 syncHouses();
 for(const b of el("tabs").children)b.setAttribute("aria-pressed",String(b.dataset.tab===app.tab));
 if(!el("explorer").hidden)renderExplorer();
 renderMapAction()
}
function renderExplorer(){const node=el("explorer");node.replaceChildren();
 if(app.tab==="walk"){renderWalk(node);return}
 if(app.tab==="events"){renderEvents(node);return}
 if(app.tab==="explorer"){renderAreaExplorer(node);return}
 if(app.tab==="compare")renderComparison(node);
}
function ensureGroup(p){if(!active.has(p.group)){active.add(p.group);renderLayers();renderList()}}
function metricGrid(cell){const grid=dom("dl",undefined,"metricGrid");for(const m of metrics){const item=dom("div");item.append(dom("dt",m.title),dom("dd",String(cell[m.col])+m.unit));grid.append(item)}return grid}
function wonderStory(host,p){
 const w=wonders[p.id],plate=dom("div",undefined,"wonderPlate"),c=dom("canvas");
 c.width=152;c.height=84;const g=c.getContext("2d");sprite(g,placeIcon(p),75,58,4);c.setAttribute("aria-hidden","true");plate.append(c,dom("span",w.date));host.append(plate,dom("p",w.text),link(w.credit+" ↗",w.url),dom("br"))
}
function drawWonder(c,name){
 const ink="#655641",white="#e9debd",roof="#637c71",gold="#b78a45";
 if(name==="garden"){tree(c,-9,3,.85,false);tree(c,9,2,.78,false);poly(c,[-7,3,1,6,8,3,1,1],"#ae9d73");for(const x of [-5,0,5])line(c,[x,2,x,-5],white,1.8);poly(c,[-8,-5,0,-12,8,-5,0,-3],roof,ink);line(c,[0,-12,0,-14],ink,.9)}
 if(name==="domes"){
 poly(c,[-11,0,0,5,11,0,10,-6,0,-8,-10,-5],white,ink);poly(c,[-11,-5,-1,-9,11,-6,0,-2],roof);
 for(const [x,y,s] of [[-7,-6,.62],[6,-6,.68],[-3,-8,.72],[3,-8,.72],[0,-7,1.15]]){
 c.save();c.translate(x,y);c.scale(s,s);poly(c,[-2,2,-2,-4,2,-4,2,1],white,ink);poly(c,[-3,-4,-3,-6,-1,-8,0,-10,1,-8,3,-6,3,-4,0,-3],gold,ink);line(c,[0,-9,0,-12],ink,.65);line(c,[-1,-11,1,-11],ink,.6);c.restore()}line(c,[-3,1,-3,-1],"#787765",1.1)}
 if(name==="waterTower"){
 poly(c,[-7,3,1,5,7,2,6,0,-5,-1],"#9f9478");poly(c,[-5,1,-4,-14,3,-15,5,0,0,3],"#b47751",ink);
 for(const y of [-4,-10,-15])line(c,[-5,y,0,y+1,4,y-1],white,1.5);poly(c,[-5,-15,-5,-18,-3,-19,-1,-18,1,-20,3,-18,5,-19,4,-15,0,-14],roof,ink);
 c.fillStyle=white;c.beginPath();c.arc(-.6,-7.3,1.6,0,2*Math.PI);c.fill();line(c,[-.7,-8.3,-.7,-7.3,.1,-7.1],ink,.6)}
 if(name==="terminal"){
 poly(c,[-13,0,-1,5,13,0,12,-5,0,-9,-12,-5],"#d7bd8b",ink);poly(c,[-14,-5,-3,-10,12,-7,13,-5,-1,-1],roof,ink);
 for(const x of [-9,0,8]){const y=x===0?1:-1;poly(c,[x-3,y,x-3,y-6,x,y-10,x+3,y-6,x+3,y],white,ink);poly(c,[x-4,y-6,x,y-11,x+4,y-6,x+3,y-5,x,y-8,x-3,y-5],roof);line(c,[x,y-1,x,y-4],ink,1.1)}
 line(c,[-14,5,13,2],"#857959",1)}
 if(name==="cable"){
 line(c,[-16,5,15,-3],"#696c62",3);line(c,[-16,4,15,-4],"#ecdbac",1.4);
 for(const x of [-9,0,9]){const y=2-x*.26;line(c,[x,y+2,x,y-13],"#6c6d64",1.7);for(const d of [3,6]){line(c,[x,y-12,x-d,y+.26*d],white,.9);line(c,[x,y-12,x+d,y-.26*d],white,.9)}}
 }
}
function drawLens(c,visible){
 if(app.lens==="base")return;
 if(app.lens==="height"){if(elevationImage.complete&&elevationImage.naturalWidth)c.drawImage(elevationImage,0,0,D.W,D.H);return}
 const m=atlasMetric(app.lens);
 for(const t of visible){const value=metricValue(m,t.id,t.data);let i=m.limits.findIndex(v=>value<=v);if(i<0)i=4;c.fillStyle=m.swatches[i];c.fill(t.path)}
}
function setLens(key){
 if(key!=="base"&&mapIn3d)setMapMode(false);
 app.lens=key;app.showProfile=key==="height";el("lens").value=key;const host=el("lensKey");host.replaceChildren();host.hidden=key==="base";redraw();if(host.hidden)return;
 if(key==="height"){
 host.append(dom("b","Высота поверхности, м"),dom("div",undefined,"heightRamp"));
 const range=dom("div",undefined,"range");range.append(dom("span","65"),dom("span","100"),dom("span","145"),dom("span","180"));host.append(range,action("Профиль берегов",openProfile));return
 }
 const m=atlasMetric(key);host.append(dom("b",m.legend||(key==="buildings"?"Контуры зданий в ячейке":"Доля площади ячейки, %")));
 const blocks=dom("div",undefined,"bins"),ranges=m.ranges||(key==="buildings"?["0","1–5","6–15","16–40","41+"] : ["0","1–25","26–50","51–75","76–100"]);
 for(let i=0;i<5;i++){const col=dom("span",ranges[i]);col.style.setProperty("--tone",m.swatches[i]);blocks.append(col)}host.append(blocks)
}
function slotName(key){return (placeAt.get(key)||[])[0]?.title||"Ячейка "+key}
function assignSlot(i,key,title){
 if(app.slots[1-i]?.key===key){app.compareNote="Эта ячейка уже выбрана. Укажите другую.";el("announcement").textContent=app.compareNote;syncPanels();return}
 app.slots[i]={key,title:title||slotName(key)};app.picking=null;app.compareNote="";updateCard();fitSlots();if(mobile())panel(true)
}
function fitSlots(){
 const pp=app.slots.filter(Boolean).map(a=>hexCenter(a.key));if(!pp.length)return;
 const xs=pp.map(p=>p[0]),ys=pp.map(p=>p[1]),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
 state.x=(l+r)/2;state.y=(t+b)/2;state.s=clamp(Math.min((state.w-70)/(r-l+500),(state.h-125)/(b-t+500)),state.fit*.82,.47);redraw()
}
function startComparisonHere(key,title){
 app.compareOrigin={selected:key,place:state.place,x:state.x,y:state.y,s:state.s,in3d:mapIn3d};
 app.slots=[{key,title:title||slotName(key)},null];
 setTab("compare");
 el("explorer").querySelector("h2").focus({preventScroll:true});
}
function returnFromComparison(){
 const {in3d,...origin}=app.compareOrigin;
 setTab("places");
 Object.assign(state,origin);
 if(in3d)setMapMode(true);
 updateCard();redraw();
 el("compareHere").focus({preventScroll:true});
}
function beginPick(i){app.compareNote="";app.picking=i;syncPanels();panel(false);canvas.focus();redraw()}
function renderComparison(host){
 const title=dom("h2","Сравнение ячеек");title.tabIndex=-1;
 host.append(action("‹ К исходной карточке",returnFromComparison),title);
 const mark=["А","Б"];
 for(let i=0;i<2;i++){
 const field=dom("div",undefined,"placeField"),label=dom("label",mark[i]+" · Место"),select=dom("select");label.htmlFor="slot"+i;select.id=label.htmlFor;
 const slot=app.slots[i];select.add(new Option(slot?.title||"Выберите ориентир",""));
 for(const p of D.poi)select.add(new Option(p.title,p.id));
 select.onchange=()=>{const p=D.poi.find(v=>v.id===select.value);if(p)assignSlot(i,hexAt(p.x,p.y),p.title)};
 field.append(label,select,action("Выбрать на карте",()=>beginPick(i)));host.append(field)}
 if(app.compareNote)host.append(dom("p",app.compareNote,"key"));
 if(!app.slots.every(Boolean))return;
 const table=dom("table");table.className="compareTable";
 const h=table.createTHead().insertRow();for(const s of ["Показатель","А","Б"])h.append(dom("th",s));
 const body=table.createTBody();for(const m of metrics){const row=body.insertRow();row.append(dom("th",m.title));for(const s of app.slots)row.append(dom("td",String(D.cells[s.key][m.col])+m.unit))}
 host.append(table,action("Показать оба места",()=>{fitSlots();panel(false)}))
}
function drawStudyLines(c){
 if(app.tab==="walk")drawWalkLine(c);
 if(app.lens==="height"&&app.showProfile){c.save();c.beginPath();D.relief.anchors.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle="#613d2e";c.lineWidth=2/state.s;c.setLineDash([5/state.s,3/state.s]);c.stroke();c.restore()}
 if(app.tab!=="compare")return;
 for(let i=0;i<2;i++){const slot=app.slots[i];if(!slot)continue;const [x,y]=hexCenter(slot.key);c.beginPath();ringPath(c,x,y);c.strokeStyle=i?"#943e30":"#195961";c.fillStyle=i?"#d7643d45":"#25848e45";c.fill();c.lineWidth=3/state.s;c.stroke()}
}
function drawStudyPins(){
 if(app.tab!=="compare")return;
 for(let i=0;i<2;i++){const s=app.slots[i];if(!s)continue;const [x,y]=xy(...hexCenter(s.key));ctx.save();ctx.fillStyle=i?"#853e31":"#195961";ctx.fillRect(x-10,y-31,20,18);ctx.fillStyle="white";ctx.textAlign="center";ctx.font="bold 12px sans-serif";ctx.fillText(i?"Б":"А",x,y-18);ctx.restore()}
}
function endTour(){app.tour=null;app.stop=0}
function startTour(id){setTab("walk",false);app.tour=id;app.stop=0;syncWalkHash("walk");visitStop()}
function visitStop(){
 const [id]=tours[app.tour].stops[app.stop],p=D.poi.find(v=>v.id===id);
 ensureGroup(p);go(p);panel(false);renderMapAction()
}
function renderMapAction(){
 const bar=el("mapAction");bar.replaceChildren();bar.hidden=app.picking===null&&!app.tour;
 if(app.picking!==null){bar.append(dom("strong",app.compareNote||"Выберите на карте ячейку "+(app.picking?"Б":"А")),action("Отмена",()=>{app.picking=null;app.compareNote="";updateCard();if(mobile())panel(true)}));return}
 if(!app.tour)return;
 const tour=tours[app.tour],stop=tour.stops[app.stop],p=D.poi.find(v=>v.id===stop[0]);
 bar.append(dom("div",tour.title+" · "+(app.stop+1)+" из "+tour.stops.length,"over"),dom("h3",p.title),dom("p",stop[1]));
 const nav=dom("div",undefined,"tourNav"),prev=action("Назад",()=>{app.stop--;visitStop()});prev.disabled=!app.stop;
 const finish=()=>{endTour();state.selected=null;state.place=null;wholeWalk();if(mobile())panel(true)};
 nav.append(prev);if(app.stop<tour.stops.length-1)nav.append(action("Далее",()=>{app.stop++;visitStop()}));nav.append(action("Завершить",finish));bar.append(nav)
}
function openProfile(){
 const a=D.relief.anchors;
 state.x=(a[0][0]+a[2][0])/2;state.y=(a[0][1]+a[2][1])/2;state.s=Math.min((state.w-60)/(a[2][0]-a[0][0]+330),.48);
 redraw();el("profileDialog").showModal();paintProfile()
}
function paintProfile(){
 const d=D.relief,pts=d.profile,dist=pts.at(-1)[0],c=el("profileCanvas");
 const w=Math.max(220,Math.round(c.getBoundingClientRect().width)),h=145,scale=Math.min(2,devicePixelRatio||1);c.width=w*scale;c.height=h*scale;
 const g=c.getContext("2d");g.scale(scale,scale);const low=Math.floor(Math.min(...pts.map(p=>p[1]))/10)*10,high=Math.ceil(Math.max(...pts.map(p=>p[1]))/10)*10;
 const x=v=>30+v/dist*(w-43),y=v=>h-20-(v-low)/(high-low)*(h-39);
 g.font="10px sans-serif";g.fillStyle="#425648";for(let a=low;a<=high;a+=10){g.fillText(a+" м",0,y(a)+3);line(g,[29,y(a),w-10,y(a)],"#cbc5b2",.7)}
 const pp=pts.flatMap(p=>[x(p[0]),y(p[1])]);poly(g,[x(0),h-20,...pp,x(dist),h-20],"#aab799b8");line(g,pp,"#385f4b",2);
 const middle=pts.reduce((a,b)=>Math.abs(b[0]-d.quayDistance)<Math.abs(a[0]-d.quayDistance)?b:a);
 const host=el("profileData");host.replaceChildren();for(const [name,pt] of [["Парк",pts[0]],["Набережная",middle],["Пойма",pts.at(-1)]]){g.beginPath();g.arc(x(pt[0]),y(pt[1]),3,0,2*Math.PI);g.fillStyle="#834e32";g.fill();host.append(dom("span",name+" · "+Math.round(pt[1])+" м"))}
 g.fillStyle="#455447";g.fillText("0",28,h-4);g.textAlign="right";g.fillText((dist/1000).toFixed(2).replace(".",",")+" км",w-8,h-4)
}
function initExplore(){
 for(const [tab,title] of Object.entries(tabTitles)){const b=action(title,()=>setTab(tab));b.dataset.tab=tab;el("tabs").append(b)}
 el("lens").onchange=e=>setLens(e.target.value);el("closeProfile").onclick=()=>el("profileDialog").close();
}


const walk=D.walk;
const centerWalk={
 ...walk,id:"center",title:"От монастырей к Оке",
 desc:"От монастырской площади мимо Ермаковской башни через Окский парк к набережной."
};
const walkRoutes=[centerWalk,...(D.tourism?.routes||[])];
const visit={route:centerWalk,index:null,archive:false};
const publicWalkMap="https://tildus20060703-ship-it.github.io/murom/";
const venueCenter="w467199481",venueGallery="w467199675";
const museumProgram="https://museum-murom.ru/about_museum/news/2026-god1/afisha-meropriyatij-na-dekabr2";
const walkNotes=[
 {caption:"Благовещенский собор и колокольня",detail:"Обитель возникла на месте деревянной Благовещенской церкви после похода Ивана IV на Казань. С площади видны собор и колокольня. Остановка у ворот позволяет осмотреть ансамбль снаружи.",source:"https://meparhiya.ru/eparh/31/33",credit:"Муромская епархия"},
 {caption:"Фасад Троицкого собора",detail:"Подойдите к Троицкому ансамблю со стороны площади и рассмотрите ряды кокошников под пятью главами. Собор был построен в 1642 и 1643 годах. В соседних монастырях эти детали легче всего сравнить вблизи.",source:"https://meparhiya.ru/eparh/31/35",credit:"Муромская епархия"},
 {caption:"Ермаковская водонапорная башня",detail:"Присмотритесь к кирпичным ярусам и белым обрамлениям окон. В XIX веке бак башни питал городской водопровод. От башни прогулка продолжается к Окскому парку.",source:museum+"projects/virtual-history/vodonapornaya-bashnya",credit:"Муромский музей"},
 {caption:"Ока с колеса обозрения в Окском парке",detail:"На месте древнего кремля в XIX веке появился городской бульвар. У высокого берега проследите взглядом изгиб реки: за руслом открывается широкая пойма. Отсюда маршрут спускается к воде по лестнице.",source:museum+"scientific-work/materialy-konferencij-muzeya/konferenciya-uvarovskie-chteniya/uvarovskie-chteniya-x/glushhenko-smirnov-kremlevskaya-gora-v-gorodskom-prostranstve-muroma",credit:"Муромский музей"},
 {caption:"Панорама набережной Мурома",detail:"Финиш отмечен у нижнего выхода пешеходной дорожки к Набережной улице. Оглянитесь на высокий берег Окского парка. В разделе «Рельеф» профиль берегов показывает тот же склон в разрезе.",source:"https://www.openstreetmap.org/way/684566119",credit:"Дорожка в OpenStreetMap"}
];
const events=[
 {title:"Белокаменный образ Руси",kind:"Тактильная выставка",venue:venueCenter,dates:"19 октября – 6 декабря 2026",end:"2026-12-06",note:"Возрастная категория 0+."},
 {title:"Орджоникидзе Измайлов. Живопись",kind:"Выставка",venue:venueCenter,dates:"4 декабря 2026 – 25 января 2027",end:"2027-01-25",note:"Возрастная категория 12+."},
 {title:"Муромская старина. Город и горожане",kind:"Сборная экскурсия",venue:venueCenter,dates:"5, 12, 19 и 26 декабря 2026, 12:00 мск",end:"2026-12-26",note:"Музей указывает размер группы от 5 до 30 человек. Сеанс могут отменить при недоборе."},
 {title:"Муром-град. Сокровища древнего Мурома",kind:"Сборная экскурсия",venue:venueCenter,dates:"6, 13, 20 и 27 декабря 2026, 12:00 мск",end:"2026-12-27",note:"Музей указывает размер группы от 5 до 30 человек. Сеанс могут отменить при недоборе."},
 {title:"Русское и западноевропейское искусство",kind:"Постоянная экспозиция",venue:venueGallery,dates:"В программе декабря 2026",end:"2026-12-31",note:"В галерее представлены произведения XVI – начала ХХ века. Декабрьская программа включает осмотр с аудиогидом."}
];
const byId=new Map(D.poi.map(p=>[p.id,p]));
function fmtMeters(n){return n>=1000?(n/1000).toLocaleString("ru-RU",{maximumFractionDigits:2})+" км":n+" м"}
function walkDistance(route){return route.legs.reduce((sum,leg)=>sum+leg.meters,0)}
function walkHash(route,index){
 const params=new URLSearchParams({route:route.id});
 if(index!==null)params.set("stop",String(index+1));
 return "#"+params.toString()
}
function syncWalkHash(tab){
 const url=new URL(location.href);
 if(tab==="walk"&&!app.tour)url.hash=walkHash(visit.route,visit.index);
 else{
  const params=new URLSearchParams(url.hash.slice(1));
  if(!params.has("route"))return;
  params.delete("route");
  params.delete("stop");
  url.hash=params.toString()
 }
 if(url.href===location.href)return;
 try{history.replaceState(history.state,"",url.href)}catch(error){
  if(error.name!=="SecurityError")throw error
 }
}
function activateWalk(id,index=null){
 const route=walkRoutes.find(item=>item.id===id);
 if(!route)return false;
 visit.route=route;
 setTab("walk",false);
 if(index!==null)chooseStop(index);
 else wholeWalk();
 if(mobile())panel(true);
 return true
}
function openRouteFromHash(){
 const params=new URLSearchParams(location.hash.slice(1)),id=params.get("route");
 if(!id)return false;
 const position=params.get("stop"),index=/^[1-9]\d*$/.test(position||"")?Number(position)-1:null;
 return activateWalk(id,index)
}
window.addEventListener("hashchange",()=>openRouteFromHash());

function photoFigure(key){
 const p=walk.photos[key],note=walkNotes[walk.stops.indexOf(key)],figure=dom("figure",undefined,"stopPhoto");
 const im=dom("img");im.src=p.image;im.alt=note.caption;im.width=p.width;im.height=p.height;
 const cap=dom("figcaption",note.caption);const details=dom("details");details.append(dom("summary","Автор и лицензия"));
 details.append(document.createTextNode(p.author+" · "),link(p.license,p.licenseURL),document.createTextNode(" · "),link("Оригинал",p.source),document.createTextNode(". Уменьшенная копия в WebP."));
 figure.append(im,cap,details);return figure
}
function appendVisitInfo(host,p){
 const i=walk.stops.indexOf(p.id);
 if(i>=0)host.append(photoFigure(p.id),dom("p",walkNotes[i].detail),link(walkNotes[i].credit+" ↗",walkNotes[i].source));
 const localRoutes=walkRoutes.filter(route=>route.stops.includes(p.id));
 if(localRoutes.length){
  const wrap=dom("div",undefined,"poiWalks");
  wrap.append(dom("h3","На маршрутах"));
  for(const route of localRoutes)wrap.append(action(route.title,()=>activateWalk(route.id,route.stops.indexOf(p.id))));
  host.append(wrap)
 }
 if(p.id===venueCenter||p.id===venueGallery){
 host.append(dom("h3","Музейная программа"),dom("p","Сведения проверены 30 ноября 2026 года.","key"));
 for(const e of events.filter(v=>v.venue===p.id))host.append(eventItem(e,false));
 host.append(action("Вся афиша",()=>setTab("events")))
 }
}
function fitWalk(){
 const points=visit.route.legs.flatMap(l=>l.points);
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
 state.x=(l+r)/2;state.y=(t+b)/2;state.s=Math.min(Math.max(state.w-70,60)/(r-l+100),Math.max(state.h-145,60)/(b-t+100),.92);redraw()
}
function chooseStop(i){
 const route=visit.route;
 if(!Number.isInteger(i)||i<0||i>=route.stops.length)return;
 visit.index=i;const [x,y]=route.anchors[i];state.x=x;state.y=y;state.s=Math.max(state.fit*4,.44);
 state.selected=null;state.place=null;syncWalkHash("walk");updateCard();redraw();if(mobile())panel(true);
 const heading=el("explorer").querySelector("h2");
 heading?.focus({preventScroll:true});
 heading?.scrollIntoView({block:"nearest"});
 el("announcement").textContent=byId.get(route.stops[i]).title
}
function wholeWalk(onMap=false){
 visit.index=null;
 syncWalkHash("walk");
 fitWalk();
 updateCard();
 if(onMap)panel(false)
}
function walkPicker(route){
 const wrap=dom("div",undefined,"walkPicker"),label=dom("label","Маршрут ("+walkRoutes.length+" вариантов)"),select=dom("select");
 select.id="walkRoute";
 label.htmlFor=select.id;
 for(const item of walkRoutes){
  const option=dom("option",item.title);
  option.value=item.id;
  select.append(option)
 }
 select.value=route.id;
 select.onchange=()=>{
  activateWalk(select.value);
  el("walkRoute")?.focus({preventScroll:true})
 };
 wrap.append(label,select);
 return wrap
}
function walkExport(route){
 const escapeXml=value=>String(value).replace(/[<>&"']/g,ch=>({
  "<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"
 })[ch]);
 const coords=([x,y])=>' lat="'+(D.north-y/D.my).toFixed(6)+'" lon="'+(D.west+x/D.mx).toFixed(6)+'"';
 const points=route.legs.flatMap((leg,i)=>i===0?leg.points:leg.points.slice(1));
 const waypoints=route.anchors.map((point,i)=>'<wpt'+coords(point)+'><name>'+escapeXml(byId.get(route.stops[i]).title)+'</name></wpt>');
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+
  '<gpx version="1.1" creator="Атлас Мурома" xmlns="http://www.topografix.com/GPX/1/1">'+
  '<metadata><copyright author="OpenStreetMap contributors"><license>https://opendatacommons.org/licenses/odbl/1-0/</license></copyright>'+
  '<link href="https://www.openstreetmap.org/copyright"><text>© OpenStreetMap contributors</text></link></metadata>'+
  waypoints.join("")+'<trk><name>'+escapeXml(route.title)+'</name><trkseg>'+
  points.map(point=>'<trkpt'+coords(point)+'/>').join("")+'</trkseg></trk></gpx>'
}
function walkTools(route,index){
 const wrap=dom("div",undefined,"walkTools"),buttons=dom("div",undefined,"walkButtons");
 const status=dom("div",undefined,"walkCopyStatus");
 status.setAttribute("role","status");
 const url=publicWalkMap+walkHash(route,index);
 const copy=action("Скопировать ссылку",async()=>{
  try{
   await navigator.clipboard.writeText(url);
   status.textContent="Ссылка скопирована."
  }catch{
   const input=dom("input");
   input.type="text";
   input.value=url;
   input.readOnly=true;
   input.setAttribute("aria-label","Ссылка для пересылки");
   status.replaceChildren(dom("span","Скопируйте выделенную ссылку."),input);
   input.focus();
   input.select()
  }
 });
 copy.classList.add("copyWalkLink");
 const download=dom("a","Скачать GPX","studyButton gpxDownload");
 download.download="murom-"+route.id+".gpx";
 download.href="data:application/gpx+xml;charset=utf-8,"+encodeURIComponent(walkExport(route));
 buttons.append(copy,download);
 wrap.append(buttons,status);
 return wrap
}
function renderWalkOverview(host,route){
 const distance=walkDistance(route),time=Math.max(1,Math.round(distance/1000/4*60));
 const count=route.stops.length,plural=new Intl.PluralRules("ru").select(count);
 const stops=count+" "+({one:"остановка",few:"остановки",many:"остановок",other:"остановки"})[plural];
 host.append(dom("h2",route.title),dom("p",fmtMeters(distance)+" · "+stops+" · около "+time+" мин ходьбы","walkMeta"),dom("p",route.desc));
 const extra=D.tourism.walkNotes[route.id];
 if(extra?.visitTime)host.append(dom("p",extra.visitTime,"key"));
 if(extra?.source)host.append(link("Описание прогулки ↗",extra.source));
 if(extra?.related)host.append(action("Рядом с маршрутом: "+byId.get(extra.related).title,()=>openOutingPlace(extra.related)));
 const stairText=route.legs.some(leg=>leg.steps)?"На пути есть ступени по данным карты.":"На карте ступени вдоль пути не отмечены.";
 host.append(dom("p",stairText+" Время рассчитано при 4 км/ч, без осмотра.","key"),walkTools(route,null));
 if(route.id==="center")host.append(photoFigure(walk.stops[3]));
 for(const [i,id] of route.stops.entries()){
  const b=action((i+1)+". "+byId.get(id).title,()=>chooseStop(i));
  b.classList.add("stopRow");
  if(i>0)b.append(dom("small",fmtMeters(route.legs[i-1].meters)+" от предыдущей остановки"));
  host.append(b)
 }
 host.append(action("Показать весь путь",()=>wholeWalk(true)),dom("p","Путь рассчитан по дорожкам и улицам OpenStreetMap. Проход на местности следует сверять по указателям.","key"))
}
function renderWalkStop(host,route,i){
 const id=route.stops[i],p=byId.get(id),note=walkNotes[walk.stops.indexOf(id)];
 const heading=dom("h2",p.title);
 heading.tabIndex=-1;
 host.append(action("‹ Вся прогулка",()=>wholeWalk()),dom("div","Остановка "+(i+1)+" из "+route.stops.length,"over"),heading);
 if(p.address)host.append(dom("p",p.address,"placeAddress"));
 if(note&&walk.photos[id])host.append(photoFigure(id));
 placeDescription(host,p);
 if(note)host.append(dom("p",note.detail));
 if(p.visitNote)host.append(dom("p",p.visitNote,"key"));
 if(note)host.append(link(note.credit+" ↗",note.source));
 else if(typeof p.source==="string")host.append(link((p.sourceLabel||"Источник")+" ↗",p.source));
 else if(/^[nwr]\d+$/.test(p.id))host.append(link("Объект в OpenStreetMap ↗",sourceUrl(p)));
 const stopLinks=D.tourism.walkNotes[route.id]?.stopLinks?.[id];
 if(stopLinks?.length){
  host.append(dom("h3","По теме остановки"));
  for(const target of stopLinks)host.append(action(byId.get(target).title,()=>openOutingPlace(target)));
 }
 const leg=route.legs[i];
 if(leg){
  const via=leg.names?.length?" По пути: "+leg.names.join(", ")+".":"";
  host.append(dom("h3","Дальше пешком"),dom("p",fmtMeters(leg.meters)+" до следующей остановки."+via+(leg.steps?" На участке есть лестница.":"")))
 }
 const nav=dom("div",undefined,"walkNav");
 if(i>0)nav.append(action("Назад",()=>chooseStop(i-1)));
 if(i<route.stops.length-1)nav.append(action("Далее",()=>chooseStop(i+1)));
 else nav.append(action("К обзору",()=>wholeWalk()));
 if(mobile())nav.append(action("На карте",()=>panel(false)));
 host.append(nav,walkTools(route,i))
}
function openOutingPlace(id){
 const p=byId.get(id);
 setTab("places",false);ensureGroup(p);go(p);
 if(mobile())panel(true);
}
function renderOutings(host){
 const excursions=dom("details",undefined,"outingList");
 excursions.append(dom("summary","Экскурсии и выезды"));
 for(const outing of D.tourism.outings){
   const item=dom("details",undefined,"outing");
   item.append(dom("summary",outing.title),dom("p",outing.kind+" · "+outing.time,"over"),
     dom("p",outing.mode,"walkMeta"),dom("p",outing.desc));
   if(outing.guide)item.append(action("Открыть обзор на карте",()=>startTour(outing.guide)));
   for(const id of outing.stops)item.append(action(byId.get(id).title,()=>openOutingPlace(id)));
   if(outing.source)item.append(dom("br"),link("Источник и подробности ↗",outing.source));
   excursions.append(item);
 }
 host.append(excursions);
}
function renderWalk(host){
 const {route,index}=visit;
 if(app.tour){
   const tour=tours[app.tour];
   host.append(dom("h2",tour.title),dom("p",tour.subtitle),action("К прогулкам",()=>{
     endTour();state.selected=null;state.place=null;wholeWalk();
   }));
   return;
 }
 host.append(walkPicker(route));
 if(index===null){
   renderOutings(host);renderWalkOverview(host,route);
   const reviews=dom("details",undefined,"outingList");
   reviews.append(dom("summary","Тематические обзоры"));
   for(const [id,tour] of Object.entries(tours)){
     const tile=action(tour.title,()=>startTour(id));
     tile.classList.add("guideEntry");
     tile.append(dom("span",tour.subtitle),dom("small",tour.stops.length+" остановок"));reviews.append(tile);
   }
   host.append(reviews);
 }
 else renderWalkStop(host,route,index)
}
function drawWalkLine(c){
 if(app.tour)return;
 c.save();c.lineCap="round";c.lineJoin="round";
 for(const [i,leg] of visit.route.legs.entries()){
 const points=leg.points.flat();line(c,points,"#fff4d0",6/state.s);line(c,points,i===visit.index?"#8e3923":"#ac4e2c",3.5/state.s)
 }c.restore()
}
function drawWalkMarkers(){
 for(const [i,a] of visit.route.anchors.entries()){const [x,y]=xy(...a);
 ctx.save();ctx.beginPath();ctx.arc(x,y,11,0,Math.PI*2);ctx.fillStyle=i===visit.index?"#793a25":"#fff3cb";ctx.fill();ctx.strokeStyle="#884a32";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle=i===visit.index?"white":"#713820";ctx.font="bold 13px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(i+1),x,y);ctx.restore()}
}
function pickWalkMarker(px,py){
 let closest=-1,limit=17;
 for(const [i,anchor] of visit.route.anchors.entries()){
  const [x,y]=xy(...anchor),distance=Math.hypot(px-x,py-y);
  if(distance<limit){closest=i;limit=distance}
 }
 if(closest<0)return false;
 chooseStop(closest);return true;
}
function todayMoscow(){const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const d=Object.fromEntries(parts.map(p=>[p.type,p.value]));return d.year+"-"+d.month+"-"+d.day}
function eventItem(e,showPlace=true){const node=dom("article",undefined,"eventItem"),p=byId.get(e.venue);node.append(dom("div",e.kind,"over"),dom("h3",e.title),dom("p",e.dates,"eventDate"));
 if(showPlace)node.append(dom("p",p.title+" · "+(e.venue===venueCenter?"Московская, 13":"Первомайская, 6"),"key"));
 node.append(dom("p",e.note,"key"));
 if(showPlace)node.append(action("Площадка на карте",()=>{setTab("places",false);ensureGroup(p);go(p);if(mobile())panel(false)}));return node
}
function renderEvents(host){
 host.append(dom("h2","Афиша музея"),dom("p","Выпуск на декабрь 2026 года. Проверено 30 ноября. Расписание хранится в файле.","key"),link("Афиша музея ↗",museumProgram));
 const day=todayMoscow(),all=events.filter(e=>visit.archive||e.end>=day);for(const e of all)host.append(eventItem(e));
 if(!all.length)host.append(dom("p","Все даты этого выпуска прошли. Архив доступен ниже."));
 if(events.some(e=>e.end<day))host.append(action(visit.archive?"Скрыть прошедшие":"Показать прошедшие",()=>{visit.archive=!visit.archive;renderExplorer()}))
}


const placeThemes={all:"Все",food:"Еда и рынки",culture:"Культура",leisure:"Досуг",
 education:"Образование",transport:"Транспорт",heritage:"Наследие",nature:"Природа",districts:"Районы",industry:"Промышленность"};
let placeTheme="all";
function themesOf(p){
 if(p.topics)return p.topics;
 if(p.category==="museum"||p.icon==="museum")return ["culture"];
 if(p.category==="nature"||p.group==="Природа")return ["nature","leisure"];
 if(p.category==="transport"||p.group==="Транспорт")return ["transport"];
 if(["education","leisure","food","industry"].includes(p.category))return [p.category];
 if(p.category==="residential")return ["districts"];
 return ["heritage"];
}
function matchesPlaceCategory(p){
 return placeTheme==="all"||themesOf(p).includes(placeTheme);
}
function matchesPlaceQuery(p,q){
 if(!q)return true;
 const fields=[p.title,p.address,p.desc,...(p.aliases||[])].filter(Boolean);
 const compact=norm(q);
 if(fields.some(field=>norm(field).includes(compact)))return true;
 const words=addressQuery(fields.join(" ")).split(" ");
 return addressQuery(q).split(" ").every(term=>words.some(word=>
   /^[0-9]/.test(term)?word===term:word.startsWith(term)));
}
function initDiscovery(){
 const host=el("placeThemes");
 for(const [value,title] of Object.entries(placeThemes)){
   const button=action(title,()=>{
     placeTheme=value;
     for(const item of host.children)item.setAttribute("aria-pressed",String(item===button));
     renderList();redraw();
   });
   button.dataset.theme=value;
   button.setAttribute("aria-pressed",String(value===placeTheme));
   host.append(button);
 }
}
const atlasExtraMetrics=[
 {key:"places",title:"Достопримечательности",unit:"",get:id=>(placeAt.get(id)||[]).length,
  legend:"Достопримечательности в ячейке",limits:[0,1,2,3],ranges:["0","1","2","3","4+"],
  swatches:["#e8e3cb","#d9cdb0","#b2aa89","#8c936d","#536f5a"]},
 {key:"streets",title:"Именованные улицы",unit:"",get:(_id,cell)=>cell[2].length,
  legend:"Именованные улицы в ячейке",limits:[0,1,3,6],ranges:["0","1","2–3","4–6","7+"],
  swatches:["#e8e3cb","#ddc7ab","#c9a481","#a9765d","#835442"]}
];
const explorerMetrics=[...atlasExtraMetrics,...metrics];
function atlasMetric(key){return explorerMetrics.find(m=>m.key===key)}
function metricValue(m,id,cell){return m.get?m.get(id,cell):cell[m.col]}
const survey={metric:"places",scope:"landmarks",order:"descending",page:0};
const resultsPerPage=10;
function findArea(id){
 state.selected=id;
 state.place=null;
 [state.x,state.y]=hexCenter(id);state.s=Math.max(state.fit*4,.32);
 el("announcement").textContent="Выбрана ячейка "+id;
 updateCard();redraw();
 if(mobile())panel(true)
}
function explorerChoose(select,values,current,change){
 for(const [value,label] of values)select.add(new Option(label,value));
 select.value=current;
 select.onchange=()=>change(select.value)
}
function renderAreaExplorer(host){
 host.append(dom("h2","Исследовать карту"));
 const controls=dom("div",undefined,"surveyControls");
 const key=dom("select");key.id="explorerMetric";
 const metricLabel=dom("label","Показатель");metricLabel.htmlFor=key.id;
 const scope=dom("select");scope.id="areaScope";
 const scopeLabel=dom("label","Область поиска");scopeLabel.htmlFor=scope.id;
 explorerChoose(key,explorerMetrics.map(m=>[m.key,m.title]),survey.metric,value=>{survey.metric=value;survey.page=0;setLens(value);renderExplorer();el("explorerMetric").focus()});
 explorerChoose(scope,[["landmarks","Ячейки с ориентирами"],["all","Вся область карты"]],survey.scope,value=>{survey.scope=value;survey.page=0;renderExplorer();el("areaScope").focus()});
 controls.append(metricLabel,key,scopeLabel,scope);host.append(controls);
 const m=atlasMetric(survey.metric);
 const ids=survey.scope==="landmarks"?[...placeAt.keys()]:Object.keys(D.cells);
 const rows=ids.filter(id=>D.cells[id]).map(id=>({id,value:metricValue(m,id,D.cells[id])}));
 const sign=survey.order==="descending"?-1:1;
 rows.sort((a,b)=>sign*(a.value-b.value)||a.id.localeCompare(b.id));
 const first=survey.page*resultsPerPage;
 const table=dom("table",undefined,"areaTable");table.id="areasTable";
 const header=table.createTHead().insertRow();
 const areaHeading=dom("th","Ячейка"),metricHeading=dom("th");
 areaHeading.scope="col";metricHeading.scope="col";metricHeading.setAttribute("aria-sort",survey.order);
 const sort=action(m.title+(sign<0?" ↓":" ↑"),()=>{
   survey.order=sign<0?"ascending":"descending";survey.page=0;renderExplorer();el("areaSort").focus()
 });
 sort.id="areaSort";sort.setAttribute("aria-label","Сортировать по показателю «"+m.title+"»");
 metricHeading.append(sort);header.append(areaHeading,metricHeading);
 const body=table.createTBody();
 for(const row of rows.slice(first,first+resultsPerPage)){
   const tr=body.insertRow();tr.dataset.cell=row.id;
   const td=tr.insertCell(),name=slotName(row.id);
   const pick=action(name,()=>findArea(row.id));if(state.selected===row.id)pick.setAttribute("aria-current","true");
   td.append(pick);tr.insertCell().textContent=row.value+m.unit
 }
 host.append(table);
 const nav=dom("div",undefined,"areaPages");
 const back=action("‹",()=>{survey.page--;renderExplorer();el("areaNext").focus()});back.id="areaPrev";back.setAttribute("aria-label","Предыдущая страница");back.disabled=first===0;
 const next=action("›",()=>{survey.page++;renderExplorer();el("areaPrev").focus()});next.id="areaNext";next.setAttribute("aria-label","Следующая страница");next.disabled=first+resultsPerPage>=rows.length;
 nav.append(back,dom("span",(rows.length?first+1:0)+"–"+Math.min(rows.length,first+resultsPerPage)+" из "+rows.length),next);
 host.append(nav);
 if(state.selected&&D.cells[state.selected]){
   const panelNode=dom("div",undefined,"surveySelection");
   panelNode.append(dom("h3",slotName(state.selected)),metricGrid(D.cells[state.selected]));
   for(const p of placeAt.get(state.selected)||[]){
     const button=action(p.title,()=>{setTab("places",false);ensureGroup(p);go(p);if(mobile())panel(true)});
     panelNode.append(button)
   }
   if(mobile())panelNode.append(action("Показать на карте",()=>panel(false)));
   host.append(panelNode)
 }
}


const houseTypes={
 apartments:"Многоквартирный дом", house:"Жилой дом", detached:"Жилой дом", residential:"Жилой дом",
 commercial:"Коммерческое здание", retail:"Торговое здание", industrial:"Промышленное здание",
 school:"Школа", church:"Церковь", cathedral:"Собор", chapel:"Часовня", bell_tower:"Колокольня", water_tower:"Водонапорная башня",
 train_station:"Вокзал", garage:"Гараж", garages:"Гаражи", shed:"Хозяйственная постройка",
 public:"Общественное здание", hospital:"Больница", service:"Служебное здание", roof:"Навес"
};
const addressQuery=text=>text.toLowerCase().replaceAll("ё","е").replace(/[^а-яa-z0-9]+/gi," ").trim();
const houses=D.houses.map(([id,type,name,street,number,levels,height,date,architect,city],index)=>{
 const history=D.history[id], shape=shapes.building[index], title=history?.name||name;
 const address=street&&number?street+", "+number:street||"";
 const fallback=["garage","garages","shed","roof"].includes(type)?2.7:4.3;
 const osmId=typeof id==="number"?"w"+id:id;
 return {id,osmId,index,shape,type,title,display:title||address||houseTypes[type]||"Здание",address,number,levels,height,
   date:history?.date||date,designer:history?.designer||architect,history,city,
   modelHeight:height||((levels||0)*3.2)||fallback,
   query:addressQuery([title,name,street,number,city].filter(Boolean).join(" "))};
});
const houseBuckets=new Map(),houseBlock=320;
const housesById=new Map(houses.map(house=>[house.osmId,house]));
const templeIds=new Set(D.temples);
const hasTempleModel=house=>templeIds.has(house.id);
const monasteryWallsByPlace=new Map(D.monasteryWalls.map(site=>[site.place,site]));
const ensembleTemples={
 w227006129:"w493655278",w122430563:"w122430565",r8379148:"w122062524",r9378049:"w294501053",
};
const templeEnsembles={
 w493655278:"w227006129",w493655281:"w227006129",w493655279:"w227006129",
 w122430565:"w122430563",w122062524:"r8379148",w122062574:"r8379148",
 w294501053:"r9378049",w589403359:"r9378049",
};
function templeForPlace(place){
 const house=housesById.get(ensembleTemples[place.id]||place.id);
 return house&&hasTempleModel(house)?house:null;
}
function frameTemple(house,detail=false){
 if(!active.has(groups[2])){active.add(groups[2]);renderLayers()}
 const {l,r,t,b}=house.shape;
 state.x=(l+r)/2;state.y=(t+b)/2;
 state.s=detail?clamp(Math.min(state.w,state.h)/160,1.75,4.8):
   clamp(Math.min(state.w,state.h)/350,1.1,2.55);
 atlas3d.lookFromRiver();
}
function showTempleView(house){
 setMapMode(true);
 if(!mapIn3d)return;
 frameTemple(house,true);
 if(mobile())panel(false);
 redraw();
}
function showWallView(place,site){
 setMapMode(true);
 if(!mapIn3d)return;
 if(!active.has(groups[2])){active.add(groups[2]);renderLayers()}
 const [[ax,az],[bx,bz]]=site.view;
 const x=(ax+bx)/2,z=(az+bz)/2,nx=az-bz,nz=bx-ax;
 const outward=(place.x-x)*nx+(place.y-z)*nz>0?-1:1;
 state.x=x;state.y=z;
 state.s=clamp(Math.min(state.w/105,state.h/95),2.7,8.2);
 atlas3d.lookAtWall(Math.atan2(nx*outward,nz*outward)+.34);
 if(mobile())panel(false);
 redraw();
}
function showCivicView(place){
 const site=D.civic[place.id];
 setMapMode(true);
 if(!mapIn3d)return;
 active.add(place.group);
 if(site.kind==="station"||site.blocks?.length)active.add(groups[2]);
 renderLayers();renderList();
 state.x=site.x;state.y=site.z;
 state.s=Math.min(state.w,state.h)/(site.viewSpan??site.span);
 atlas3d.lookAtCivic(site);
 if(mobile())panel(false);
 redraw();
}
const houseKey=(x,y)=>Math.floor(x/houseBlock)+","+Math.floor(y/houseBlock);
for(const house of houses){
 const {l,t,r,b}=house.shape;
 for(let x=Math.floor(l/houseBlock);x<=Math.floor(r/houseBlock);x++){
   for(let y=Math.floor(t/houseBlock);y<=Math.floor(b/houseBlock);y++){
     const id=x+","+y;
     if(!houseBuckets.has(id))houseBuckets.set(id,[]);
     houseBuckets.get(id).push(house);
   }
 }
}
let selectedHouse=null;
function findHouse(x,y){
 ctx.save();ctx.resetTransform();
 const house=(houseBuckets.get(houseKey(x,y))||[]).find(h=>
   ctx.isPointInPath(h.shape.path,x,y,"evenodd"));
 ctx.restore();
 return house;
}
function selectHouseAt(px,py){
 if(state.s<.43||!active.has(groups[2]))return false;
 const house=mapIn3d?atlas3d.pickHouse(px,py):findHouse(...world(px,py));
 if(!house)return false;
 showHouse(house);return true;
}
function showHouse(house,center=false){
 if(!active.has(groups[2])){active.add(groups[2]);renderLayers()}
 if(app.tab!=="houses")setTab("houses",false);
 selectedHouse=house;
 if(center){
   const {l,t,r,b}=house.shape;
   state.x=(l+r)/2;state.y=(t+b)/2;
   state.s=Math.max(state.s,.78);
 }
 updateCard();redraw();
 if(mobile())panel(true);
 el("houseCard").querySelector("h2").focus({preventScroll:true});
 el("announcement").textContent=house.display;
}
function renderHouseList(){
 const query=addressQuery(el("houseQuery").value), terms=query.split(" ");
 const isAddress=term=>/^[0-9]/.test(term);
 const entries=query?houses.filter(h=>h.query&&terms.every(term=>h.query.split(" ").some(word=>
   isAddress(term)?word===term:word.startsWith(term)))):houses.filter(h=>h.history);
 if(query)entries.sort((a,b)=>Number(Boolean(b.history))-Number(Boolean(a.history))||
   Number(Boolean(b.number))-Number(Boolean(a.number))||a.display.localeCompare(b.display,"ru",{numeric:true}));
 const host=el("houseResults");
 host.replaceChildren();
 if(!entries.length)host.append(dom("p","Совпадений нет. Проверьте название улицы и номер дома.","key"));
 for(const house of entries.slice(0,30)){
   const row=btn(),text=dom("span");
   row.className="entry houseEntry";
   text.append(dom("b",house.display));
   const caption=house.title&&house.address?house.address:house.date||houseTypes[house.type];
   if(caption)text.append(dom("small",caption));
   row.append(text,dom("i","›"));
   row.onclick=()=>showHouse(house,true);
   host.append(row);
 }
 el("houseResultCount").textContent=query?(entries.length>30?"Показано 30 из "+entries.length:"Найдено "+entries.length):"Исторические здания";
}
function syncHouses(){
 const open=app.tab==="houses", house=selectedHouse;
 el("houses").hidden=!open||!!house;
 const host=el("houseCard");
 host.hidden=!open||!house;
 if(host.hidden)return;
 host.replaceChildren();
 const close=action("‹ К поиску зданий",()=>{
   selectedHouse=null;updateCard();redraw();el("houseQuery").focus();
 });
 const title=dom("h2",house.display);
 title.tabIndex=-1;
 host.append(close,dom("div",houseTypes[house.type]||"Здание","over"),title);
 const houseId=house.osmId;
 const related=byId.get(houseId)||byId.get(templeEnsembles[houseId]);
 const albumPlace=related&&D.media.byPlace[related.id]?related:byId.get(templeEnsembles[houseId]);
 if(albumPlace)placeAlbum(host,albumPlace);
 if(hasTempleModel(house))host.append(action("Рассмотреть храм в 3D",()=>showTempleView(house)));
 if(D.civic[houseId])host.append(action("Рассмотреть вокзал в 3D",()=>showCivicView(byId.get(houseId))));
 appendShubinLinks(host,houseId);
 const attrs=dom("dl",undefined,"houseFacts");
 const number=value=>value.toLocaleString("ru");
 const facts=[
   ["Адрес",house.address+(house.city&&house.address?", "+house.city:"")||(house.number?"№ "+house.number+" · улица не указана":"")],
   ["Этажей",house.levels?number(house.levels):""],
   ["Высота",house.height?number(house.height)+" м · OpenStreetMap":house.levels?"≈ "+number(house.modelHeight)+" м · оценка по этажам":""],
   ["Датировка",house.date],["Автор проекта",house.designer]
 ];
 for(const [label,value] of facts)if(value)attrs.append(dom("dt",label),dom("dd",value));
 if(attrs.children.length)host.append(attrs);
 if(!house.height&&!house.levels)host.append(dom("p","Этажность и высота не указаны. Высота объёма в 3D условная.","key"));
 if(house.history)host.append(link("Исторический источник ↗",house.history.source),dom("br"));
 host.append(link("Контур в OpenStreetMap ↗",sourceUrl({id:houseId})));
}
el("houseQuery").addEventListener("input",renderHouseList);

const streets=D.streets.map(([name,priority,points])=>({name,priority,points,shape:geometry(points,false)}))
 .sort((a,b)=>b.priority-a.priority||b.points.length-a.points.length);
function drawStreetLabels(c,project,visible,w,h,occupied=[]){
 if(state.s<.29||!active.has(groups[1]))return;
 c.save();c.font="600 11px system-ui, sans-serif";c.textAlign="center";c.textBaseline="middle";
 c.lineJoin="round";c.strokeStyle="#eee8d0";c.fillStyle="#534c38";c.lineWidth=3.4;
 const used=new Set();
 for(const {name,priority,points,shape} of streets){
   if(used.size>=26||used.has(name)||(!priority&&state.s<.75)||!visible(shape))continue;
   const length=c.measureText(name).width, needed=length+12;
   let candidate=null;
   // Search continuous runs so a name can span several short OSM segments.
   const path=[];
   for(let i=0;i<points.length;i+=2)path.push(project(points[i],points[i+1]));
   for(let i=1;i<path.length;i++){
     const a=path[i-1],b=path[i];
     if(!a||!b)continue;
     const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
     if(d<1)continue;
     const ux=dx/d,uy=dy/d;
     let span=d,end=b;
     for(let j=i+1;span<needed+20&&j<path.length&&path[j];j++){
       const point=path[j],vx=point[0]-a[0],vy=point[1]-a[1],next=vx*ux+vy*uy;
       if(next<=span||Math.abs(vx*uy-vy*ux)>4)break;
       span=next;end=point;
     }
     if(span<needed)continue;
     const angle=Math.atan2(end[1]-a[1],end[0]-a[0]);
     const spaceX=Math.abs(Math.cos(angle))*length/2+7,spaceY=Math.abs(Math.sin(angle))*length/2+7;
     const x=a[0]+ux*clamp((w/2-a[0])*ux+(h/2-a[1])*uy,needed/2,span-needed/2);
     const y=a[1]+uy*clamp((w/2-a[0])*ux+(h/2-a[1])*uy,needed/2,span-needed/2);
     const box=[x-spaceX,y-spaceY,x+spaceX,y+spaceY];
     if(box[0]<12||box[1]<20||box[2]>w-12||box[3]>h-24||
       occupied.some(b=>box[0]<b[2]&&box[2]>b[0]&&box[1]<b[3]&&box[3]>b[1]))continue;
     const score=(x-w/2)**2+(y-h/2)**2;
     if(!candidate||score<candidate.score)candidate={x,y,angle,box,score};
   }
   if(!candidate)continue;
   const {x,y,angle,box}=candidate;
   occupied.push(box);used.add(name);
   c.save();c.translate(x,y);c.rotate(angle>Math.PI/2?angle-Math.PI:angle< -Math.PI/2?angle+Math.PI:angle);
   c.strokeText(name,0,0);c.fillText(name,0,0);c.restore();
 }
 c.restore();
}
function showViewNotice(message){
 const notice=el("viewNotice");
 notice.textContent=message;notice.hidden=!message;
}
function setMapMode(enabled){
 if(enabled&&!atlas3d){
   try{atlas3d=window.createAtlas3d?.(el("map3d"))}
   catch(error){console.warn("Murom 3D:",error.message)}
   if(!atlas3d){showViewNotice("3D недоступно в этом браузере. Карта открыта в 2D.");return}
 }
 if(enabled&&app.tab==="compare")setTab("places",false);
 if(enabled&&app.tab==="explorer")setTab("places",false);
 if(enabled&&app.lens!=="base")setLens("base");
 mapIn3d=enabled;
 if(enabled){showHistoryControls(false);closeShubin()}
 showViewNotice("");
 el("map3d").hidden=!enabled;el("viewControls").hidden=!enabled;el("riverControls").hidden=!enabled;el("reliefScale").hidden=!enabled;
 canvas.parentElement.classList.toggle("is3d",enabled);
 el("view2d").setAttribute("aria-pressed",String(!enabled));
 el("view3d").setAttribute("aria-pressed",String(enabled));
 if(enabled)atlas3d.updateCamera();
 redraw()
}
el("view2d").onclick=()=>setMapMode(false);
el("view3d").onclick=()=>{
 if(mapIn3d)return;
 const overview=state.s<=state.fit*1.15&&!state.place&&!selectedHouse;
 setMapMode(true);
 if(!mapIn3d)return;
 const temple=state.place?templeForPlace(state.place):selectedHouse;
 if(temple&&hasTempleModel(temple))frameTemple(temple);
 else if(overview&&app.tab==="places"){
   const trinity=byId.get("w227006129"),annunciation=byId.get("w122430563");
   state.x=(trinity.x+annunciation.x)/2;
   state.y=(trinity.y+annunciation.y)/2;
   state.s=clamp(Math.min(state.w,state.h)/360,1.1,2.35);
   atlas3d.lookFromRiver();
 }
};
el("tilt").oninput=e=>{atlas3d.setTilt(Number(e.target.value));redraw()};
el("turnLeft").onclick=()=>{atlas3d.rotate(-Math.PI/8,0);redraw()};
el("turnRight").onclick=()=>{atlas3d.rotate(Math.PI/8,0);redraw()};
el("riverView").onclick=()=>{
 const monastery=byId.get("r8379148");
 state.x=monastery.x+400;state.y=monastery.y;
 state.s=clamp(state.h/630,.64,1.44);
 atlas3d.lookAcrossRiver();
 el("announcement").textContent=atlas3d.bankSection().map(point=>point.label+" "+point.meters+" м").join(". ");
 redraw();
};
function showDockView(){
 const {x,y,yaw}=D.river3d.pontoon;
 setMapMode(true);
 if(!mapIn3d)return;
 if(app.tab!=="places")setTab("places",false);
 if(!active.has(groups[1])){active.add(groups[1]);renderLayers();renderList()}
 state.x=x-6;state.y=y;state.s=Math.min(state.w,state.h)/72;
 atlas3d.lookAtCivic({x,z:y,yaw,span:92,height:8,viewYaw:2.48,viewPitch:78});
 if(mobile())panel(false);
 redraw();
}
el("dockView").onclick=showDockView;
function panMap(from,to){
 const [x,y]=world(...from),[u,v]=world(...to);
 state.x+=x-u;state.y+=y-v;limitCamera();
 if(mapIn3d)atlas3d.updateCamera();
}
function drawElevatedWalk(){
 for(const [i,leg] of visit.route.legs.entries()){
   ctx.beginPath();
   let drawing=false;
   const add=(x,y)=>{
     const point=atlas3d.project(x,y,3);
     if(!point){drawing=false;return}
     if(drawing)ctx.lineTo(...point);else ctx.moveTo(...point);
     drawing=true;
   };
   add(...leg.points[0]);
   for(let j=1;j<leg.points.length;j++){
     const [x,y]=leg.points[j-1],[u,v]=leg.points[j],steps=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)/25));
     for(let k=1;k<=steps;k++)add(x+(u-x)*k/steps,y+(v-y)*k/steps);
   }
   ctx.lineCap="round";ctx.lineJoin="round";ctx.lineWidth=6;ctx.strokeStyle="#fff4d0";ctx.stroke();
   ctx.lineWidth=3.5;ctx.strokeStyle=i===visit.index?"#8e3923":"#ac4e2c";ctx.stroke();
 }
}

const planState={plan:null,opacity:.55};
const planImages=new Map();
const albumState={photos:[],index:0};
const engravedOrientation=()=>planState.plan?.id==="shubin";

function drawHistoricPlan(context){
 const plan=planState.plan;
 if(!plan||!planState.opacity)return;
 const scan=planImages.get(plan.id);
 if(!scan?.complete||!scan.naturalWidth)return;
 context.save();
 context.globalAlpha=planState.opacity;
 context.drawImage(scan,...plan.bounds);
 context.restore();
}
function setHistoricPlan(key){
 const plan=D.media.plans.find(item=>item.id===key);
 planState.plan=plan||null;
 el("historyOptions").hidden=!plan;
 const source=el("historySource");source.replaceChildren();
 if(plan){
   if(!planImages.has(plan.id)){
     const scan=new Image();scan.onload=redraw;scan.src=plan.image;planImages.set(plan.id,scan);
   }
   const [x,y,width,height]=plan.bounds;
   state.x=x+width/2;state.y=y+height/2;
   const [viewWidth,viewHeight]=engravedOrientation()?[height,width]:[width,height];
   state.s=Math.min(Math.max(state.w-36,150)/viewWidth,Math.max(state.h-100,150)/viewHeight,.67);
   source.append(dom("p",plan.credit));
   if(plan.streetChecks){
     const maximum=Math.ceil(Math.max(...plan.streetChecks.map(check=>check.error)));
     source.append(dom("p","Привязка по "+plan.anchors.length+" перекрёсткам. На "+
       plan.streetChecks.length+" контрольных перекрёстках расхождение до "+maximum+
       " м. За пределами этой сетки привязка ориентировочная."),link("Старые и современные названия улиц ↗",plan.streetSource),dom("br"));
   }else{
     source.append(dom("p","Ориентировочная привязка. Среднеквадратичное расхождение по опорам "+
       plan.rms+" м. Контрольная точка "+plan.check.label+", "+plan.check.error+" м."));
   }
   source.append(link("Источник ↗",plan.source));
   const anchors=dom("details");
   anchors.append(dom("summary","Опорные точки"),dom("p",plan.anchors.map(a=>a.label).join(" · ")));
   source.append(anchors);
 }
 el("historicPlan").value=key;
 syncShubinPlan(key);
 redraw();
}
function showHistoryControls(show){
 el("historyControls").hidden=!show;
 el("historyToggle").setAttribute("aria-expanded",String(show));
}
function initArchive(){
 initShubinLegend();
 const select=el("historicPlan");
 for(const plan of D.media.plans)select.add(new Option(plan.title,plan.id));
 select.onchange=()=>setHistoricPlan(select.value);
 el("historyToggle").onclick=()=>{
   const opening=el("historyControls").hidden;
   if(opening&&mapIn3d)setMapMode(false);
   showHistoryControls(opening);
   if(opening){
     if(app.lens!=="base")setLens("base");
     if(!planState.plan)setHistoricPlan(D.media.plans[0].id);
   }
 };
 el("historyOpacity").oninput=e=>{
   planState.opacity=e.target.value/100;
   el("historyPercent").textContent=e.target.value+"%";
   redraw();
 };
 el("archivePhotoClose").onclick=()=>el("archivePhoto").close();
 el("archivePrev").onclick=()=>showAlbumPhoto(albumState.index-1);
 el("archiveNext").onclick=()=>showAlbumPhoto(albumState.index+1);
 el("archivePhoto").onkeydown=e=>{
   if(e.key==="ArrowLeft")showAlbumPhoto(albumState.index-1);
   if(e.key==="ArrowRight")showAlbumPhoto(albumState.index+1);
 };
}
function photoCredit(photo){
 const text=photo.credit+(photo.license?", "+photo.license:"");
 return photo.source?link(text,photo.source):dom("span",text);
}
function showAlbumPhoto(position){
 const photos=albumState.photos;
 if(!photos.length)return;
 albumState.index=(position+photos.length)%photos.length;
 const photo=photos[albumState.index],img=el("archivePhotoImage");
 img.src=photo.image;img.alt=photo.caption;
 el("archivePhotoCaption").textContent=photo.caption;
 const credit=el("archivePhotoCredit");
 credit.replaceChildren(photoCredit(photo));
 if(photo.licenseURL)credit.append(link("Лицензия",photo.licenseURL));
 el("archivePhotoCount").textContent=(albumState.index+1)+" из "+photos.length;
 el("archivePrev").hidden=el("archiveNext").hidden=photos.length<2;
}
function placeAlbum(host,place){
 const ids=D.media.byPlace[place.id]||[];
 if(!ids.length)return;
 const photos=ids.map(key=>D.media.photos[key]),first=photos[0];
 const cover=dom("button",undefined,"placePhoto"),im=dom("img"),fig=dom("figure",undefined,"placeGallery");
 cover.type="button";cover.setAttribute("aria-label","Открыть фотографии: "+place.title);
 im.src=first.image;im.alt=first.caption;im.width=first.width;im.height=first.height;
 cover.append(im,dom("span",photos.length>1?"Фото · "+photos.length:"Увеличить фото"));
 cover.onclick=()=>{
   albumState.photos=photos;
   el("archivePhotoTitle").textContent=place.title;
   showAlbumPhoto(0);
   el("archivePhoto").showModal();
 };
 const caption=dom("figcaption",first.caption);
 if(first.credit)caption.append(dom("br"),photoCredit(first));
 fig.append(cover,caption);host.append(fig);
}
function ratingStars(place){return "★".repeat(place.rating.stars)}
function placeRating(host,place){
 if(!place.rating)return;
 const r=place.rating;
 const stars=dom("strong",ratingStars(place),"ratingStars");
 stars.setAttribute("aria-label",r.stars+" из 3 звёзд атласа");
 host.append(stars,dom("p","Яндекс Карты · "+r.score.toFixed(1).replace(".",",")+" из 5 · "+
   r.votes.toLocaleString("ru-RU")+" оценок · сверено "+r.checked,"key"),link("Карточки и оценки ↗",r.source));
}

const shubinData=D.media.shubinLegend;
const shubinStatuses={
 standing:"Сохранилось",reused:"Новое назначение",ruins:"Руины",lost:"Утрачено",
 mixed:"Сохранилось частично",unknown:"Требует уточнения",square:"Историческая площадь",empty:"Без подписи",
};
const shubinState={open:false,view:"old",entry:null,matches:shubinData.entries,hits:[]};
const shubinCode=entry=>/^\d+$/.test(entry.key)?"№"+entry.key:entry.key;
const shubinFold=text=>text.toLowerCase().replaceAll("ё","е").replace(/[^а-яa-z0-9]+/g," ").trim();

function initShubinLegend(){
 const filter=el("shubinFilter"),search=el("shubinSearch");
 for(const [value,title] of Object.entries(shubinStatuses))filter.add(new Option(title,value));
 const update=()=>{renderShubinList();redraw()};
 filter.onchange=update;search.oninput=update;
 search.onkeydown=event=>{
   if(event.key==="Enter"&&shubinState.matches.length===1){
     event.preventDefault();selectShubin(shubinState.matches[0],true);
   }
 };
 el("shubinOpen").onclick=()=>shubinState.open?closeShubin():openShubin();
 el("shubinClose").onclick=()=>{
   closeShubin();
   if(planState.plan?.id==="shubin"){showHistoryControls(true);el("shubinOpen").focus()}
   else el("historyToggle").focus();
 };
}

function syncShubinPlan(key){
 el("shubinOpen").hidden=key!=="shubin";
 if(!shubinState.open)return;
 if(key==="shubin")shubinState.view="old";
 else if(!(key===""&&shubinState.view==="modern"))closeShubin();
 renderShubinCard();
}
function closeShubin(){
 if(!shubinState.open)return;
 shubinState.open=false;shubinState.hits=[];
 el("shubinLegend").hidden=true;
 el("shubinOpen").setAttribute("aria-expanded","false");
 redraw();
}
function openShubin(entry=null){
 if(mapIn3d)setMapMode(false);
 if(app.tab!=="places")setTab("places",false);
 if(app.lens!=="base")setLens("base");
 state.place=null;state.selected=null;selectedHouse=null;
 updateCard();
 shubinState.view="old";shubinState.entry=entry;
 shubinState.open=true;el("shubinLegend").hidden=false;
 el("shubinOpen").setAttribute("aria-expanded","true");
 if(planState.plan?.id!=="shubin")setHistoricPlan("shubin");
 if(mobile()){panel(false);showHistoryControls(false)}
 el("shubinSearch").value="";el("shubinFilter").value="";
 renderShubinList();renderShubinCard();
 if(entry)focusShubin(entry);
 redraw();
}

function renderShubinList(){
 const query=shubinFold(el("shubinSearch").value);
 const status=el("shubinFilter").value;
 const hit=entry=>{
   if(status&&entry.status!==status)return false;
   if(!query)return true;
   if(/^\d+$/.test(query))return Number(entry.key)===Number(query);
   return shubinFold([entry.key,entry.title,entry.address||""].join(" ")).includes(query);
 };
 shubinState.matches=shubinData.entries.filter(hit);
 const host=el("shubinResults");
 host.replaceChildren();
 el("shubinCount").textContent="Найдено "+shubinState.matches.length+" из "+shubinData.entries.length;
 for(const entry of shubinState.matches){
   const row=btn(), caption=dom("span");
   row.className="shubinRow";row.dataset.key=entry.key;
   row.setAttribute("aria-pressed",String(entry===shubinState.entry));
   caption.append(dom("b",entry.title),dom("small",shubinStatuses[entry.status]));
   row.append(dom("span",shubinCode(entry),"shubinCode"),caption);
   row.onclick=()=>selectShubin(entry,true);
   host.append(row);
 }
 if(!shubinState.matches.length)host.append(dom("p","Совпадений нет.","key"));
}
function selectShubin(entry,move){
 shubinState.entry=entry;
 for(const row of el("shubinResults").querySelectorAll("button"))row.setAttribute("aria-pressed",String(row.dataset.key===entry.key));
 renderShubinCard();
 if(move)focusShubin(entry);
 el("announcement").textContent=entry.title;
 redraw();
}
function shubinPoint(entry){
 return shubinState.view==="old"?entry.onPlan:entry.onMap?.point;
}
function focusShubin(entry){
 const point=shubinPoint(entry);
 if(!point)return;
 const narrow=mobile(),side=el("shubinLegend").getBoundingClientRect().width;
 const usableWidth=narrow?state.w:Math.max(230,state.w-side-32);
 const usableHeight=narrow?state.h*.49:state.h;
 const radius=shubinState.view==="modern"?entry.onMap?.radius||0:0;
 state.s=clamp(Math.min(usableWidth,usableHeight)/(radius?radius*3.15:620),.24,1.23);
 const [x,y]=world(usableWidth/2,state.h*(narrow?.27:.5));
 state.x+=point[0]-x;
 state.y+=point[1]-y;
 limitCamera();
}
function chooseShubinView(view){
 const target=shubinState.entry;
 shubinState.view=view;
 setHistoricPlan(view==="old"?"shubin":"");
 focusShubin(target);renderShubinCard();redraw();
 el("shubinCard").querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
}
function shubinReferences(entry){
 const place=byId.get(entry.place);
 const house=housesById.get(entry.place)||housesById.get(entry.geometry);
 return {place,house,temple:place?templeForPlace(place):house&&hasTempleModel(house)?house:null};
}
function openShubinCurrent(entry,model){
 const {place,house,temple}=shubinReferences(entry);
 closeShubin();setHistoricPlan("");showHistoryControls(false);
 if(place){
   setTab("places",false);go(place);
   if(model&&D.civic[place.id])showCivicView(place);
   else if(model&&temple)showTempleView(temple);
   else if(mobile())panel(true);
 }else if(house){
   showHouse(house,true);
   if(model&&temple)showTempleView(temple);
 }
}
function renderShubinCard(){
 const entry=shubinState.entry,host=el("shubinCard");
 host.hidden=!entry;host.replaceChildren();
 if(!entry)return;
 const top=dom("div",undefined,"shubinCardHead");
 top.append(dom("span",shubinCode(entry)+" · "+shubinStatuses[entry.status],"over"),
   action("К списку",()=>{shubinState.entry=null;renderShubinList();renderShubinCard();el("shubinSearch").focus();redraw()}));
 host.append(top,dom("h3",entry.title));
 if(entry.address)host.append(dom("p",entry.address,"shubinAddress"));
 host.append(dom("p",entry.text));
 const actions=dom("div",undefined,"shubinActions");
 for(const [view,name,available] of [["old","На офорте",entry.onPlan],["modern","На современной карте",entry.onMap]]){
   if(!available)continue;
   const jump=action(name,()=>chooseShubinView(view));
   jump.setAttribute("aria-pressed",String(shubinState.view===view));
   actions.append(jump);
 }
 const {place,house,temple}=shubinReferences(entry);
 if(place||house)actions.append(action(place?"Открыть карточку места":"Открыть карточку здания",()=>openShubinCurrent(entry,false)));
 if(temple||place&&D.civic[place.id])actions.append(action("Рассмотреть в 3D",()=>openShubinCurrent(entry,true)));
 if(actions.children.length)host.append(actions);
 if(entry.onMap?.radius){
   const basis=entry.mapBasis==="engraving"?"Оценка по офорту. ":"";
   host.append(dom("p",basis+"На современной карте показана приблизительная зона.","shubinCount"));
 }else if(!entry.onMap&&entry.status!=="empty")host.append(dom("p","Современная привязка пока не установлена.","shubinCount"));
 if(entry.sources.length){
   const details=dom("details");
   details.append(dom("summary","Источники"));
   const list=dom("ul");
   for(const key of entry.sources){
     const item=dom("li");item.append(link(...shubinData.sources[key]));list.append(item);
   }
   details.append(list);host.append(details);
 }
}
function appendShubinLinks(host,id){
 for(const entry of shubinData.entries.filter(item=>item.place===id||item.geometry===id)){
   host.append(action(shubinCode(entry)+" в изъяснении",()=>openShubin(entry)));
 }
}

function drawShubinPins(context){
 shubinState.hits=[];
 if(!shubinState.open)return;
 const activeEntry=shubinState.entry, focused=activeEntry&&shubinPoint(activeEntry);
 context.save();
 if(focused&&shubinState.view==="modern"&&activeEntry.onMap.radius){
   const [x,y]=xy(...focused);
   context.beginPath();context.arc(x,y,activeEntry.onMap.radius*state.s,0,Math.PI*2);
   context.fillStyle="#ce985040";context.fill();
   context.strokeStyle="#85521c";context.lineWidth=2;
   context.setLineDash([5,4]);context.stroke();context.setLineDash([]);
 }
 const order=activeEntry?[activeEntry,...shubinState.matches.filter(e=>e!==activeEntry)]:shubinState.matches;
 for(const entry of order){
   const point=shubinPoint(entry);
   if(!point)continue;
   const [x,y]=xy(...point);
   if(x<14||y<14||x>state.w-14||y>state.h-14||shubinState.hits.some(h=>Math.hypot(x-h.x,y-h.y)<24))continue;
   const selected=entry===activeEntry,r=selected?13:10;
   context.beginPath();context.arc(x,y,r,0,Math.PI*2);
   context.fillStyle=selected?"#23453e":entry.onMap?.radius&&shubinState.view==="modern"?"#f0d093":"#fff3d0";
   context.fill();context.lineWidth=selected?2.5:1.25;context.strokeStyle=selected?"#ffe6a3":"#5a4731";
   context.stroke();context.fillStyle=selected?"#fff1c4":"#382a1b";
   context.font="700 "+(selected?13:11)+"px "+font;context.textAlign="center";context.textBaseline="middle";
   context.fillText(entry.key,x,y+.4);
   shubinState.hits.push({entry,x,y,r});
 }
 context.restore();
}
function pickShubinPin(x,y){
 const hit=shubinState.hits.find(mark=>Math.hypot(mark.x-x,mark.y-y)<mark.r+5);
 if(hit)selectShubin(hit.entry,false);
}

initExplore();initDiscovery();initArchive();renderHouseList();renderLayers();renderList();updateCard();resize();openRouteFromHash();new ResizeObserver(resize).observe(canvas);

