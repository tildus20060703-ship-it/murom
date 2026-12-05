(function (T) {
"use strict";

const {nx,ny,grid}=D.terrain3d;
const bytes=atob(grid);
const heights=new Uint16Array(nx*ny);
for(let i=0;i<heights.length;i++)heights[i]=bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1);
const localX=x=>x-D.W/2, localZ=y=>y-D.H/2;
const rootHeight=70;
const riverDatum=D.river3d.datum-rootHeight, reliefScale=1.5;
function sceneElevation(meters){return riverDatum+(meters-D.river3d.datum)*reliefScale}
function elevationMeters(x,y){
 const col=clamp(x/D.W*nx-.5,0,nx-1),row=clamp(y/D.H*ny-.5,0,ny-1);
 const i=Math.min(Math.floor(col),nx-2),j=Math.min(Math.floor(row),ny-2);
 const u=col-i,v=row-j,k=j*nx+i;
 const a=heights[k],b=heights[k+1],c=heights[k+nx],d=heights[k+nx+1];
 // Interpolate on the same two triangles as PlaneGeometry.
 const h=u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
 return h/10;
}
function groundHeight(x,y){return sceneElevation(elevationMeters(x,y))}
function terrainGeometry(){
 const geometry=new T.PlaneGeometry(D.W*(nx-1)/nx,D.H*(ny-1)/ny,nx-1,ny-1);
 geometry.rotateX(-Math.PI/2);
 const vertices=geometry.attributes.position,uv=geometry.attributes.uv;
 for(let i=0;i<vertices.count;i++){
   const x=vertices.getX(i),z=vertices.getZ(i);
   vertices.setY(i,sceneElevation(heights[i]/10));
   uv.setXY(i,x/D.W+.5,.5-z/D.H);
 }
 geometry.computeVertexNormals();
 geometry.computeBoundingSphere();
 return geometry;
}

function houseGeometry(house,positions,colors,facades,owners,forceHighlight=false){
 const flat=D.features.building[house.index],ring=[];
 for(let i=0;i<flat.length-2;i+=2){
   const point=new T.Vector2(localX(flat[i]),localZ(flat[i+1]));
   if(!ring.length||!point.equals(ring.at(-1)))ring.push(point);
 }
 if(ring.length<3)return 0;
 const centerX=(house.shape.l+house.shape.r)/2,centerY=(house.shape.t+house.shape.b)/2;
 const ground=groundHeight(centerX,centerY),top=ground+house.modelHeight;
 const foot=ring.map(p=>Math.min(top-.4,groundHeight(p.x+D.W/2,p.y+D.H/2)-.15));
 const shade=hash(house.id,58);
 const wall=new T.Color(forceHighlight?"#f4bc64":house.id===styledHouseId?"#e4bf91":"#dfc49b").multiplyScalar(.86+shade*.19);
 const roof=new T.Color(forceHighlight?"#df8c39":house.type==="industrial"?"#8c9791":"#aa7355").multiplyScalar(.84+shade*.26);
 let count=0;
 function triangle(a,ay,b,by,c,cy,tone,uv=[0,0,0,0,0,0,0,0,0]){
   positions.push(a.x,ay,a.y,b.x,by,b.y,c.x,cy,c.y);
   for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
   facades.push(...uv);
   owners?.push(house);
   count++;
 }
 if(house.id===styledHouseId){
   for(const {ring:face,color} of styledHouseRoof){
     const verts=face.map(([x,y])=>new T.Vector2(localX(x),localZ(y)));
     const tone=new T.Color(forceHighlight?"#e7ac5b":color);
     for(let i=1;i<verts.length-1;i++){
       triangle(verts[0],top+face[0][2],verts[i+1],top+face[i+1][2],verts[i],top+face[i][2],tone);
     }
   }
 }else for(const [a,b,c] of T.ShapeUtils.triangulateShape(ring,[])){
   const p=ring[a],q=ring[b],r=ring[c];
   if((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x)>0)triangle(p,top,r,top,q,top,roof);
   else triangle(p,top,q,top,r,top,roof);
 }
 const ccw=T.ShapeUtils.area(ring)>0;
 const groundFloor=Math.min(1.05,house.modelHeight*.25);
 const stories=clamp(Math.round(house.levels||((house.modelHeight-.4)/3.4)),1,26);
 const storyAt=height=>(height-ground-groundFloor)*stories/(house.modelHeight-groundFloor);
 const solid=["garage","garages","roof","shed","service","warehouse"].includes(house.type);
 for(let i=0;i<ring.length;i++){
   const j=(i+1)%ring.length,[a,b]=ccw?[i,j]:[j,i],p=ring[a],q=ring[b];
   const edge=p.distanceTo(q),bays=solid||edge<3?0:Math.max(1,Math.round(edge/3.25));
   const pattern=bays>0?(house.type==="industrial" ? .32 : 1):0;
   const near=storyAt(foot[a]),far=storyAt(foot[b]);
   triangle(p,foot[a],q,foot[b],p,top,wall,[0,near,pattern,bays,far,pattern,0,stories,pattern]);
   triangle(q,foot[b],q,top,p,top,wall,[bays,far,pattern,bays,stories,pattern,0,stories,pattern]);
 }
 return count;
}
function coloredMesh(geometryData,material){
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",new T.Float32BufferAttribute(geometryData.positions,3));
 geometry.setAttribute("color",new T.Float32BufferAttribute(geometryData.colors,3));
 geometry.setAttribute("facade",new T.Float32BufferAttribute(geometryData.facades,3));
 geometry.computeVertexNormals();
 geometry.computeBoundingSphere();
 return new T.Mesh(geometry,material);
}
function setWindowMaterial(material,detail){
 material.onBeforeCompile=shader=>{
   shader.uniforms.windowDetail=detail;
   shader.vertexShader="attribute vec3 facade; varying vec3 facadePosition;\n"+shader.vertexShader
     .replace("#include <begin_vertex>","#include <begin_vertex>\nfacadePosition=facade;");
   shader.fragmentShader="uniform float windowDetail; varying vec3 facadePosition;\n"+shader.fragmentShader
     .replace("#include <color_fragment>",`#include <color_fragment>
       vec2 facadeCell = fract(facadePosition.xy)-vec2(0.5);
       vec2 windowWidth = vec2(0.18*facadePosition.z+0.025,0.24);
       vec2 edgeDistance = windowWidth-abs(facadeCell);
       vec2 pixelWidth = clamp(fwidth(facadePosition.xy)*0.70,vec2(0.022),vec2(0.14));
       vec2 sides = smoothstep(-pixelWidth,pixelWidth,edgeDistance);
       float visibleWindow = sides.x*sides.y*step(0.1,facadePosition.z)*step(0.0,facadePosition.y);
       float reflection = clamp((facadeCell.y+0.18)*0.7,0.0,0.26);
       float mullion = 1.0-smoothstep(0.025,0.075,abs(facadeCell.x));
       vec3 glazing = mix(vec3(0.06,0.12,0.16),vec3(0.23,0.35,0.39),reflection+0.20*mullion);
       diffuseColor.rgb = mix(diffuseColor.rgb,glazing,visibleWindow*windowDetail*0.94);
     `);
 };
}

function buildRiverModel(key){
 const model=new T.Group();
 for(const [rgb,positions] of D.river3d.models[key]){
   const geo=new T.BufferGeometry();
   const vertices=new T.Float32BufferAttribute(positions,3);
   geo.setAttribute("position",vertices);
   geo.computeVertexNormals();
   const color=new T.Color().setRGB(...rgb,T.SRGBColorSpace);
   model.add(new T.Mesh(geo,new T.MeshLambertMaterial({color,side:T.DoubleSide})));
 }
 return model;
}

function buildDockGangway(dock){
 const group=new T.Group(),c=Math.cos(dock.yaw),s=Math.sin(dock.yaw);
 const start=new T.Vector3(localX(dock.x-5.44*c),riverDatum+.55,localZ(dock.y+5.44*s));
 const [x,z]=dock.landing;
 const end=new T.Vector3(localX(x),groundHeight(x,z)+.14,localZ(z));
 const middle=start.clone().lerp(end,.46);
 middle.y=Math.max(riverDatum+.32,groundHeight(middle.x+D.W/2,middle.z+D.H/2)+.12);
 const boards=new T.MeshLambertMaterial({color:"#a49278"});
 const metal=new T.MeshLambertMaterial({color:"#e4e6e1"});
 const float=new T.MeshLambertMaterial({color:"#7c8a90"});
 const up=new T.Vector3(0,1,0);
 for(const [a,b] of [[start,middle],[middle,end]]){
   const direction=b.clone().sub(a),length=direction.length();
   const transverse=new T.Vector3(direction.z,0,-direction.x).normalize();
   const plank=new T.Mesh(new T.BoxGeometry(2.35,.20,length+.20),boards);
   plank.position.copy(a).lerp(b,.5);
   const normal=direction.clone().cross(transverse).normalize();
   plank.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(transverse,normal,direction.normalize()));
   group.add(plank);
   const count=Math.ceil(length/1.85);
   for(const side of [-1,1]){
     const edge=transverse.clone().multiplyScalar(side*1.10);
     const pipe=new T.Mesh(new T.CylinderGeometry(.044,.044,length+.10,6),metal);
     pipe.position.copy(plank.position).add(edge).addScaledVector(up,.90);
     pipe.quaternion.setFromUnitVectors(up,direction);
     group.add(pipe);
     for(let i=0;i<=count;i++){
       const upright=new T.Mesh(new T.BoxGeometry(.075,.9,.075),metal);
       upright.position.copy(a).lerp(b,i/count).add(edge).addScaledVector(up,.45);
       group.add(upright);
     }
   }
 }
 const floatDeck=new T.Mesh(new T.BoxGeometry(3.2,.44,3.45),float);
 floatDeck.position.copy(middle).addScaledVector(up,-.28);
 floatDeck.rotation.y=dock.yaw;
 group.add(floatDeck);
 return group;
}

function dockSign(){
 const canvas=document.createElement("canvas");canvas.width=512;canvas.height=92;
 const ctx=canvas.getContext("2d");
 ctx.fillStyle="#3d73a3";ctx.fillRect(0,0,512,92);
 ctx.fillStyle="#fff5e0";ctx.font="bold 73px Georgia";ctx.textAlign="center";ctx.textBaseline="middle";
 ctx.fillText("МУРОМ",256,48);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 const mesh=new T.Mesh(new T.PlaneGeometry(6,.78),new T.MeshBasicMaterial({map}));
 mesh.position.set(4.56,3.49,0);mesh.rotation.y=Math.PI/2;
 return mesh;
}
function riverTrack(track){
 const points=track.points,cumulative=[0];
 for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(
   points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
 const total=cumulative.at(-1),travel=total/track.speed,turn=11,period=2*(travel+turn);
 const initial=track.direction>0?track.start*travel:travel+turn+(1-track.start)*travel;
 function at(distance){
   const d=clamp(distance,0,total);
   let low=0,high=points.length-1;
   while(high-low>1){const i=(high+low)>>1;if(cumulative[i]<=d)low=i;else high=i}
   const a=points[low],b=points[high],u=(d-cumulative[low])/(cumulative[high]-cumulative[low]);
   return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
 }
 function pose(seconds){
   const clock=((initial+seconds)%period+period)%period;
   const reverse=clock>=travel+turn,phase=clock%(travel+turn);
   const distance=reverse?total-Math.min(phase,travel)*track.speed:Math.min(phase,travel)*track.speed;
   const [x,y]=at(distance),a=at(distance-28),b=at(distance+28);
   const swivel=clamp((phase-travel)/turn,0,1);
   const yaw=Math.atan2(a[0]-b[0],a[1]-b[1])+(reverse?Math.PI:0)+Math.PI*swivel;
   // The endpoints are outside the central view and remain well inside the channel.
   const lateral=9*Math.sin(swivel*Math.PI)*(reverse?1:-1);
   return {x:x+lateral,y,yaw,speed:swivel?0:track.speed};
 }
 return pose;
}
function createWake(){
 const pieces=14,geometry=new T.BufferGeometry();
 const positions=new Float32Array((pieces+1)*4*3),rgba=new Float32Array((pieces+1)*4*4),indices=[];
 for(let i=0;i<=pieces;i++){
   for(let j=0;j<4;j++){
     const k=i*4+j;
     rgba.set([.58,.77,.88,.55*((1-i/(pieces+1))**1.6)],k*4);
   }
   if(i<pieces){
     const a=i*4,b=a+4;
     indices.push(a,b,a+1,b,b+1,a+1,a+2,b+2,a+3,b+2,b+3,a+3);
   }
 }
 geometry.setIndex(indices);
 geometry.setAttribute("position",new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
 geometry.setAttribute("color",new T.BufferAttribute(rgba,4));
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
   transparent:true,vertexColors:true,opacity:.86,depthWrite:false,side:T.DoubleSide,
 }));
 mesh.frustumCulled=false;
 function update(pose,seconds,tail){
   const now=pose(seconds);
   mesh.visible=now.speed>0;
   for(let i=0;i<=pieces;i++){
     const {x,y,yaw}=pose(seconds-i*(tail*.095+.42));
     const spread=(tail*.10)+i*(tail*.024+.34),width=.6+tail*.014+i*.052;
     const endX=x+Math.sin(yaw)*tail,endY=y+Math.cos(yaw)*tail;
     const c=Math.cos(yaw),s=Math.sin(yaw);
     for(const [j,offset] of [-(spread+width),-spread,spread,spread+width].entries()){
       const u=endX+c*offset,v=endY-s*offset;
       geometry.attributes.position.setXYZ(i*4+j,localX(u),Math.max(riverDatum,groundHeight(u,v))+.13,localZ(v));
     }
   }
   geometry.attributes.position.needsUpdate=true;
 }
 return {mesh,update};
}
function createRiverScene(scene,render){
 const group=new T.Group(),dock=D.river3d.pontoon,mooring=buildRiverModel("pontoon");
 mooring.position.set(localX(dock.x),riverDatum,localZ(dock.y));
 mooring.rotation.y=dock.yaw;
 mooring.add(dockSign());
 const gangway=buildDockGangway(dock);
 group.add(mooring,gangway);
 scene.add(group);
 const dockMeshes=[...mooring.children,...gangway.children],pickable=[];
 for(const mesh of dockMeshes)mesh.userData.place=byId.get(dock.id);
 const dockBox=new T.Box3().setFromObject(mooring).union(new T.Box3().setFromObject(gangway));
 const tail={tram:13.4,cruise:44.8,meteor:17.4};
 const fleet=D.river3d.tracks.map(track=>{
   const model=buildRiverModel(track.model),wake=createWake();
   group.add(model,wake.mesh);
   return {model,wake,pose:riverTrack(track),tail:tail[track.model],type:track.model};
 });
 const bounds=new T.Box3();
 for(const track of D.river3d.tracks)for(const [x,y] of track.points)bounds.expandByPoint(new T.Vector3(localX(x),0,localZ(y)));
 bounds.expandByScalar(115);
 const button=el("pauseShips");
 let paused=matchMedia("(prefers-reduced-motion: reduce)").matches;
 let frame=0,last=0,seconds=0,visible=false;
 function placeFleet(){
   for(const {model,wake,pose,type,tail:m} of fleet){
     const {x,y,yaw,speed}=pose(seconds);
     const lifted=type==="meteor"&&speed ? .58 : 0;
     const bob=paused?0:Math.sin(seconds*1.42+m)*.13;
     model.position.set(localX(x),Math.max(riverDatum,groundHeight(x,y))+lifted+bob,localZ(y));
     model.rotation.set(0,yaw,0);
     wake.update(pose,seconds,m);
   }
 }
 function moving(){return mapIn3d&&visible&&!paused&&!document.hidden}
 function schedule(){if(moving()&&!frame)frame=requestAnimationFrame(tick)}
 function tick(time){
   frame=0;
   if(!moving()){last=0;return}
   if(!last)last=time;
   if(time-last>=46){
     seconds+=Math.min(160,time-last)/1000;last=time;
     placeFleet();
     render();
   }
   schedule();
 }
 function commitPause(){
   button.setAttribute("aria-pressed",String(paused));
   button.textContent=paused?"Запустить суда":"Пауза судов";
   last=0;redraw();schedule();
 }
 button.onclick=()=>{paused=!paused;commitPause()};
 document.addEventListener("visibilitychange",()=>{last=0;schedule()});
 commitPause();placeFleet();
 function update(transport,frustum){
   group.visible=transport;
   visible=transport&&frustum.intersectsBox(bounds);
   if(!visible)last=0;
   schedule();
   pickable.length=0;
   if(transport&&frustum.intersectsBox(dockBox)){
     pickable.push(...dockMeshes);
     return [dock.id,dockBox];
   }
 }
 return {update,pickable};
}

const createTemples=(()=>{
 const THREE=T;
 
// The dimensions and orientations below are cinematic approximations fitted to
// the saved OpenStreetMap footprints. Nothing is loaded from the network.
const palette = {
  lime: [0xe6e4d5, .88], calcareous: [0xc7c1ae, .91], trim: [0xf0eadb, .85],
  stone: [0x979d98, .94], dark: [0x233137, .63], ink: [0x314044, .53],
  iron: [0x263839, .46], charcoal: [0x263035, .55],
  gilt: [0xd7a84a, .31, .48], cut: [0x423a2b, .86], bell: [0x8b6336, .47, .29],
  ochre: [0xbc7b3d, .88], ochreDark: [0x9e5a2d, .94], green: [0x416552, .65],
  yellow: [0xe2b04e, .85], pavement: [0x434948, .93], concrete: [0xcdc6b6, .88],
  rail: [0x7f8a82, .58, .16], cable: [0xb2bbb2, .55, .25],
  stripe: [0xf1e6be, .88], tileA: [0x496d5c, .58], tileB: [0x7c6c32, .57]
};

function model(scene, label, origin, yaw, materials) {
  const batches = new Map();
  const matrix = new THREE.Matrix4();
  const root = new THREE.Group();
  root.name = label;
  root.position.set(origin.x, origin.y, origin.z);
  root.rotation.y = yaw;
  scene.add(root);

  function push(name, input, x, y, z, rotation = null) {
    const geom = input.index ? input.toNonIndexed() : input.clone();
    matrix.makeRotationFromQuaternion(rotation ?? new THREE.Quaternion()).setPosition(x, y, z);
    geom.applyMatrix4(matrix);
    if (!batches.has(name)) batches.set(name, []);
    batches.get(name).push(geom);
    input.dispose();
  }
  function box(name, x, y, z, w, h, d, yaw = 0) {
    push(name, new THREE.BoxGeometry(w, h, d), x, y, z, yaw ? new THREE.Quaternion().setFromAxisAngle(UP, yaw) : null);
  }
  function cylinder(name, x, y, z, r0, r1, h, sides = 16, yaw = 0) {
    push(name, new THREE.CylinderGeometry(r1,r0,h,sides),x,y,z,yaw?new THREE.Quaternion().setFromAxisAngle(UP,yaw):null);
  }
  function line(name, a, b, width, rectangular = false, depth = width) {
    const delta = new THREE.Vector3(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
    const length = delta.length();
    if (length < .001) return;
    const rotation = new THREE.Quaternion().setFromUnitVectors(UP,delta.normalize());
    const geo = rectangular ? new THREE.BoxGeometry(width,length,depth) : new THREE.CylinderGeometry(width/2,width/2,length,7);
    push(name,geo,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,rotation);
  }
  function placeShape(name, points, x, y, z, yaw, depth) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0],points[0][1]);
    points.slice(1).forEach(([u,v])=>shape.lineTo(u,v));
    shape.closePath();
    const geometry=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:4});
    push(name,geometry,x,y,z,new THREE.Quaternion().setFromAxisAngle(UP,yaw));
  }
  function radial(name, x, y, z, profile, radius, h, sides=20) {
    const points=profile.map(([r,t])=>new THREE.Vector2(r*radius,t*h));
    push(name,new THREE.LatheGeometry(points,sides),x,y,z);
  }
  function finish() {
    for(const [name,geometries] of batches) {
      const size=geometries.reduce((n,g)=>n+g.attributes.position.array.length,0);
      const pos=new Float32Array(size), norm=new Float32Array(size);
      const uv=materials[name].map?new Float32Array(size/3*2):null;
      let offset=0;
      for(const g of geometries) {
        pos.set(g.attributes.position.array,offset);
        norm.set(g.attributes.normal.array,offset);
        if(uv&&g.attributes.uv)uv.set(g.attributes.uv.array,offset/3*2);
        offset+=g.attributes.position.array.length;
        g.dispose();
      }
      const merged=new THREE.BufferGeometry();
      merged.setAttribute("position",new THREE.BufferAttribute(pos,3));
      merged.setAttribute("normal",new THREE.BufferAttribute(norm,3));
      if(uv)merged.setAttribute("uv",new THREE.BufferAttribute(uv,2));
      merged.computeBoundingSphere();
      const mesh=new THREE.Mesh(merged,materials[name]);
      mesh.name=label+" / "+name;
      mesh.castShadow=true;
      mesh.receiveShadow=true;
      root.add(mesh);
    }
    return root;
  }
  return {box,cylinder,line,placeShape,radial,finish,part:push};
}
const UP=new THREE.Vector3(0,1,0);
const face=(side, w, d, pad=0)=>[
  [0,d/2+pad,0],[w/2+pad,0,Math.PI/2],[0,-d/2-pad,Math.PI],[-w/2-pad,0,-Math.PI/2]
][side];

function surfaceXY(f,u,y,v=0) {
  const c=Math.cos(f[2]),s=Math.sin(f[2]);
  return [f[0]+u*c+v*s,y,f[1]-u*s+v*c];
}
function fbox(m,color,f,u,y,w,h,d,v=0) {
  const [x,yy,z]=surfaceXY(f,u,y,v);
  m.box(color,x,yy,z,w,h,d,f[2]);
}
function fline(m,color,f,u,v,uu,vv,width,out=.015) {
  m.line(color,surfaceXY(f,u,v,out),surfaceXY(f,uu,vv,out),width);
}
function archPoints(w,h) {
  const r=w/2, mid=h-r, p=[[-r,0],[r,0]];
  for(let i=0;i<=12;i++) {const t=Math.PI*i/12;p.push([r*Math.cos(t),mid+r*Math.sin(t)]);}
  return p;
}
function archPlate(m,color,f,u,base,w,h,out=.04,depth=.08) {
  const [x,y,z]=surfaceXY(f,u,base,out);
  m.placeShape(color,archPoints(w,h),x,y,z,f[2],depth);
}
function archWindow(m,f,u,base,w,h,{border="trim",glass="dark",bars=true,thin=.13}={}) {
  archPlate(m,border,f,u,base-thin,w+thin*2,h+thin*2,.015,.15);
  archPlate(m,glass,f,u,base,w,h,.18,.035);
  fbox(m,border,f,u,base-.04,w+.18,.12,.24,.11);
  if(bars) {
    fline(m,border,f,u,base+.1,u,base+h-.15,.055,.235);
    for(const hh of [.29,.55,.75])fline(m,border,f,u-w*.44,base+hh*h,u+w*.44,base+hh*h,.052,.235);
  }
}
function cross(m,x,y,z,size,color="gilt") {
  m.line(color,[x,y,z],[x,y+size,z],size*.045);
  m.line(color,[x-size*.27,y+size*.62,z],[x+size*.27,y+size*.62,z],size*.046);
  m.line(color,[x,y+size*.62,z-size*.27],[x,y+size*.62,z+size*.27],size*.046);
  m.line(color,[x-size*.13,y+size*.85,z],[x+size*.13,y+size*.85,z],size*.033);
  m.line(color,[x-size*.19,y+size*.25,z],[x+size*.19,y+size*.33,z],size*.033);
}

function civicKit(){
  return {model,fbox,fline,archWindow,archPlate,hipRoof,orientedFootprint,surfaceFinish};
}

const onionProfile=[[0,0],[.52,0],[.74,.10],[.93,.28],[1,.44],[.96,.57],[.82,.69],[.58,.81],[.30,.90],[.14,.96],[.04,1],[0,1]];
function onion(m,x,y,z,r,h,roof,stars=false) {
  m.radial(roof,x,y,z,onionProfile,r,h,24);
  if(stars) {
    for(let row=0;row<3;row++) for(let i=0;i<10;i++) {
      const t=Math.PI*(i+row*.5)/5, hh=.29+row*.19, rr=[.96,.99,.78][row]*r;
      m.cylinder("gilt",x+rr*Math.cos(t),y+h*hh,z+rr*Math.sin(t),.058,.058,.10,5);
    }
  }
  m.cylinder("gilt",x,y+h,z,.10,.09,.19,10);
  cross(m,x,y+h+.10,z,r*.99);
}
function drum(m,x,y,z,r,height,roof,drumColor="lime",stars=false) {
  m.cylinder("calcareous",x,y+.15,z,r*1.09,r*1.09,.3,18);
  m.cylinder(drumColor,x,y+.30+height/2,z,r,r,height,20);
  m.cylinder("trim",x,y+.37+height,z,r*1.07,r*1.10,.32,20);
  for(let i=0;i<8;i++) {
    const t=i*Math.PI/4, c=Math.cos(t),s=Math.sin(t), f=[x+r*c,z+r*s,Math.atan2(c,s)];
    archWindow(m,f,0,y+.59,r*.27,height*.62,{glass:"ink",border:drumColor,bars:false,thin:.065});
  }
  onion(m,x,y+height+.51,z,r*1.17,r*1.49,roof,stars);
}

function tower(scene,a,mats) {
  const m=model(scene,"Ермаковская водонапорная башня",a,.38,mats);
  const w=10.3,d=9.5,h=18.4;
  m.box("stone",0,.4,0,w+.66,.8,d+.66);
  m.box("ochre",0,h/2+.45,0,w,h,d);
  for (const [level,width,height,name] of [[.80,.16,.26,"trim"],[5.35,.28,.18,"calcareous"],[6.05,.34,.25,"trim"],[11.63,.30,.38,"trim"],[12.0,.19,.18,"calcareous"],[16.45,.29,.38,"trim"],[18.36,.45,.37,"trim"],[18.73,.27,.17,"calcareous"]]){
    m.box(name,0,level,0,w+width,height,d+width);
  }
  for(let side=0;side<4;side++) {
    const f=face(side,w,d),fw=side%2?d:w;
    for(const x of [-fw/2+.30,fw/2-.30]) {
      fbox(m,"ochreDark",f,x,3.0,.42,4.55,.16,.05);
      fbox(m,"trim",f,x,9.03,.21,5.24,.13,.05);
      fbox(m,"ochreDark",f,x,14.35,.22,4.47,.13,.04);
    }
    for(const u of [-fw*.28,0,fw*.28]) {
      archWindow(m,f,u,1.25,(u===0&&side===0)?1.62:1.12,(u===0&&side===0)?3.8:3.17);
      archWindow(m,f,u,7.23,1.10,3.42);
      for(const dx of [-.33,.33])archWindow(m,f,u+dx,13.07,.55,2.16,{thin:.085});
      archWindow(m,f,u,17.37,.81,.58,{bars:false,thin:.092});
      fbox(m,"trim",f,u,6.85,1.65,.13,.25,.02);
      fbox(m,"calcareous",f,u,12.73,1.38,.10,.15,.01);
    }
    for(const u of [-fw*.40,0,fw*.40])fbox(m,"ochre",f,u,19.06,.59,.60,.47,-.19);
    fline(m,"green",f,-fw*.49,19.27,fw*.49,19.27,.065,.025);
  }
  m.cylinder("green",0,18.91,0,5.15,4.64,.36,4,Math.PI/4);
  m.cylinder("ochre",0,20.15,0,2.18,2.18,2.88,8,Math.PI/8);
  for(let i=0;i<8;i++) {
    const t=i*Math.PI/4;
    archWindow(m,[1.99*Math.sin(t),1.99*Math.cos(t),t],0,19.12,.64,1.76,{thin:.10});
  }
  m.cylinder("calcareous",0,21.65,0,2.35,2.35,.18,8,Math.PI/8);
  m.cylinder("green",0,22.0,0,2.33,1.48,.6,8,Math.PI/8);
  m.cylinder("green",0,22.37,0,1.50,.25,.25,8,Math.PI/8);
  m.cylinder("iron",0,24.34,0,.09,.018,3.65,8);
  return m.finish();
}

function roofMedallions(m,w,d,eaves,churchColor,num=3) {
  for(let side=0;side<4;side++) {
    const f=face(side,w,d,.014), width=side%2?d:w;
    for(let i=0;i<num;i++) {
      const u=(i-(num-1)/2)*width/num, span=width/num+.28;
      archPlate(m,churchColor,f,u,eaves-.65,span,span*.49+.76,0,.24);
      archPlate(m,"trim",f,u,eaves-.23,span*.85,span*.42+.28,.26,.09);
      archPlate(m,churchColor,f,u,eaves-.17,span*.70,span*.35+.20,.37,.08);
    }
  }
}
function cathedralBody(m,{w,d,y=0,h=12,color="lime",roof="charcoal",paintedRoof=false,stars=false,tiles=false}) {
  m.box("calcareous",0,y+.38,0,w+.45,.72,d+.45);
  m.box(color,0,y+h*.5,0,w,h,d);
  m.box("trim",0,y+h-.60,0,w+.42,.19,d+.42);
  m.box("calcareous",0,y+h-.20,0,w+.61,.24,d+.61);
  if(paintedRoof)hipRoof(m,0,y+h-.2,0,w+.9,d+.9,3.5);
  else m.cylinder(roof,0,y+h+1.17,0,Math.max(w,d)*.71,Math.max(w,d)*.34,2.8,4,Math.PI/4);
  roofMedallions(m,w,d,y+h,color);
  for(let side=0;side<4;side++) {
    const f=face(side,w,d),fw=side%2?d:w;
    for(const u of [-.42,-.15,.15,.42].map(n=>n*fw)){
      fbox(m,"trim",f,u,y+h*.54,.35,h*.78,.26,.028);
      fbox(m,"calcareous",f,u,y+h*.17,.47,.34,.36,.02);
      fbox(m,"trim",f,u,y+h*.90,.54,.25,.37,.04);
    }
    for(const u of [-.28,0,.28].map(n=>n*fw)){
      archWindow(m,f,u,y+h*.31,w*.058,h*.25,{thin:.14});
      archWindow(m,f,u,y+h*.67,w*.04,h*.165,{thin:.11,bars:false});
    }
    for(let j=0;j<Math.floor(fw/.7);j++) {
      const u=-fw/2+.48+j*.7;
      if(u>fw/2-.4)break;
      fbox(m,"trim",f,u,y+h-.91,.24,.17,.19,.025);
      if(tiles) {
        const [x,yy,z]=surfaceXY(f,u,y+h-1.39,.16);
        const diamond=[[0,0],[.22,.17],[0,.34],[-.22,.17]];
        m.placeShape(j%3===1?"tileB":"tileA",diamond,x,yy,z,f[2],.04);
      }
    }
  }
  for(const [x,z] of [[-.19*w,-.23*d],[.19*w,-.23*d],[-.19*w,.23*d],[.19*w,.23*d]])drum(m,x,y+h+1.05,z,w*.081,h*.22,roof,"lime",stars);
  drum(m,0,y+h+2.17,0,w*.115,h*.24,roof,"lime",stars);
}
function apses(m,w,d,r,wall,roof) {
  for(const offset of [-.28,0,.28]) {
    const z=d*offset, rr=offset===0?r:r*.75, x=w*.46, h=offset===0?6.05:5.03;
    m.cylinder(wall,x,h*.50,z,rr,rr,h,16);
    m.cylinder("trim",x,h-.1,z,rr*1.04,rr*1.04,.22,16);
    m.cylinder(roof,x,h+.43,z,rr*1.06,rr*.40,.84,16);
    archWindow(m,[x+rr,z,Math.PI/2],0,h*.41,rr*.40,h*.28,{thin:.073,bars:false});
  }
}

function bellTent(m,x,z,w,base,color,roof,belltall=7.5,painted=false) {
  m.box(color,x,base*.49,z,w,base,w);
  m.box("trim",x,base-.22,z,w+.48,.40,w+.48);
  m.cylinder(color,x,base+2.16,z,w*.54,w*.54,4.20,8,Math.PI/8);
  m.cylinder("calcareous",x,base+4.18,z,w*.60,w*.60,.26,8,Math.PI/8);
  for(let i=0;i<8;i++) {
    const t=i*Math.PI/4, f=[x+w*.498*Math.sin(t),z+w*.498*Math.cos(t),t];
    archWindow(m,f,0,base+.87,w*.32,2.62,{thin:.19,bars:false,glass:"ink"});
    for(const u of [-.19*w,.19*w])fbox(m,"trim",f,u,base+2.19,.18,2.63,.23,.04);
    for(const u of [-.12*w,-.04*w,.04*w,.12*w])fbox(m,"trim",f,u,base+.86,.073,.49,.14,.24);
  }
  m.cylinder(painted?"lime":roof,x,base+4.38+belltall/2,z,w*.56,.42,belltall,8,Math.PI/8);
  if(painted){
    m.cylinder("green",x,base+4.48,z,w*.575,w*.54,.39,8,Math.PI/8);
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4+.392699,sin=Math.sin(angle),cos=Math.cos(angle);
      m.line("calcareous",[x+w*.56*sin,base+4.56,z+w*.56*cos],
        [x+.42*sin,base+4.38+belltall,z+.42*cos],.065);
    }
  }
  m.cylinder("trim",x,base+4.42+belltall,z,.73,.68,.32,12);
  onion(m,x,base+4.7+belltall,z,.79,1.08,painted?"gilt":roof);
}

function trinity(scene,a,mats,openGate) {
  const main=model(scene,"Троицкий собор",a,.38,mats);
  cathedralBody(main,{w:17.2,d:15,h:12.6,color:"lime",tiles:true});
  apses(main,17.2,15,3.25,"lime","charcoal");
  main.finish();
  const gate=model(scene,"Казанская надвратная церковь и колокольня",{x:8202,z:6533,y:a.y-.23},.42,mats);
  if(openGate)openGate(gate,15.4,6.9,8.8);
  else gate.box("lime",-2.8,4.4,0,15.4,8.8,6.9);
  gate.box("trim",-2.8,8.76,0,16.0,.45,7.46);
  hipRoof(gate,-2.8,8.80,0,16.0,7.46,1.63,"green");
  for(const side of [-1,1]){
    const f=[-2.8,side*3.48,side>0?0:Math.PI];
    for(const x of openGate?[-side*4.5]:[-4.5,2.8])archWindow(gate,f,x,.19,2.47,4.26,{bars:false,thin:.24});
    for(const x of [-5.7,-2.4,.9,4.8])fbox(gate,"trim",f,x,6.26,.36,4.3,.24,.04);
  }
  bellTent(gate,-4.9,0,6.4,9.04,"lime","charcoal",7.25,true);
  bellTent(gate,3.7,0,5.28,8.52,"lime","charcoal",5.6,true);
  return gate.finish();
}
function annunciation(scene,a,mats) {
  const m=model(scene,"Благовещенский собор",a,.307,mats);
  cathedralBody(m,{w:22.6,d:21.3,h:14.55,color:"lime",stars:true});
  apses(m,22.6,21.3,3.54,"lime","charcoal");
  bellTent(m,-11.2,12.9,8.52,13.2,"lime","charcoal",8.8);
  m.box("lime",1.15,3.35,14.15,8.44,6.70,7.5);
  m.cylinder("charcoal",1.15,9.2,14.15,5.9,.44,5.8,4,Math.PI/4);
  m.cylinder("trim",1.15,12.17,14.15,.60,.50,.36,12);
  for(const offset of [-3.05,3.05]){
    m.cylinder("charcoal",1.15+offset,8.08,15.45,2.50,.23,3.00,4,Math.PI/4);
    m.cylinder("trim",1.15+offset,9.71,15.45,.30,.23,.31,10);
  }
  const f=[1.15,17.96,0];
  archWindow(m,f,-1.68,.14,2.16,3.48,{bars:false,thin:.18});
  archWindow(m,f,1.68,.14,2.16,3.48,{bars:false,thin:.18});
  for(let n=0;n<4;n++)m.box("stone",1.15,.12*(n+1),20.14-.55*n,7.4,.24*(n+1),.63);
  return m.finish();
}

function footprintSize({ring}) {
  const [x0,z0,x1,z1,x2,z2]=ring;
  const first=[x1-x0,z1-z0], second=[x2-x1,z2-z1];
  const a=Math.hypot(...first), b=Math.hypot(...second);
  const [dx,dz]=a>b?first:second;
  return [Math.max(a,b),Math.min(a,b),-Math.atan2(dx<0?-dz:dz,Math.abs(dx))];
}

function hipRoof(m,x,y,z,w,d,rise,material='metalRoof') {
  const sash=Math.max(w/2-d*.24,w*.13);
  const vertices=[[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,0,d/2],[-w/2,0,d/2],[-sash,rise,0],[sash,rise,0]];
  const pos=[],uv=[];
  for(const [face,end] of [[[0,4,1],false],[[4,5,1],false],[[1,5,2],true],[[2,5,3],false],[[5,4,3],false],[[3,4,0],true]]){
    for(const i of face){
      const [px,py,pz]=vertices[i];
      pos.push(px,py,pz);
      uv.push((end?pz:px)/6,(end?px:Math.abs(pz))/4);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  m.part(material,g,x,y,z);
}

function roofTexture() {
  const size=256, canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#d0dccd';ctx.fillRect(0,0,size,size);
  let seed=783;
  for(let x=0;x<size;x+=16){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    ctx.fillStyle=`rgba(44,65,52,${(seed%23)/170})`;ctx.fillRect(x,0,16,size);
    ctx.fillStyle='rgba(239,247,230,.32)';ctx.fillRect(x,0,1.5,size);
    ctx.fillStyle='rgba(24,42,31,.43)';ctx.fillRect(x+1.5,0,1.1,size);
    ctx.fillStyle='rgba(53,63,47,.18)';ctx.fillRect(x+2,42+seed%147,13,1);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}

function orientedFootprint({ring,y}) {
  const points=[];
  for(let i=0;i<ring.length;i+=2)points.push([ring[i],ring[i+1]]);
  const edges=points.map(([x,z],i)=>[points[(i+1)%points.length][0]-x,points[(i+1)%points.length][1]-z]);
  const [dx,dz]=edges.reduce((a,b)=>Math.hypot(...a)>=Math.hypot(...b)?a:b);
  const norm=Math.hypot(dx,dz)*(dx<0?-1:1), cx=dx/norm,cz=dz/norm;
  const p=points.map(([x,z])=>[cx*x+cz*z,-cz*x+cx*z]);
  const ranges=[0,1].map(i=>[Math.min(...p.map(a=>a[i])),Math.max(...p.map(a=>a[i]))]);
  const [u,v]=ranges.map(([a,b])=>(a+b)/2);
  return {w:ranges[0][1]-ranges[0][0],d:ranges[1][1]-ranges[1][0],yaw:-Math.atan2(cz,cx),
    origin:{x:cx*u-cz*v,y,z:cz*u+cx*v}};
}

function addWoodenChurch(scene,b){
  const {w,d,yaw,origin}=orientedFootprint(b);
  const mats=Object.fromEntries(Object.entries({...palette,wood:[0x4c3b2c,.96],freshWood:[0x805f3d,.94],
    metalRoof:[0x575957,.91]}).map(([name,[color,roughness,metalness=0]])=>
    [name,new THREE.MeshStandardMaterial({color,roughness,metalness})]));
  const m=model(scene,'Церковь Сергия Радонежского',origin,yaw,mats);
  const chamber=w*.35,depth=d*.79;
  m.box('stone',0,.29,0,w*.87,.58,depth);
  m.box('wood',0,2.35,0,w*.72,4.7,depth);
  m.box('wood',w*.29,2.93,0,chamber,5.86,depth*.79);
  m.box('wood',-w*.37,2.08,0,w*.24,4.16,depth*.75);
  hipRoof(m,-w*.11,4.69,0,w*.51,depth*1.07,2.45);
  hipRoof(m,-w*.36,4.19,0,w*.24,depth*.82,1.87);
  hipRoof(m,w*.28,5.84,0,chamber*1.03,depth*.89,3.4);
  m.cylinder('wood',w*.29,9.0,0,.73,.72,1.66,10);
  onion(m,w*.29,9.83,0,.79,1.30,'iron');
  for(let y=.75;y<4.65;y+=.30)for(const dir of [-1,1]){
    m.line(y%1>.63?'wood':'freshWood',[-w*.36,y,dir*depth*.502],[w*.36,y,dir*depth*.502],.064);
  }
  for(const side of [-1,1])for(const x of [-w*.21,0,w*.21]){
    const f=[0,side*depth*.506,side>0?0:Math.PI];
    fbox(m,'freshWood',f,x,2.74,.91,1.26,.13,.055);
    fbox(m,'dark',f,x,2.74,.64,.94,.15,.092);
  }
  return m.finish();
}

function surfaceFinish(material,finish){
  const strength={plaster:.09,brick:.19,concrete:.12,metal:.13}[finish];
  material.customProgramCacheKey=()=>finish;
  material.onBeforeCompile=shader=>{
    shader.vertexShader=`varying vec3 finishPosition;\n${shader.vertexShader}`.replace('#include <project_vertex>',
      '#include <project_vertex>\nfinishPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader=`varying vec3 finishPosition;\n${shader.fragmentShader}`.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 p=finishPosition;
      float stains=sin(p.x*.88+p.z*.52)*cos(p.y*.84-p.z*.78)*.38
        +sin(p.x*4.1+p.z*3.3)*sin(p.y*1.44)*.22;
      float distanceFade=1.-smoothstep(85.,260.,length(cameraPosition-p));
      float grit=fract(sin(dot(floor(p*72.),vec3(12.99,58.23,37.71)))*43758.54)-.5;
      diffuseColor.rgb*=1.+${strength.toFixed(2)}*(stains+grit*.22*distanceFade);
    `);
  };
}

function cloisterBlock(m,x,z,w,d,h,{levels=2,brick=false,rise=2.6}={}) {
  const wall=brick?'redWall':'plaster';
  m.box('foundation',x,.40,z,w+.15,.85,d+.14);
  m.box(wall,x,h*.5-.35,z,w,h+.7,d);
  m.box('trim',x,h-.24,z,w+.25,.25,d+.25);
  m.box(wall,x,h+.03,z,w+.40,.17,d+.40);
  hipRoof(m,x,h+.11,z,w+.56,d+.58,rise);
  for(let side=0;side<4;side++){
    const f=face(side,w,d,.012), length=side%2?d:w;
    f[0]+=x;f[1]+=z;
    const count=Math.max(2,Math.floor(length/(brick?3.25:4.2)));
    for(let floor=0;floor<levels;floor++){
      const step=(h-.78)/levels,base=.85+floor*step;
      if(brick)fbox(m,'trim',f,0,base+.02,length+.12,.15,.17,.01);
      for(let i=0;i<count;i++){
        const u=(i+.5-count/2)*length/count;
        const height=step*.59,wid=Math.min(height*.59,length/count*.42);
        const nearCenter=i>=Math.floor((count-3)/2)&&i<=Math.floor((count+1)/2);
        if(brick?nearCenter:side===2){
          archWindow(m,f,u,base+step*.21,wid,height,{bars:true,thin:brick?.12:.09,glass:'window'});
        }else{
          fbox(m,'window',f,u,base+step*.50,wid,height,.035,.03);
          fbox(m,'trim',f,u,base+step*.19,wid+.18,.09,.15,.04);
          fbox(m,'plaster',f,u,base+step*.50,.05,height,.053,.055);
          if(brick)fbox(m,'trim',f,u,base+step*.81,wid+.15,.075,.13,.055);
        }
      }
    }
  }
}

function addPilotMonastery(scene,buildings) {
  const config={...palette,plaster:[0xe1dfd7,.91],redWall:[0x924434,.88],foundation:[0x938679,.94],
    window:[0x353e3e,.52],metalRoof:[0x63a780,.75,.11],green:[0x5c9c6f,.76]};
  const mats=Object.fromEntries(Object.entries(config).map(([name,[color,roughness,metalness=0]])=>
    [name,new THREE.MeshStandardMaterial({color,roughness,metalness})]));
  mats.metalRoof.map=roofTexture();
  mats.metalRoof.side=THREE.DoubleSide;
  const buildingsByRole=[];
  for(const b of buildings){
    const {w,d,yaw,origin}=orientedFootprint(b);
    const unit=model(scene,`Спасский монастырь ${b.id}`,origin,yaw,mats);
    if(b.role==='cathedral'){
      const cw=w*.76, cd=d*.96;
      cathedralBody(unit,{w:cw,d:cd,h:11.9,paintedRoof:true,color:'plaster'});
      apses(unit,cw,cd,2.9,'plaster','green');
      unit.box('plaster',-w*.39,3.25,0,w*.29,6.5,cd*.83);
      hipRoof(unit,-w*.39,6.55,0,w*.31,cd*.89,2.2);
    }else if(b.role==='church'){
      cloisterBlock(unit,0,0,w,d,9.9,{rise:2.7});
      unit.box('plaster',w*.30,5.65,0,w*.32,11.3,d*.94);
      hipRoof(unit,w*.30,11.4,0,w*.35,d*.99,1.85);
      drum(unit,w*.29,12.2,0,1.42,1.52,'charcoal');
      bellTent(unit,-w*.36,0,6.5,11.45,'plaster','green',8.9);
    }else if(b.role==='seminary'){
      cloisterBlock(unit,0,0,w,d,12.85,{levels:3,brick:true,rise:3.45});
      for (const x of [-w*.39,-w*.18,w*.18,w*.39]){
        for(const side of [-1,1])unit.box('trim',x,6.28,side*(d*.5+.05),.17,11.9,.13);
      }
      unit.box('trim',0,1.4,d*.5+.16,2.1,2.75,.29);
      archWindow(unit,[0,d*.5+.31,0],0,0,1.43,2.35,{bars:false,thin:.13});
    }else if(b.role==='westWing'){
      cloisterBlock(unit,-w*.10,d*.10,w*.80,d*.74,6.4,{rise:2.5});
      cloisterBlock(unit,w*.30,-d*.08,w*.40,d*.47,5.9,{rise:2});
    }else if(b.role==='northWing'){
      cloisterBlock(unit,0,0,w,d,11.1,{levels:3,rise:3.15});
    }else if(b.role==='quarters'){
      cloisterBlock(unit,0,0,w,d,6.25,{rise:Math.min(d*.23,2.8)});
    }else{
      const radius=Math.min(w,d)*.48, base=b.role==='gate'?4.6:3.35;
      if(b.role==='roundChapel')unit.cylinder('plaster',0,base*.5,0,radius,radius,base,16);
      else unit.box('plaster',0,base*.5,0,w*.87,base,d*.93);
      unit.cylinder('green',0,base+radius*.55,0,radius*1.08,.28,radius*1.25,8,Math.PI/8);
      onion(unit,0,base+radius*1.20,0,.36,.63,'gilt');
    }
    buildingsByRole.push(unit.finish());
  }
  return buildingsByRole;
}

function spaso(scene,a,mats) {
  const [w,d,yaw]=footprintSize(a.spasoCathedral);
  // Fit the broad five-domed silhouette to the mapped footprint.
  const main=model(scene,"Спасо-Преображенский собор",a.spasoCathedral,yaw,mats);
  cathedralBody(main,{w:w*.85,d,h:13.3,roof:"charcoal"});
  apses(main,w*.85,d,3.15,"lime","green");
  main.finish();

  const [length,width,churchYaw]=footprintSize(a.spasoChurch);
  const church=model(scene,"Покровская церковь Спасского монастыря",a.spasoChurch,churchYaw,mats);
  church.box("lime",0,5.25,0,length,10.5,width);
  church.box("trim",0,10.32,0,length+.35,.32,width+.35);
  church.box("green",0,10.71,0,length+.51,.48,width+.54);
  church.cylinder("green",0,12.14,0,width*.74,width*.45,2.45,4,Math.PI/4);
  for(const side of [-1,1]){
    const f=[0,side*width/2,side>0?0:Math.PI];
    for(const x of [-.24,-.07,.10,.30].map(coefficient=>coefficient*length)){
      archWindow(church,f,x,2.1,1.04,2.15,{bars:false,thin:.12});
      archWindow(church,f,x,6.25,1.27,2.79,{bars:false,thin:.15});
    }
  }
  drum(church,length*.23,12.3,0,1.81,2.55,"charcoal");
  bellTent(church,-length*.35,0,5.8,11.4,"lime","green",7.5);
  return church.finish();
}

function nicholas(scene,a,mats) {
  const m=model(scene,"Николо-Набережная церковь",a,.19,mats);
  const w=16.8,d=16.6;
  m.box("yellow",1,5.55,0,w,11.1,d);
  m.box("trim",1,10.6,0,w+.40,.37,d+.44);
  m.cylinder("green",1,11.63,0,12.17,7.8,2.42,4,Math.PI/4);
  m.box("yellow",-9.0,3.5,0,8.9,7,11.7);
  m.box("trim",-9.0,6.87,0,9.3,.27,12.1);
  m.box("yellow",-14,6.13,0,6.58,12.25,8.56);
  m.box("trim",-14,12.1,0,7.04,.48,9.0);
  m.cylinder("yellow",-14,14.47,0,3.5,3.5,4.84,8,Math.PI/8);
  for(let i=0;i<8;i++) {
    const t=i*Math.PI/4;
    archWindow(m,[-14+3.28*Math.sin(t),3.28*Math.cos(t),t],0,13.12,1.26,2.33,{bars:false});
  }
  m.radial("green",-14,16.79,0,[[0,0],[1,0],[.75,.30],[.46,.63],[.29,.85],[.22,1]],3.66,3.45);
  onion(m,-14,20.16,0,.90,1.16,"gilt");
  for(const [x,z,r] of [[1,0,1.95],[-2.9,-4.15,1.55],[-2.9,4.15,1.55],[5.4,-4.15,1.55],[5.4,4.15,1.55]])drum(m,x,12.34,z,r,2.44,"gilt","yellow");
  for(const side of [-1,1]){
    const f=[1,side*8.32,side>0?0:Math.PI];
    for(const u of [-5.5,0,5.5])archWindow(m,f,u,3.11,1.40,4.75,{thin:.24});
    for(const u of [-7.3,-2.65,2.65,7.3])fbox(m,"trim",f,u,6.1,.35,8.77,.30,.02);
    fbox(m,"trim",f,0,1.3,16.8,.17,.13,.03);
  }
  m.cylinder("yellow",8.6,2.99,0,5.15,5.15,6,20);
  m.cylinder("green",8.6,6.42,0,5.27,3.1,.95,20);
  return m.finish();
}

function bridge(scene,a,water,mats,details) {
  const [p0,p1]=a.ends;
  const span=Math.hypot(p1[0]-p0[0],p1[1]-p0[1]);
  const yaw=-Math.atan2(p1[1]-p0[1],p1[0]-p0[0]);
  const m=model(scene,"Муромский вантовый мост",{x:(p0[0]+p1[0])/2,z:(p0[1]+p1[1])/2,y:water},yaw,mats);
  const half=span/2;
  const deck=x=>20.6-12*(Math.abs(x)/half)**3;
  for(let u=-half;u<half-.1;u+=20) {
    const v=Math.min(u+20,half),y0=deck(u),y1=deck(v);
    m.line("concrete",[u,y0-1.28,0],[v,y1-1.28,0],2.25,true,15);
    m.line("pavement",[u,y0,0],[v,y1,0],.34,true,12.0);
    for(const z of [-7.12,7.12]){
      m.line("stone",[u,y0+.23,z],[v,y1+.23,z],.33,true,.85);
      m.line("rail",[u,y0+1.25,z],[v,y1+1.25,z],.10,true,.10);
      m.line("rail",[u,y0+.77,z],[v,y1+.77,z],.055,true,.045);
      for(let q=u+.6;q<v;q+=3.5)m.line("rail",[q,deck(q)+.20,z],[q,deck(q)+1.27,z],.063,true,.065);
    }
    for(const z of [-5.69,5.69])m.line("stripe",[u,y0+.18,z],[v,y1+.18,z],.012,true,.095);
    if(v-u>=6)m.line("stripe",[u+2,deck(u+2)+.182,0],[u+6,deck(u+6)+.182,0],.012,true,.10);
  }
  for(const x of [-632,-577,-522,-467,-411,411,467,522,577,632]) {
    const top=deck(x)-1.5;
    m.box("concrete",x,(top-2)/2,0,2.65,top+2,5.6);
    m.box("calcareous",x,top-.27,0,3.8,.70,11.35);
  }
  for(const x of [-231,0,231]){
    const y=deck(x), crest=83.0;
    m.box("calcareous",x,-.31,0,16,5.3,31);
    for(const side of [-1,1]){
      m.line("concrete",[x,-1,side*12.2],[x,y-2.5,side*9.7],6.0,true,4.2);
      m.line("concrete",[x,y-2.7,side*9.7],[x,crest-7.8,side*1.95],4.4,true,3.6);
      m.line("concrete",[x,crest-8,side*1.95],[x,crest+.15,0],3.7,true,3.35);
      for(const dir of [-1,1]){
        const range=((x===-231&&dir<0)||(x===231&&dir>0))?105:110;
        for(let i=0;i<10;i++){
          const tx=x+dir*(19+(range-19)*i/9);
          const sy=crest-19+(i/9)*17;
          m.line("cable",[x,sy,side*.70],[tx,deck(tx)+.37,side*6.91],details?.16:.111);
        }
      }
    }
    m.box("concrete",x,y+4.52,0,5.2,2.65,19.4);
    m.box("concrete",x,crest-1.9,0,4.55,4.55,3.22);
  }
  for(let x=-half+18;x<half-10;x+=41){
    for(const side of [-1,1]){
      const y=deck(x),z=side*6.95;
      m.line("rail",[x,y+.18,z],[x,y+7.62,z],.135);
      m.line("rail",[x,y+7.62,z],[x,y+8.25,z-side*1.77],.12);
      m.box("stripe",x,y+8.21,z-side*1.76,.51,.18,.47);
    }
  }
  return m.finish();
}

function addLandmarks(scene,geo,{includeSpaso=true,details=false}={}){
  const mats=Object.fromEntries(Object.entries(palette).map(([key,[color,roughness,metalness=0]])=>
    [key,new THREE.MeshStandardMaterial({color,roughness,metalness})]));
  if(details){
    for(const key of ['lime','calcareous','trim','stone'])surfaceFinish(mats[key],'plaster');
    for(const key of ['ochre','ochreDark'])surfaceFinish(mats[key],'brick');
    for(const key of ['concrete','pavement'])surfaceFinish(mats[key],'concrete');
    for(const key of ['green','charcoal','iron'])surfaceFinish(mats[key],'metal');
  }
  const a=geo.anchors;
  return {
    tower:tower(scene,a.tower,mats),
    trinity:trinity(scene,a.trinity,mats),
    annunciation:annunciation(scene,a.annunciation,mats),
    nicholas:nicholas(scene,a.nicholas,mats),
    ...(includeSpaso?{spaso:spaso(scene,a,mats)}:{}),
    bridge:bridge(scene,a.bridge,geo.waterHeight,mats,details)
  };
}


function civicMaterials(T, film){
 const colors={
   plaster:0xe7e4d5, trim:0xf0ece0, dark:0x23353e, sill:0xdedaad, tile:0x8c3535,
   tileRidge:0xa44846, wine:0x672b31, brickBase:0x744a41, copper:0xa67848,
   bronze:0x514d44, patina:0x625d52, iron:0x302f2a, stone:0xc5bda9, band:0xc3a051,
   granite:0x644947, shale:0x7c7065, rockFace:0x958679, deboss:0x504139, redInk:0x71372e,
   greenPlate:0x327865, greenEdge:0x3b8974, rail:0x454644, wheel:0x793b2d,
   locoBlack:0x202426, locoBoiler:0x2a2d2e, locoEdge:0x3f4242, locoRed:0xb72224,
   locoSteel:0xb9b9af, locoGlass:0x526b70, locoLamp:0xf0deb0, locoPlaque:0x565c5c, plinthBrick:0x92564a,
   plinthFoundation:0x999080,
 };
 return Object.fromEntries(Object.entries(colors).map(([key,color])=>{
   const metal=['bronze','patina','iron','rail','band','locoBoiler','locoEdge','locoSteel'].includes(key);
   return [key,film?new T.MeshStandardMaterial({color,roughness:metal?.51:.81,metalness:metal?.25:0}):
     new T.MeshLambertMaterial({color})];
 }));
}

function addCivicModel(T,scene,site,kit,materials){
 const {model,fbox,fline,archWindow,archPlate,hipRoof}=kit;
 const m=model(scene,site.title,site,site.yaw,materials);
 const front=(x,z)=>[x,z,0], rear=(x,z)=>[x,z,Math.PI];
 const ellipsoid=(material,x,y,z,w,h,d,angle=0)=>{
   const geometry=new T.SphereGeometry(1,14,10).scale(w,h,d).rotateZ(angle);
   m.part(material,geometry,x,y,z);
 };
 const cloth=(material,x,z,sections,folds=5,sides=24)=>{
   const points=[],indices=[];
   for(const [row,[y,rx,rz,dx,dz]] of sections.entries()){
     for(let i=0;i<sides;i++){
       const a=i*Math.PI*2/sides,r=1+.064*Math.cos(a*folds+row*.49)+.027*Math.sin(a*9);
       points.push(dx+rx*Math.sin(a)*r,y,dz+rz*Math.cos(a)*r);
       if(row){
         const previous=(row-1)*sides, next=(i+1)%sides, upper=row*sides;
         indices.push(previous+i,previous+next,upper+i,previous+next,upper+next,upper+i);
       }
     }
   }
   const geometry=new T.BufferGeometry();
   geometry.setAttribute("position",new T.Float32BufferAttribute(points,3));
   geometry.setIndex(indices);geometry.computeVertexNormals();m.part(material,geometry,x,0,z);
 };
 const sign=(root,text,w,h,x,y,z,yaw,color="#fff4d8",font="700 83px Georgia")=>{
   const label=document.createElement("canvas");
   const lines=Array.isArray(text)?text:[text];
   label.width=768;label.height=lines.length>1?384:168;
   const context=label.getContext("2d");
   context.font=font;context.textAlign="center";context.textBaseline="middle";
   context.fillStyle=color;
   for(const [index,line] of lines.entries())context.fillText(line,384,(index+.5)*label.height/lines.length+2,726);
   const map=new T.CanvasTexture(label);map.colorSpace=T.SRGBColorSpace;
   const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
   mesh.position.set(x,y,z);mesh.rotation.y=yaw;root.add(mesh);
 };
 const labels=[];
 switch(site.kind){
   case "station":{
     // The north face looks onto the square. The southern face opens onto the platforms.
     const width=site.width??53, depth=site.depth??20;
     const bodyW=width*.262,bodyD=depth*.94,eave=10.1,rise=5.4;
     m.box("brickBase",0,.11,0,bodyW+.4,1.5,bodyD+.3);
     m.box("plaster",0,4.9,0,bodyW,10,bodyD);
     const gable=[[-bodyW/2,0],[bodyW/2,0],[0,rise]];
     m.placeShape("plaster",gable,0,eave,-bodyD/2,0,bodyD);
     for(const side of [-1,1]){
       const angle=side*Math.atan2(-rise,bodyW/2);
       const length=Math.hypot(rise,bodyW/2);
       const panel=new T.BoxGeometry(length+.56,.22,bodyD+.68).rotateZ(angle);
       m.part("tile",panel,side*bodyW*.25,eave+rise*.5+.12,0);
       for(let i=1;i<=9;i++){
         const t=i/10;
         const x=side*(bodyW/2+.25)*t,y=eave+rise*(1-t)+.24;
         m.line("tileRidge",[x,y,-bodyD*.5-.37],[x,y,bodyD*.5+.37],.08);
       }
     }
     m.line("tileRidge",[0,eave+rise+.19,-bodyD*.5-.39],[0,eave+rise+.19,bodyD*.5+.39],.21);
     const ogee=(w,h)=>{
       const r=w/2,p=[[-r,0],[r,0],[r,h*.59]];
       for(let i=1;i<=16;i++){
         const t=i/16; p.push([r*(1-t),h*(.59+.41*(1-Math.cos(Math.PI*.5*t)))]);
       }
       return p.concat(p.slice(2).reverse().map(([x,y])=>[-x,y]));
     };
     for(const side of [-1,1]){
       const f=side===1?front(0,bodyD/2):rear(0,-bodyD/2);
       m.placeShape("wine",ogee(bodyW*.55,4.15),0,10.0,side*(bodyD/2+.025),f[2],.07);
       for(const x of [-bodyW*.352,bodyW*.352]){
         const u=side*x;
         m.placeShape("wine",ogee(2.03,6.25),u,2.9,side*(bodyD/2+.02),f[2],.07);
         archWindow(m,f,x,1.2,1.12,3.4,{border:"trim",thin:.10});
       }
       const porchD=side===1?3.15:1.45,porchW=bodyW*.57;
       const z=side*(bodyD/2+porchD/2-.10), edge=side*(bodyD/2+porchD-.10);
       const entry=side===1?front(0,edge):rear(0,edge), high=side===1?7.42:4.95;
       m.box("plaster",0,high*.5,z,porchW,high,porchD);
       hipRoof(m,0,high,z,porchW+.48,porchD+.44,.70,"tile");
       for(const x of [-porchW*.265,porchW*.265]){
         archWindow(m,entry,x,.90,2.24,3.17,{border:"trim",thin:.19,bars:false});
         fbox(m,"wine",entry,x,.50,2.38,.38,.35,.12);
         if(side===1)for(const offset of [-.58,.58])archWindow(m,entry,x+offset,5.0,.64,1.09,{thin:.07,bars:false});
         if(side===1)for(let n=0;n<6;n++){
           const top=.90-n*.14;
           m.box("brickBase",x,top/2,edge+.22+n*.29,2.25,top,.37);
         }
       }
       if(side===-1)labels.push(["МУРОМ",5.1,.94,0,5.6,edge-.25,Math.PI]);
     }
     for(const side of [-1,1]){
       const x=side*width*.27, wingW=width*.31,wingD=depth*.91,wingH=5.8;
       m.box("brickBase",x,.05,-.55,wingW+.12,1.15,wingD+.16);
       m.box("plaster",x,wingH/2,-.55,wingW,wingH,wingD);
       hipRoof(m,x,wingH,-.55,wingW+.54,wingD+.45,2.34,"tile");
       for(const orientation of [-1,1]){
         const z=-.55+orientation*wingD/2, f=orientation===1?front(x,z):rear(x,z);
         for(const u of (orientation===1?[-5.2,0,5.2]:[-6,-4,-2,0,2,4,6])){
           archWindow(m,f,u,1.04,orientation===1?2.95:.96,3.80,{border:"wine",thin:.10,bars:false});
           const span=orientation===1?1.33:.38;
           for(const yy of [1.61,2.09,2.58,3.04,3.53])fline(m,"trim",f,u-span,yy,u+span,yy,.065,.23);
           for(const offset of (orientation===1?[-.88,-.44,0,.44,.88]:[0]))
             fline(m,"trim",f,u+offset,1.08,u+offset,4.56-Math.abs(offset)*.35,.065,.23);
         }
       }
       const towerX=side*width*.422, towerZ=depth*.234, radius=width*.085, tall=7.72;
       m.cylinder("brickBase",towerX,.02,towerZ,radius*1.03,radius*1.03,1.25,8,Math.PI/8);
       m.cylinder("plaster",towerX,(tall+.48)/2,towerZ,radius,radius,tall-.48,8,Math.PI/8);
       m.cylinder("tile",towerX,tall+1.17,towerZ,radius*1.12,.16,2.35,8,Math.PI/8);
       for(let n=0;n<8;n++){
         const a=n*Math.PI/4,r=radius*Math.cos(Math.PI/8);
         const f=[towerX+r*Math.sin(a),towerZ+r*Math.cos(a),a];
         for(const u of [-.62,.62]){
           archPlate(m,"wine",f,u,5.18,.96,1.91,.012,.07);
           archPlate(m,"plaster",f,u,5.22,.80,1.76,.084,.035);
           archPlate(m,"sill",f,u,5.43,.38,1.17,.121,.021);
         }
         fbox(m,"wine",f,1.43,3.7,.07,7.36,.10,.02);
       }
       archWindow(m,front(towerX,towerZ+radius*Math.cos(Math.PI/8)),0,.95,1.2,2.80,{thin:.10});
     }
     break;
   }
   case "couple":{
     m.box("stone",0,.07,0,3.78,.34,2.62);
     const base=new T.CylinderGeometry(1.40,1.71,1.18,4,1,false,Math.PI/4).scale(1.19,1,.76);
     m.part("granite",base,0,.79,0);
     m.box("granite",0,1.41,0,2.46,.18,1.27);
     m.box("iron",0,.86,.843,1.45,.40,.038);
     m.box("bronze",0,1.54,0,2.34,.14,1.08);
     for(const [x,z,height,hood] of [[-.51,0,3.05,false],[.53,-.01,2.80,true]]){
       const top=1.56+height;
       cloth("bronze",x,z,[[1.63,.47,.32,0,0],[2.0,.47,.32,.015,0],[2.75,.39,.30,.03,0],
         [3.23,.38,.26,.025,0],[top-.56,.51,.29,0,0],[top-.41,.38,.23,0,-.01]],6);
       cloth("patina",x,z,[[1.88,.55,.32,x*.13,-.06],[2.40,.61,.34,x*.11,-.09],
         [3.17,.57,.31,0,-.065],[top-.55,.49,.31,0,-.01],[top-.39,.28,.19,0,0]],5);
       ellipsoid("bronze",x,top-.39,z,.14,.22,.13);
       ellipsoid("patina",x,top-.15,z+.05,.19,.27,.18);
       ellipsoid("patina",x,top-.11,z+.212,.047,.067,.042);
       ellipsoid("bronze",x,top-.23,z+.20,.11,.04,.039);
       for(const sign of [-1,1]){
         ellipsoid("bronze",x+sign*.069,top-.094,z+.214,.043,.018,.022,sign*.15);
         ellipsoid("patina",x+sign*.076,top-.062,z+.208,.056,.015,.018,-sign*.18);
         m.line("patina",[x+sign*.34,top-.57,z+.14],[x+sign*.15,top-.83,z+.32],.028);
       }
       if(hood){
         ellipsoid("bronze",x,top-.13,z-.065,.27,.34,.215);
         for(const sign of [-1,1])ellipsoid("bronze",x+sign*.177,top-.22,z+.11,.078,.256,.105,sign*.22);
       }else{
         ellipsoid("bronze",x,top+.03,z-.052,.205,.144,.179);
         ellipsoid("bronze",x,top-.286,z+.133,.159,.125,.109);
       }
       for(const side of [-1,1])ellipsoid("bronze",x+side*.20,1.67,z+.18,.15,.10,.245);
       const shoulderX=x+(hood?.36:-.37),handX=x+(hood?.51:.22);
       m.line("bronze",[shoulderX,top-.62,z+.10],[shoulderX+(hood?.20:-.08),top-1.06,z+.28],.29);
       m.line("patina",[shoulderX+(hood?.20:-.08),top-1.06,z+.28],[handX,top-1.25,z+.39],.24);
       ellipsoid("patina",handX,top-1.25,z+.42,.11,.13,.11);
     }
     m.box("bronze",-.06,2.70,.405,.09,1.30,.11);
     m.box("patina",-.06,3.28,.43,.32,.055,.08);
     labels.push(["ПЕТР И ФЕВРОНИЯ",1.36,.28,0,.86,.873,0,"#b89c74","700 72px Georgia"]);
     break;
   }
   case "hero":{
     m.box("stone",0,.24,0,7.15,.87,6.12);
     m.cylinder("stone",0,4.08,0,2.06,1.81,7.1,40);
     m.cylinder("band",0,7.32,0,1.86,1.85,.88,40);
     m.cylinder("iron",0,7.84,0,1.90,1.74,.28,36);
     for(let i=0;i<18;i++){
       const a=i*Math.PI*2/18;
       m.box("band",1.867*Math.sin(a),7.24,1.867*Math.cos(a),.10,.245,.036,a);
     }
     m.placeShape("iron",[[-.64,.25],[0,0],[.64,.25],[.71,.78],[.49,1.02],[-.49,1.02],[-.71,.78]],0,5.15,1.91,0,.13);
     for(const x of [-2.45,2.45]){
       ellipsoid("bronze",x,1.04,1.06,.50,.65,.65);
       ellipsoid("bronze",x,.98,1.65,.30,.38,.51);
       for(const side of [-1,1]){
         for(let i=0;i<5;i++)ellipsoid("patina",x+side*(.30+i*.080),1.62+i*.18,1.02-i*.09,.11,.50,.13,-side*.31);
       }
       ellipsoid("patina",x,1.70,1.59,.23,.29,.32);
     }
     cloth("bronze",0,0,[[8.11,1.04,.48,0,0],[8.70,1.1,.48,0,-.04],[10.2,.82,.48,.04,-.04],
       [11.75,.76,.45,.03,0],[13.32,.92,.39,0,0],[14.0,.63,.31,0,0]],6);
     cloth("patina",0,-.35,[[8.53,1.63,.38,.17,-.10],[9.14,1.62,.42,.08,-.17],[10.57,1.47,.58,0,-.14],
       [12.2,1.34,.55,0,-.08],[13.47,1.14,.48,0,-.04],[13.94,.82,.36,0,0]],7);
     for(const x of [-.45,.44])ellipsoid("bronze",x,8.15,.28,.34,.23,.49);
     for(let row=0;row<5;row++)for(let col=-2;col<=2;col++){
       const x=col*.30;
       m.box(row%2?"patina":"bronze",x,11.12+row*.44,.50-.15*Math.abs(x),.28,.38,.086);
     }
     ellipsoid("patina",.15,14.56,.08,.39,.51,.37);
     ellipsoid("bronze",.15,14.31,.263,.34,.33,.25);
     ellipsoid("patina",.15,14.64,.397,.084,.17,.096);
     m.cylinder("bronze",.15,15.12,.075,.47,.315,.36,14);
     m.cylinder("patina",.15,15.50,.075,.32,.019,.54,14);
     m.line("bronze",[-.68,13.61,.06],[-1.28,14.97,.04],.55);
     m.line("patina",[-1.28,14.97,.04],[-1.58,16.45,.19],.44);
     ellipsoid("bronze",-1.61,16.48,.21,.19,.27,.19);
     const blade=[[-.125,0],[.125,0],[.11,3.55],[0,3.82],[-.11,3.55]];
     m.placeShape("iron",blade,-1.59,17.15,.175,0,.09);
     m.box("patina",-1.59,17.07,.22,.84,.118,.20);
     m.box("bronze",-1.59,16.74,.22,.16,.66,.16);
     m.line("patina",[.76,13.28,.12],[.80,12.32,.61],.55);
     m.line("bronze",[.80,12.32,.61],[.26,12.69,.69],.40);
     m.box("iron",.39,12.94,.80,.075,1.22,.11);
     m.box("iron",.39,13.22,.84,.55,.078,.12);
     break;
   }
   case "stone":{
     m.box("stone",0,.01,0,2.86,.25,1.83);
     const boulder=[[-1.11,0],[.98,0],[1.14,.35],[1.26,1.14],[.99,2.28],[.67,2.83],
       [-.08,3.05],[-.92,2.68],[-1.05,1.75],[-1.10,.81]];
     m.placeShape("shale",boulder,0,.06,-.49,0,.99);
     m.placeShape("rockFace",[[-1.08,.07],[.47,.07],[.59,.80],[.48,2.04],[-.02,2.65],[-.76,2.28],[-1.08,1.21]],0,.06,.505,0,.056);
     m.placeShape("shale",[[-.60,.1],[0,0],[.56,.19],[.54,.79],[.11,.96],[-.52,.76]],0,1.52,.578,0,.073);
     m.placeShape("rockFace",[[-.22,.13],[-.32,.32],[-.32,.62],[.31,.62],
       [.31,.34],[.23,.13],[.03,0]],0,1.66,.656,0,.086);
     // The pointed helmet is carved into the same stone, with a shallow raised brow band.
     m.placeShape("rockFace",[[-.41,.06],[-.39,.22],[-.27,.44],[.04,.66],
       [.19,.50],[.34,.28],[.42,.06],[.07,.025]],0,2.11,.618,0,.126);
     m.placeShape("shale",[[-.42,.03],[-.39,.12],[-.19,.151],[.17,.158],
       [.40,.125],[.43,.045],[.13,.066],[-.19,.055]],0,2.11,.739,0,.045);
     for(const sx of [-1,1]){
       m.box("deboss",sx*.12,2.126,.749,.108,.025,.012,sx*.09);
       m.placeShape("shale",[[0,.04],[sx*.08,.07],[sx*.23,.02],[sx*.28,-.055],
         [sx*.14,-.018],[0,0]],0,1.91,.74,0,.033);
     }
     m.placeShape("rockFace",[[-.074,0],[.067,0],[.027,.22],[-.029,.22]],0,1.964,.743,0,.037);
     m.placeShape("shale",[[-.27,.18],[-.15,.02],[.02,0],[.23,.08],[.28,.24],[-.25,.25]],0,1.66,.742,0,.025);
     for(const [i,ink] of ["ВЪ ЛѢТО","6370 (862)","ПЕРВИИ","НАСЕЛЬНИЦИ","ВЪ МУРОМѢ"].entries()){
       labels.push([ink,1.15,.17,-.30,1.37-i*.16,.574,0,i===0?"#75372e":"#4d3b32","700 87px Georgia"]);
     }
     break;
   }
   case "memorialTrain":{
     const length=19.25;
     const baseDepth=site.baseDepth??.65;
     m.box("granite",0,.155-baseDepth/2,0,length+3.2,baseDepth,4.5);
     m.box("stone",0,.15,0,length+1.1,.21,2.80);
     for(let x=-10.7;x<=10.7;x+=.66)m.box("stone",x,.31,0,.23,.15,2.53);
     for(const z of [-.755,.755])m.box("rail",0,.44,z,length+2.2,.20,.10);
     m.box("rail",-.14,.94,0,length-.12,.37,2.78);
     for(const x of [-8.0,-6.6,-5.10,-3.60,-2.10,2.65,4.12,6.30,7.77]){
       for(const side of [-1,1]){
         const z=side*.82;
         const wheel=new T.CylinderGeometry(.55,.55,.22,16).rotateX(Math.PI/2);
         m.part("wheel",wheel,x,.96,z);
         const rim=new T.TorusGeometry(.49,.070,6,16);
         m.part("stone",rim,x,.96,z+side*.11);
         ellipsoid("rail",x,.96,z+side*.145,.105,.105,.045);
       }
     }
     const hood=[[-9.56,0],[-1.94,0],[-1.94,2.98],[-7.36,2.98],[-9.56,2.13]];
     m.placeShape("greenPlate",hood,0,1.20,-1.46,0,2.92);
     m.box("greenEdge",-5.1,4.20,0,2.56,1.16,2.15);
     m.cylinder("rail",-7.89,4.63,0,.27,.37,1.15,14);
     m.box("greenPlate",-.60,2.89,0,3.18,3.46,3.02);
     m.box("greenEdge",-.65,4.84,0,1.9,.58,1.89);
     m.box("greenPlate",5.16,2.93,0,8.25,3.52,3.02);
     hipRoof(m,5.16,4.68,0,8.30,3.05,.42,"greenEdge");
     for(const side of [-1,1]){
       const z=side*1.516,f=side>0?front(0,z):rear(0,z);
       for(const x of [-7.7,-6.5,-5.3,-.6,2.2,5.4,8.0])
         fbox(m,"greenEdge",f,x*side,1.83,.55,.79,.024,-.02);
       for(const x of [-1.82,.92,3.2,7.02])fbox(m,"greenEdge",f,x*side,2.86,.036,3.2,.023,.024);
       fbox(m,"iron",f,-.9*side,2.86,.39,.65,.04,.022);
       labels.push(["ИЛЬЯ  МУРОМЕЦ",6.85,1.28,5.05,3.37,z+side*.030,f[2],"#f5f3dd","700 88px Georgia"]);
     }
     for(const x of [-9.64,9.47])for(const z of [-.95,.95])m.box("rail",x,1.16,z,.40,.35,.29);
     break;
   }
   case "locomotive":{
     // L-2248 at Murom-1: a cylindrical boiler, five coupled axles, cab and separate tender.
     const tube=(tone,x,y,z,frontRadius,rearRadius,length,sides=24)=>{
       const geometry=new T.CylinderGeometry(frontRadius,rearRadius,length,sides).rotateZ(Math.PI/2);
       m.part(tone,geometry,x,y,z);
     };
     const baseDepth=site.baseDepth??.65, brickDepth=Math.min(baseDepth,.82),baseLength=22.2;
     m.box("plinthBrick",0,.09-brickDepth/2,0,baseLength-.20,brickDepth,4.1);
     if(baseDepth>brickDepth){
       const depth=baseDepth-brickDepth;
       m.box("plinthFoundation",0,.09-brickDepth-depth/2,0,baseLength-.32,depth,3.98);
     }
     m.box("stone",0,.15,0,baseLength,.17,4.26);
     for(let x=-10.5;x<=10.5;x+=.60)m.box("locoEdge",x,.30,0,.21,.14,2.47);
     for(const z of [-.76,.76])m.box("locoSteel",0,.414,z,baseLength-.62,.13,.096);

     m.box("locoBlack",-3.50,1.76,0,13.50,.37,2.03);
     m.box("locoEdge",-3.36,2.10,0,12.75,.15,3.06);
     for(const z of [-1.54,1.54])m.box("locoRed",-3.36,2.09,z,12.78,.084,.068);
     const drivers=[-6.91,-5.29,-3.67,-2.05,-.43];
     function wheel(x,y,radius,side,tone,spokes){
       const z=side*.87;
       const disc=new T.CylinderGeometry(radius*.96,radius*.96,.22,24).rotateX(Math.PI/2);
       m.part("locoBlack",disc,x,y,z);
       const face=z+side*.136;
       m.part(tone,new T.TorusGeometry(radius*.85,radius*.105,8,24),x,y,face);
       m.part("locoSteel",new T.TorusGeometry(radius*.978,radius*.031,6,24),x,y,face);
       for(let i=0;i<spokes;i++){
         const a=i*Math.PI*2/spokes,dx=Math.cos(a)*radius*.84,dy=Math.sin(a)*radius*.84;
         m.line(tone,[x,y,face],[x+dx,y+dy,face],radius*.11);
       }
       const hub=new T.CylinderGeometry(radius*.24,radius*.24,.18,12).rotateX(Math.PI/2);
       m.part(tone,hub,x,y,face);
     }
     for(const side of [-1,1]){
       for(const x of drivers)wheel(x,1.216,.737,side,"locoRed",10);
       wheel(-8.16,.936,.458,side,"locoRed",8);
       for(const x of [4.34,5.48,8.53,9.68])wheel(x,.922,.444,side,"locoEdge",7);
       const rodZ=side*1.15;
       m.line("locoSteel",[drivers[0],1.30,rodZ],[drivers.at(-1),1.30,rodZ],.152,true,.078);
       m.line("locoSteel",[-7.63,1.83,side*1.34],[-4.78,1.30,rodZ],.165,true,.085);
       for(const x of drivers)m.cylinder("locoRed",x,1.30,rodZ,.092,.092,.14,10);
       tube("locoBlack",-7.48,1.70,side*1.07,.43,.43,1.04);
     }

     tube("locoBoiler",-3.55,3.26,0,1.15,1.20,9.42,32);
     tube("locoBlack",-7.66,3.26,0,1.132,1.15,2.08,32);
     for(const x of [-6.61,-4.85,-2.99,-1.12])tube("locoEdge",x,3.26,0,1.18,1.18,.067,32);
     tube("locoEdge",-8.72,3.26,0,1.05,1.092,.125,32);
     tube("locoBlack",-8.80,3.26,0,.988,1.024,.079,32);
     m.line("locoSteel",[-8.85,3.24,-.16],[-8.85,3.24,.16],.045);
     m.cylinder("locoBlack",-7.50,4.62,0,.35,.28,.91,20);
     m.cylinder("locoEdge",-7.50,5.085,0,.39,.38,.12,20);
     m.cylinder("locoBlack",-4.77,4.55,0,.55,.47,.39,20);
     ellipsoid("locoBoiler",-4.77,4.75,0,.46,.29,.46);
     ellipsoid("locoBoiler",-2.63,4.46,0,.49,.32,.42);
     for(const side of [-1,1]){
       m.line("locoSteel",[-6.70,3.70,side*1.127],[.55,3.70,side*1.151],.035);
       m.placeShape("locoBlack",[[-9.14,2.14],[-7.25,2.14],[-7.28,4.02],[-8.64,3.91]],
         .77,0,side*1.38-.04,0,.08);
     }
     const star=Array.from({length:10},(_,i)=>{
       const a=Math.PI/2+i*Math.PI/5,r=i%2?.184:.43;
       return [Math.cos(a)*r,Math.sin(a)*r];
     });
     m.placeShape("locoRed",star,-8.856,3.26,0,-Math.PI/2,.04);
     tube("locoBlack",-8.62,4.38,0,.29,.25,.33);
     tube("locoLamp",-8.80,4.38,0,.198,.198,.034);
     labels.push(["Л-2248",1.38,.31,-8.861,3.88,0,-Math.PI/2,"#efe5c6","700 105px Georgia"]);
     m.box("locoRed",-9.66,1.69,0,.37,.40,3.06);
     m.placeShape("locoRed",[[-1.20,0],[1.20,0],[1.51,.58],[-1.51,.58]],-9.92,.66,0,-Math.PI/2,.17);
     for(const z of [-.98,.98])tube("locoBlack",-10.02,1.71,z,.19,.13,.51);
     tube("locoSteel",-9.93,1.56,0,.14,.13,.42);

     m.box("locoBlack",1.86,3.34,0,2.73,2.47,3.04);
     const cabRoof=[[-1.61,0],[1.61,0],[1.57,.18],[.83,.34],[0,.43],[-.83,.34],[-1.57,.18]];
     m.placeShape("locoEdge",cabRoof,.44,4.55,0,Math.PI/2,2.84);
     for(const side of [-1,1]){
       const edge=side*1.53,yaw=side>0?0:Math.PI;
       for(const x of [1.24,2.35]){
         m.box("locoEdge",x,3.94,edge,.86,.76,.06);
         m.box("locoGlass",x,3.95,edge+side*.038,.70,.62,.048);
       }
       const plaque=side>0&&site.plaque;
       const plateY=plaque?2.94:3.13;
       m.box("locoRed",1.86,plateY,edge,.98,.33,.058);
       labels.push(["Л-2248",.91,.31,1.86,plateY,edge+side*.034,yaw,"#f6eacb","700 108px Georgia"]);
       if(plaque){
         m.box("locoPlaque",1.80,3.35,1.54,.89,.40,.056);
         for(const x of [1.40,2.20])for(const y of [3.19,3.51])ellipsoid("locoSteel",x,y,1.57,.014,.014,.009);
         labels.push([plaque.map(line=>line.toUpperCase()),.80,.35,1.80,3.35,1.571,0,"#efe5bd","700 39px Arial"]);
       }
     }

     m.box("locoSteel",3.38,1.48,0,.50,.27,.40);
     m.box("locoBlack",7.03,1.47,0,6.89,.32,2.62);
     m.box("locoBlack",7.03,2.67,0,6.87,2.09,3.02);
     m.box("locoEdge",7.03,3.71,0,6.89,.14,3.07);
     for(const z of [-1.52,1.52]){
       m.box("locoEdge",6.22,3.93,z,4.41,.39,.16);
       m.box("locoRed",7.03,1.68,z,6.89,.065,.045);
     }
     ellipsoid("locoBlack",6.25,3.89,0,2.07,.33,1.34);
     m.box("locoRed",10.49,1.64,0,.20,.24,3.03);
     break;
   }
   default:throw new Error("Unknown civic model: "+site.kind);
 }
 const root=m.finish();
 for(const args of labels)sign(root,...args);
 return root;
}

function cityLandmarkMaterials(){
 const colors={
   trim:0xeee7d6, cream:0xe0d9bc, lightPlaster:0xe1cda6, peach:0xcc8b70,
   brick:0xa75f4b, brickLight:0xb98f72, factoryBrick:0x9a6b5b,
   panel:0xc3c1a8, plasterBand:0xe0dbca, slate:0x5e686b, greenRoof:0x526f60,
   factoryBlue:0x45799a, iceBlue:0x62a9c8, icy:0xcddfea, iron:0x343f40,
   dark:0x29414a, glass:0x608e9b, stone:0xa49381, wood:0x85603e, paleWood:0xbe9667,
   maroon:0x953d3c, crocGreen:0x75a12b, crocYellow:0xe5bf42, awning:0xece2cb,
   cabinRed:0xbd4037, cabinYellow:0xe0a828, cabinGreen:0x6c9e52, cabinBlue:0x507d9d
 };
 return Object.fromEntries(Object.entries(colors).map(([key,color])=>[key,new T.MeshLambertMaterial({color})]));
}

function cityFacades(m,outline,callback){
 const signed=outline.reduce((sum,[x,z],i)=>{
   const [xx,zz]=outline[(i+1)%outline.length];return sum+x*zz-xx*z;
 },0);
 for(const [[a,b],[c,d]] of outline.map((start,i)=>[start,outline[(i+1)%outline.length]])){
   const length=Math.hypot(c-a,d-b);
   if(length<2.2)continue;
   callback([(a+c)/2,(b+d)/2,-Math.atan2(d-b,c-a)+(signed>0?Math.PI:0)],length);
 }
}

function cityPrism(m,material,outline,bottom,height){
 const shape=new T.Shape(outline.map(([x,z])=>new T.Vector2(x,-z)));
 m.part(material,new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false}).rotateX(-Math.PI/2),0,bottom,0);
}

function cityOutline(ring,x,z,yaw){
 const outline=[],c=Math.cos(yaw),s=Math.sin(yaw);
 for(let i=0;i<ring.length;i+=2){
   const dx=ring[i]-x,dz=ring[i+1]-z;
   const point=[dx*c-dz*s,dx*s+dz*c];
   if(!outline.length||Math.hypot(point[0]-outline.at(-1)[0],point[1]-outline.at(-1)[1])>.01)outline.push(point);
 }
 if(Math.hypot(outline[0][0]-outline.at(-1)[0],outline[0][1]-outline.at(-1)[1])<.01)outline.pop();
 return outline;
}

function citySign(root,text,width,height,x,y,z){
 const canvas=document.createElement("canvas");
 canvas.width=512;canvas.height=128;
 const ctx=canvas.getContext("2d");
 ctx.fillStyle="#fdf9e6";ctx.font="700 79px system-ui";
 ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(text,256,65,488);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 const sign=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
 sign.position.set(x,y,z);root.add(sign);
}

function cityGlazing(m,f,u,y,w,h){
 fbox(m,"trim",f,u,y,w+.13,h+.14,.07,.04);
 fbox(m,"dark",f,u,y,w,h,.038,.086);
 fbox(m,"glass",f,u,y+.08,w*.83,h*.75,.027,.107);
 if(w>.7)fbox(m,"trim",f,u,y,.055,h,.042,.115);
}

function addCityLandmark(scene,site,mats,meshData){
 const assembly=new T.Group();assembly.name=site.title;scene.add(assembly);
 const blocks=site.blocks?.length?site.blocks:[null];
 for(const block of blocks){
   const shape=block?orientedFootprint({ring:block.ring,y:0}):null;
   const x=shape?.origin.x??site.x,z=shape?.origin.z??site.z;
   const yaw=(shape?.yaw??site.yaw??0)+(site.frontFlip?Math.PI:0);
   const w=shape?.w??12,d=shape?.d??12,h=site.height;
   const outline=block?cityOutline(block.ring,x,z,yaw):[];
   const level=groundHeight(x,z);
   const base=block?Math.min(.2,...outline.map(([a,b])=>{
     const c=Math.cos(yaw),s=Math.sin(yaw);
     return groundHeight(x+a*c+b*s,z-a*s+b*c)-level;
   }))-.35:-.27;
   const m=model(assembly,site.title,{x:localX(x),y:level,z:localZ(z)},yaw,mats);
   const signs=[];
   const frontage=[0,d/2,0];
   switch(site.kind){
     case "wheel":
     case "obelisk": {
       for(const [material,[positions,indices]] of Object.entries(meshData[site.kind])){
         const indexed=new T.BufferGeometry();indexed.setIndex(indices);
         indexed.setAttribute("position",new T.Float32BufferAttribute(positions,3));
         const geometry=indexed.toNonIndexed();indexed.dispose();geometry.computeVertexNormals();
         m.part(material,geometry,0,0,0);
       }
       break;
     }
     case "waterTower": {
       const body=16.7;
       cityPrism(m,"stone",outline,base,1.15-base);
       cityPrism(m,"peach",outline,1.12,body-1.12);
       hipRoof(m,0,body+.65,0,w+.48,d+.48,2.3,"slate");
       for(const level of [5.67,10.8,16.42,17.05])m.box("trim",0,level,0,w+.38,.23,d+.38);
       cityFacades(m,outline,(f,length)=>{
         for(const u of [-length*.28,length*.28]){
           fbox(m,"cream",f,u,9,.26,14.8,.11,.095);
         }
         for(const u of [-length*.23,0,length*.23]){
           archWindow(m,f,u,7.03,1.18,2.03,{thin:.14});
           archWindow(m,f,u,12.24,1.35,2.64,{thin:.15});
           fbox(m,"trim",f,u,15.42,1.22,.28,.10,.12);
         }
         archWindow(m,f,0,1.29,2.02,3.14,{glass:"iron",thin:.23,bars:false});
       });
       m.cylinder("peach",0,20.02,0,1.30,1.30,2.11,8,Math.PI/8);
       for(let i=0;i<8;i++){
         const angle=i*Math.PI/4;
         archWindow(m,[1.21*Math.sin(angle),1.21*Math.cos(angle),angle],0,19.40,.33,1.27,{thin:.072,bars:false});
       }
       m.cylinder("cream",0,21.15,0,1.44,1.44,.26,8,Math.PI/8);
       m.cylinder("slate",0,22.04,0,1.42,.12,1.60,8,Math.PI/8);
       m.line("iron",[0,22.81,0],[0,24.30,0],.065);
       break;
     }
     case "tradeArcade": {
       cityPrism(m,"stone",outline,base,.72-base);
       cityPrism(m,"cream",outline,.64,5.07);
       hipRoof(m,0,5.56,0,w+.35,d+.38,1.85,"greenRoof");
       cityFacades(m,outline,(f,length)=>{
         if(length<7)return;
         fbox(m,"trim",f,0,5.49,length+.08,.46,.29,.09);
         const bays=Math.max(2,Math.round(length/3.65)),step=length/bays;
         for(let i=0;i<bays;i++){
           const u=(i+.5)*step-length/2;
           archPlate(m,"trim",f,u,.83,step*.83,3.77,.09,.18);
           archPlate(m,"iron",f,u,1.06,step*.67,3.27,.285,.08);
           fbox(m,"dark",f,u,2.12,step*.47,2.03,.07,.37);
           fbox(m,"trim",f,u-step/2,2.76,.24,4.22,.23,.30);
         }
       });
       break;
     }
     case "pumpHouse": {
       cityPrism(m,"stone",outline,base,.64-base);
       cityPrism(m,"brick",outline,.56,6.20);
       hipRoof(m,0,6.72,0,w+.30,d+.34,2.0,"slate");
       cityFacades(m,outline,(f,length)=>{
         fbox(m,"factoryBrick",f,0,6.26,length+.1,.32,.16,.12);
         const windows=Math.max(1,Math.floor(length/3.5));
         for(let i=0;i<windows;i++)archWindow(m,f,((i+.5)/windows-.5)*length,2.15,1.35,2.58,{border:"factoryBrick",thin:.15,bars:false});
       });
       const tx=-w*.33,tz=-d*.30;
       m.cylinder("factoryBrick",tx,7.8,tz,.99,.57,15.60,12);
       m.cylinder("brick",tx,15.56,tz,.68,.68,.45,12);
       m.cylinder("iron",tx,15.83,tz,.52,.52,.12,12);
       break;
     }
     case "dance": {
       m.cylinder("stone",0,.11,0,10.4,10.4,.22,36);
       m.cylinder("paleWood",0,.24,0,9.6,9.6,.24,36);
       for(let i=0;i<12;i++){
         const angle=Math.PI*.10+i*Math.PI*.149;
         const sx=Math.cos(angle)*9.9,sz=Math.sin(angle)*9.9;
         m.box("wood",sx,.88,sz,.18,1.37,.18);
         if(i<11){
           const next=angle+Math.PI*.149;
           m.line("paleWood",[sx,1.23,sz],[Math.cos(next)*9.9,1.23,Math.sin(next)*9.9],.17,true);
         }
       }
       m.box("wood",0,.72,-6.15,8.0,.88,3.1);
       for(const xx of [-3.85,3.85])for(const zz of [-7.55,-4.77])m.box("wood",xx,2.02,zz,.18,2.61,.18);
       hipRoof(m,0,3.4,-6.15,8.36,3.61,.65,"greenRoof");
       break;
     }
     case "zvorykinHouse": {
       cityPrism(m,"stone",outline,base,1.13-base);
       cityPrism(m,"peach",outline,1.10,10.15);
       hipRoof(m,0,11.29,0,w+.40,d+.45,2.05,"greenRoof");
       cityFacades(m,outline,(f,length)=>{
         for(const level of [1.32,4.52,7.67,10.93])fbox(m,"trim",f,0,level,length+.08,.24,.29,.13);
         const bays=Math.max(1,Math.round(length/3.23));
         for(let i=0;i<bays;i++){
           const u=((i+.5)/bays-.5)*length;
           for(const floor of [2.02,5.15,8.18])archWindow(m,f,u,floor,1.16,1.78,{thin:.11});
           if(i===0||i===bays-1)fbox(m,"trim",f,u+(i===0?-.70:.70),6.28,.35,8.97,.18,.13);
         }
       });
       break;
     }
     case "school":
     case "flats": {
       const school=site.kind==="school",floors=site.floors??3,band=h/floors;
       cityPrism(m,"stone",outline,base,.89-base);
       cityPrism(m,site.color??"brickLight",outline,.84,h-.83);
       cityPrism(m,site.roof??"slate",outline,h-.04,.23);
       cityFacades(m,outline,(f,length)=>{
         const bays=Math.max(1,Math.floor(length/(school?3.35:3.40))),step=length/bays;
         fbox(m,"plasterBand",f,0,h-.23,length,.24,.18,.10);
         for(let floor=0;floor<floors;floor++)for(let i=0;i<bays;i++){
           const u=(i+.5)*step-length/2,center=floor*band+band*.62;
           if(!school&&floors>2&&i%3===1&&floor>0&&length>7){
             fbox(m,"stone",f,u,center-band*.26,Math.min(2.55,step*.85),.13,1.05,.49);
             fbox(m,"plasterBand",f,u,center-band*.12,Math.min(2.5,step*.84),.56,.09,.94);
           }
           cityGlazing(m,f,u,center,Math.min(school?1.76:1.28,step*.61),Math.min(1.79,band*.51));
         }
       });
       if(school){
         m.box("stone",0,.25,d*.5+.93,8,.48,2.15);
         m.box("dark",0,1.46,d*.5+.28,5.5,2.89,.57);
         m.box("cream",0,3.19,d*.5+1.0,7.6,.38,2.41);
         m.box("factoryBlue",0,3.66,d*.5+.19,7.1,.78,.37);
         signs.push(["ЛИЦЕЙ № 1",6.9,.9,0,3.67,d*.5+.398]);
       }else if(floors===2){
         hipRoof(m,0,h-.02,0,w+.52,d+.50,2.15,"slate");
         for(const u of [-w*.19,w*.22])m.box("factoryBrick",u,h+1.7,-d*.14,.61,1.07,.69);
       }
       break;
     }
     case "crocodile":
     case "iceHall": {
       const ice=site.kind==="iceHall",main=ice?"icy":"crocGreen",trim=ice?"iceBlue":"crocYellow";
       cityPrism(m,"stone",outline,base,.66-base);
       cityPrism(m,main,outline,.61,h-.59);
       cityPrism(m,ice?"slate":"iron",outline,h,.28);
       cityFacades(m,outline,(f,length)=>{
         fbox(m,trim,f,0,h-.57,length,.91,.17,.09);
         const bays=Math.max(1,Math.round(length/(ice?5:4.1))),step=length/bays;
         for(let i=0;i<bays;i++){
           const u=(i+.5)*step-length/2;
           if(!ice||i%3===1)cityGlazing(m,f,u,1.74,Math.min(2.8,step*.76),2.2);
           if(!ice)cityGlazing(m,f,u,5.32,Math.min(2.7,step*.73),1.58);
           if(i%2===0)fbox(m,ice?"factoryBlue":"crocYellow",f,u-step*.45,h*.49,.33,h*.84,.11,.10);
         }
       });
       const entranceW=Math.min(ice?20:13,w*.46);
       m.box("dark",0,2.30,d*.50+.14,entranceW,4.48,.40);
       for(const x of [-1,1])fbox(m,"glass",frontage,x*entranceW*.19,1.66,entranceW*.32,2.45,.11,.40);
       m.box(trim,0,4.49,d*.50+.77,entranceW+1,.29,1.60);
       m.box(ice?"factoryBlue":"crocGreen",0,5.16,d*.5+.27,entranceW,.90,.43);
       signs.push([ice?"КРИСТАЛЛ":"КРОКОДИЛ",entranceW*.83,1.05,0,5.16,d*.5+.501]);
       break;
     }
     case "industry": {
       const body=block.levels?Math.min(19,Math.max(6,block.levels*3.1)):h;
       cityPrism(m,site.color,outline,base,body-base);
       cityPrism(m,site.roof,outline,body,Math.max(.26,body*.025));
       cityFacades(m,outline,(f,length)=>{
         const bays=Math.min(22,Math.max(1,Math.floor(length/7)));
         for(let i=0;i<bays;i++){
           const u=((i+.5)/bays-.5)*length;
           fbox(m,"glass",f,u,body*.62,Math.min(4.2,length/bays*.68),2.02,.06,.06);
           if(i%4===0)fbox(m,"iron",f,u,1.63,Math.min(3.4,length/bays*.69),3.1,.09,.07);
         }
       });
       break;
     }
     case "market": {
       m.box("stone",0,.04,0,39,.23,4.16);
       for(let i=0;i<7;i++){
         const x=(i-3)*5.15,roof=["awning","maroon","greenRoof"][i%3];
         m.box("paleWood",x,.79,0,4.01,.19,2.32);
         for(const xx of [-1.96,1.96])for(const zz of [-1.28,1.28])m.box("wood",x+xx,1.27,zz,.115,2.45,.115);
         hipRoof(m,x,2.43,0,4.52,3.11,.70,roof);
       }
       break;
     }
   }
   const root=m.finish();
   for(const [text,width,height,x,y,z] of signs)citySign(root,text,width,height,x,y,z);
   root.userData.footprint=block?.osmId;
 }
 return assembly;
}


 function bellTower(m,x,z,w,start,h,tone,roof){
   m.box(tone,x,start*.5,z,w,start,w*1.02);
   m.box("trim",x,start*.47,z,w*1.08,.6,w*1.09);
   for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
     const f=[x+w*.51*Math.sin(t),z+w*.52*Math.cos(t),t];
     archWindow(m,f,0,start*.55,w*.32,start*.31,{bars:false,thin:.14});
     for(const u of [-.37,.37])fbox(m,"trim",f,u*w,start*.71,.37,start*.42,.22);
   }
   const base=start+h*.48;
   m.cylinder(tone,x,base,z,w*.49,w*.44,h,8,Math.PI/8);
   m.cylinder("trim",x,start+.18,z,w*.65,w*.63,.48,8,Math.PI/8);
   m.cylinder("trim",x,start+h,z,w*.56,w*.53,.59,8,Math.PI/8);
   for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
     const f=[x+.46*w*Math.sin(t),z+.46*w*Math.cos(t),t];
     archWindow(m,f,0,start+h*.18,w*.30,h*.59,{bars:false,thin:.12});
   }
   m.radial(roof,x,start+h+.3,z,[[0,0],[1,0],[.88,.20],[.62,.50],[.30,.81],[.12,1]],w*.55,w*.69,16);
   m.cylinder("metalRoof",x,start+h+w*.94,z,w*.12,w*.025,w*.52,10);
   cross(m,x,start+h+w*1.22,z,w*.24);
 }
 function wing(m,x,w,d,h,tone,roof){
   m.box("calcareous",x,.25,0,w+.22,.5,d+.25);
   m.box(tone,x,h/2,0,w,h,d);
   m.box("trim",x,h-.28,0,w+.2,.24,d+.28);
   hipRoof(m,x,h,0,w+.34,d+.35,Math.min(2.7,d*.27),roof);
   for(const side of [-1,1]){
     for(const u of [-.24,0,.24])archWindow(m,[x,side*d*.50,side>0?0:Math.PI],u*w,h*.35,
       Math.max(.40,Math.min(1.48,w*.14)),Math.max(1,h*.41),{thin:.12,bars:false});
   }
 }
 function gateArch(m,w,d,h,{center=0,offset=0,radius=w*.24}={}){
   const spring=2.05;
   const opening=Array.from({length:13},(_,i)=>{
     const a=i*Math.PI/12;
     return [offset+radius*Math.cos(a),spring+radius*Math.sin(a)];
   });
   m.placeShape("wallLime",[[-w/2,0],[-w/2,h],[w/2,h],[w/2,0],[offset+radius,0],...opening,[offset-radius,0]],
     center,0,-d/2,0,d);
   for(const side of [-1,1]){
     const f=[center,side*d/2,side>0?0:Math.PI];
     for(const x of [offset-radius-.17,offset+radius+.17])fbox(m,"trim",f,side*x,1.04,.26,2.08,.19);
     const rim=opening.map(([x,y])=>surfaceXY(f,side*(offset+(x-offset)*1.08),spring+(y-spring)*1.08,.11));
     for(let i=1;i<rim.length;i++)m.line("trim",rim[i-1],rim[i],.19);
   }
 }
 function monasteryEnclosure(scene,site,mats){
   const place=byId.get(site.place),roofed=site.style==="roofed";
   const roof=site.style==="silverCrenels"?"wallSilver":"wallGreen";
   const m=model(scene,"Ограда: "+place.title,{x:0,y:0,z:0},0,mats);
   const body=site.height,thickness=roofed?1.10:1.02;
   for(const [ax,az,bx,bz] of site.walls){
     const distance=Math.hypot(bx-ax,bz-az);
     const count=Math.max(1,Math.ceil(distance/5.7)),length=distance/count;
     const tx=(bx-ax)/distance,tz=(bz-az)/distance,yaw=-Math.atan2(tz,tx);
     for(let i=0;i<count;i++){
       const startX=ax+tx*length*i,startZ=az+tz*length*i;
       const x=startX+tx*length/2,z=startZ+tz*length/2;
       const y=groundHeight(x,z),floor=Math.min(y,groundHeight(startX,startZ),groundHeight(startX+tx*length,startZ+tz*length))-.45;
       const sill=y+body-.67;
       const cx=localX(x),cz=localZ(z);
       m.box("wallLime",cx,(floor+sill)/2,cz,length+.08,sill-floor,thickness,yaw);
       m.box("wallShade",cx,floor+.36,cz,length+.10,.68,thickness+.13,yaw);
       m.box("wallTrim",cx,sill-.18,cz,length+.10,.15,thickness+.17,yaw);
       if(length>3.3)m.box("wallTrim",localX(startX), (floor+sill-.2)/2,localZ(startZ),
         .28,sill-floor-.20,thickness+.24,yaw);
       const teeth=Math.max(1,Math.round(length/1.27)),stride=length/teeth;
       for(let j=0;j<teeth;j++){
         const offset=(j+.5)*stride-length/2,xx=cx+tx*offset,zz=cz+tz*offset;
         const merlon=Math.max(.15,stride-Math.min(.21,stride*.30)),half=merlon/2;
         if(roofed)m.box("wallLime",xx,sill+.32,zz,merlon,.68,thickness,yaw);
         else{
           const leftX=xx+tz*thickness*.5,leftZ=zz-tx*thickness*.5;
           m.placeShape("wallLime",[[-half,0],[half,0],[half,.49],[0,.93],[-half,.49]],leftX,sill,leftZ,yaw,thickness);
           m.placeShape(roof,[[-half-.04,.49],[0,.93],[half+.04,.49],[half+.04,.55],[0,.99],[-half-.04,.55]],
             leftX+tz*.05,sill,leftZ-tx*.05,yaw,thickness+.10);
         }
       }
       if(roofed){
         const cap=thickness/2+.17;
         m.box("wallTrim",cx,y+body+.005,cz,length+.07,.16,thickness+.24,yaw);
         m.placeShape(roof,[[-cap,0],[0,.48],[cap,0]],localX(startX-tx*.035),y+body+.08,localZ(startZ-tz*.035),yaw+Math.PI/2,length+.07);
         if(length>3.3){
           const inner=(place.x-x)*(-tz)+(place.y-z)*tx>=0?1:-1;
           const face=[cx-inner*tz*thickness/2,cz+inner*tx*thickness/2,yaw+(inner<0?Math.PI:0)];
           archPlate(m,"wallShade",face,0,y+.22,length*.80,body*.64,.031,.02);
           archPlate(m,"wallPanel",face,0,y+.27,length*.744,body*.61,.057,.02);
         }
       }
     }
   }
   for(const [x,z] of site.towers){
     const y=groundHeight(x,z),cx=localX(x),cz=localZ(z);
     const rounded=site.style==="greenCrenels",r=rounded?3.2:2.7,h=rounded?7.5:6.55;
     m.cylinder("wallLime",cx,y+h/2-.19,cz,r*1.03,r,h+.38,8,Math.PI/8);
     for(const level of [.28,h*.57,h-.15])m.cylinder("wallTrim",cx,y+level,cz,r*1.075,r*1.075,.25,8,Math.PI/8);
     for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
       const f=[cx+r*.93*Math.sin(t),cz+r*.93*Math.cos(t),t];
       archWindow(m,f,0,y+h*.65,.68,1.16,{border:"wallTrim",glass:"dark",thin:.095,bars:false});
     }
     const profile=rounded?[[0,0],[1,0],[.92,.21],[.73,.54],[.47,.81],[.15,1]]:[[0,0],[1,0],[.12,1]];
     const rise=rounded?2.68:3.35;
     m.radial("wallSilver",cx,y+h,cz,profile,r*1.10,rise,8);
     m.cylinder("wallSilver",cx,y+h+rise+.16,cz,.25,.16,.38,12);
     m.line("iron",[cx,y+h+rise+.34,cz],[cx,y+h+rise+1.25,cz],.048);
     m.line("iron",[cx,y+h+rise+1.10,cz],[cx+.50,y+h+rise+1.10,cz],.043);
   }
   return m.finish();
 }
 function detailModel(scene,house,a,mats){
   const {w,d,yaw,origin}=orientedFootprint(a);
   origin.y=groundHeight(origin.x,origin.z);
   // The longer axis of the Kirill church runs across the wall, in the direction of the passage.
   const m=model(scene,house.title||house.display,origin,yaw+(house.id===597408202?Math.PI/2:0),mats);
   const width=Math.max(2.9,d),length=Math.max(width,w);
   switch(house.id){
     case 294501054:{
       // White classical church, one gray main dome and a tall bell tower.
       wing(m,-length*.05,length*.63,width*.72,7.1,"lime","silver");
       m.cylinder("lime",length*.20,5.7,0,width*.41,width*.41,10.9,16);
       m.radial("silver",length*.20,11.1,0,[[0,0],[1,0],[.88,.40],[.58,.70],[.22,1]],width*.43,4.25,20);
       drum(m,length*.20,15.06,0,width*.075,1.58,"silver");
       bellTower(m,-length*.36,0,width*.47,16.1,8.1,"lime","silver");
       break;
     }
     case 492601921:{
       // Octagonal tent is the distinctive restored silhouette.
       const body=width*.89;
       m.box("lime",0,3.25,0,body,6.5,body);
       m.cylinder("lime",0,6.7,0,body*.52,body*.49,2.2,8,Math.PI/8);
       m.cylinder("silver",0,12.1,0,body*.53,body*.10,9.1,8,Math.PI/8);
       for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
         archWindow(m,[body*.5*Math.sin(t),body*.5*Math.cos(t),t],0,1.6,1.25,2.85,{bars:false});
         const sin=Math.sin(t),cos=Math.cos(t);
         m.line("trim",[body*.47*sin,8.1,body*.47*cos],[body*.10*sin,16.4,body*.10*cos],.13);
       }
       onion(m,0,17,0,1,1.34,"charcoal");
       break;
     }
     case 294501053:
       cathedralBody(m,{w:length*.68,d:width*.88,h:12.3,roof:"charcoal"});
       apses(m,length*.68,width*.88,Math.min(2.9,width*.14),"lime","silver");
       wing(m,-length*.38,length*.32,width*.65,7,"lime","silver");
       break;
     case 589403359:
       wing(m,0,length*.84,width*.80,7.0,"lime","silver");
       drum(m,length*.20,8.8,0,width*.12,2.45,"silver");
       bellTent(m,-length*.34,0,width*.35,9,"lime","silver",5.8);
       break;
     case 111354654:
     case 493884355:{
       const dormition=house.id===493884355, bodyX=length*.21, radius=width*(dormition?.31:.28);
       wing(m,-length*.06,length*.73,width*.8,dormition?7.2:6.8,"skyPlaster","silver");
       m.cylinder("skyPlaster",bodyX,4.35,0,radius,radius,8.7,20);
       m.cylinder("trim",bodyX,8.55,0,radius*1.04,radius*1.04,.28,20);
       m.radial("silver",bodyX,8.7,0,[[0,0],[1,0],[.94,.29],[.68,.75],[.26,1]],radius*1.04,3.2,20);
       drum(m,bodyX,11.55,0,radius*.29,1.38,"gilt","skyPlaster");
       bellTower(m,-length*.36,0,width*.37,dormition?12:10.7,6.15,"skyPlaster",dormition?"gilt":"silver");
       break;
     }
     case 153943140:
       wing(m,-length*.04,length*.86,width*.76,9.2,"yellow","silver");
       m.cylinder("yellow",length*.36,3.75,0,width*.29,width*.29,7.5,16);
       m.cylinder("silver",length*.36,7.75,0,width*.31,width*.24,.6,16);
       for(const [u,v,r] of [[.16,0,.14],[.04,-.23,.075],[.04,.23,.075],[.28,-.23,.075],[.28,.23,.075]])
         drum(m,length*u,11.15,width*v,width*r,2.3,"gilt","yellow");
       bellTower(m,-length*.35,0,width*.40,12,5.4,"yellow","green");
       break;
     case 492779353:{
       const w=width*.77;
       m.box("brick",length*.08,3,0,w,6,w);
       m.box("trim",length*.08,5.85,0,w*1.04,.24,w*1.04);
       m.cylinder("green",length*.08,8,0,w*.61,w*.14,4.1,8,Math.PI/8);
       m.cylinder("brick",length*.08,10.2,0,w*.13,w*.13,.8,12);
       onion(m,length*.08,10.55,0,w*.15,1.55,"gilt");
       wing(m,-length*.32,length*.34,width*.56,3.9,"brick","green");
       for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
         const f=[length*.08+w*.50*Math.sin(t),w*.50*Math.cos(t),t];
         archWindow(m,f,0,1.55,1.13,2.35,{bars:false,thin:.12});
       }
       break;
     }
     case "r8311095":{
       // White masonry, a light-blue metal roof and a single gilded dome.
       const east=Math.cos(yaw)<0?-1:1, center=east*length*.13;
       wing(m,-east*length*.15,length*.55,width*.77,6.1,"lime","blueRoof");
       wing(m,center,length*.40,width*.94,8.4,"lime","blueRoof");
       const apse=width*.27;
       m.cylinder("lime",east*length*.34,2.8,0,apse,apse,5.6,16);
       m.cylinder("blueRoof",east*length*.34,6.1,0,apse*1.06,apse*.46,1.1,16);
       drum(m,center,9.4,0,width*.19,2.8,"gilt");
       break;
     }
     case 589453383:{
       const east=Math.cos(yaw)<0?-1:1, x=east*length*.13;
       const nave=width*.88,radius=nave*.36;
       wing(m,-east*length*.10,length*.63,nave,7.4,"lime","green");
       m.box("lime",x,6.25,0,nave*.92,12.5,nave);
       m.cylinder("lime",x,13.45,0,radius,radius,2,8,Math.PI/8);
       m.radial("green",x,14.4,0,[[0,0],[1,0],[.94,.34],[.64,.74],[.22,1]],radius*1.13,4,24);
       drum(m,x,18.1,0,radius*.24,1.25,"gilt");
       const apse=width*.29;
       m.cylinder("lime",east*length*.35,3.0,0,apse,apse,6,20);
       m.cylinder("green",east*length*.35,6.5,0,apse*1.06,apse*.33,1.1,20);
       for(const sign of [-1,1])archWindow(m,[x,sign*nave*.50,sign>0?0:Math.PI],0,7.65,nave*.17,3.0,{bars:false});
       break;
     }
     case 619371355:
       bellTower(m,0,0,width*.91,12.6,6.2,"lime","green");
       break;
     case 629244685:{
       const w=width*.92,base=5.8;
       m.box("calcareous",0,.22,0,w+.44,.44,w+.44);
       m.box("brick",0,base/2,0,w,base,w);
       for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
         const f=[w*.5*Math.sin(t),w*.5*Math.cos(t),t];
         archWindow(m,f,0,.65,w*.53,2.4,{border:"brick",thin:.19,bars:false});
         archWindow(m,f,0,3.57,w*.49,1.74,{border:"brick",thin:.15,bars:false});
       }
       m.cylinder("silver",0,base+.81,0,w*.74,w*.16,1.62,4,Math.PI/4);
       drum(m,0,base+1.51,0,w*.125,.62,"gilt","brick");
       break;
     }
     case 621400178:
       wing(m,0,length*.84,width*.84,3.55,"ochreDark","charcoal");
       drum(m,length*.09,4.7,0,Math.max(.36,width*.12),.9,"gilt","ochreDark");
       break;
     case 597408199:
     case 597408202:{
       const main=house.id===597408202,span=(main?d:w)*.99,depth=(main?w:d)*.94,h=main?8.1:6.8;
       gateArch(m,span,depth,h);
       m.box("wallTrim",0,h-.08,0,span+.30,.23,depth+.30);
       hipRoof(m,0,h,0,span+.50,depth+.48,main?2.55:1.92,"wallGreen");
       drum(m,0,h+(main?2.36:1.77),0,width*.095,1.25,"charcoal");
       for(const side of [-1,1]){
         const f=[0,side*depth*.5,side>0?0:Math.PI];
         for(const x of [-span*.25,0,span*.25])archWindow(m,f,x,h-2.85,span*.085,1.68,{bars:false,thin:.095});
       }
       break;
     }
     case "r10165772":{
       const r=width*.48,h=5.75;
       m.cylinder("wallLime",0,h*.5,0,r,r,h,8,Math.PI/8);
       for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
         const f=[r*.925*Math.sin(t),r*.925*Math.cos(t),t];
         archWindow(m,f,0,.82,1.36,2.75,{border:"brick",thin:.28,bars:false});
         for(const u of [-r*.33,r*.33])fbox(m,"brick",f,u,4.5,.31,1.28,.16);
       }
       m.cylinder("wallTrim",0,h,0,r*1.08,r*1.08,.32,8,Math.PI/8);
       m.cylinder("charcoal",0,h+1.43,0,r*1.13,.28,2.86,8,Math.PI/8);
       onion(m,0,h+2.75,0,.57,.92,"charcoal");
       break;
     }
     case 493655279:{
       // Dark log walls, distinct roof tiers and silver-clad heads.
       const depth=width*.78, nave=length*.16, tower=-length*.31;
       m.box("calcareous",0,.25,0,length*.89,.5,depth);
       m.box("wood",0,2.53,0,length*.84,4.7,depth);
       m.box("wood",nave,4.05,0,length*.40,8.1,depth);
       hipRoof(m,nave,8.02,0,length*.43,depth*1.09,4.4,"silver");
       hipRoof(m,length*.35,4.86,0,length*.22,depth*.84,2.6,"silver");
       m.box("wood",tower,4.24,0,depth*.61,8.48,depth*.64);
       hipRoof(m,tower,8.42,0,depth*.72,depth*.72,3.18,"silver");
       drum(m,nave,11.62,0,width*.103,1.18,"silver","wood");
       onion(m,tower,11.53,0,width*.074,1.32,"silver");
       for(const side of [-1,1]){
         const f=[0,side*depth*.5,side>0?0:Math.PI];
         for(let y=.75;y<4.45;y+=.32)fline(m,"woodTrim",f,-length*.40,y,length*.40,y,.06);
         for(const x of [-length*.18,0,length*.20])fbox(m,"ink",f,x,2.56,.72,1.0,.14);
       }
       break;
     }
     default:{
       // Approximate, scaled church/chapel form where individual survey is absent.
       const chapel=house.type==="chapel",tone=chapel?"trim":"lime";
       const h=T.MathUtils.clamp(house.modelHeight,chapel?3:4.8,chapel?8:12);
       wing(m,0,length*.85,width*.84,h,tone,"silver");
       drum(m,chapel?0:length*.18,h+Math.min(2,width*.20),
         0,Math.max(.52,width*(chapel?.14:.13)),Math.max(.68,width*.17),"charcoal");
       if(!chapel&&length>17)bellTower(m,-length*.33,0,width*.31,h*.92,width*.40,tone,"silver");
     }
   }
   return m.finish();
 }
 window.createCivicModels=scene=>{
   const models=[];
   const kit=civicKit(), materials=civicMaterials(T,false), cityMats=cityLandmarkMaterials();
   for(const [id,site] of Object.entries(D.civic)){
     const place=byId.get(id), house=housesById.get(id);
     if(site.cityModel){
       const root=addCityLandmark(scene,site,cityMats,D.cityMeshes),meshes=[];
       root.traverse(node=>{
         if(!node.isMesh)return;
         node.userData.place=place;
         const footprint=node.parent?.userData.footprint;
         const building=footprint&&housesById.get(footprint);
         if(building)node.userData.house=building;
         meshes.push(node);
       });
       root.updateMatrixWorld(true);
       models.push({root,place,site,meshes,box:new T.Box3().setFromObject(root)});
       continue;
     }
     const dimensions=house?orientedFootprint({ring:site.ring,y:0}):null;
     const x=dimensions?.origin.x??site.x,z=dimensions?.origin.z??site.z;
     let y=groundHeight(x,z),baseDepth;
     if(site.kind==="memorialTrain"||site.kind==="locomotive"){
       const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
       const reach=site.kind==="locomotive"?11.1:10;
       const levels=[-reach,0,reach].flatMap(u=>[-2,0,2].map(v=>groundHeight(x+u*c+v*s,z-u*s+v*c)));
       y=Math.max(...levels)+.08;baseDepth=y-Math.min(...levels)+.4;
     }
     const root=addCivicModel(T,scene,{...site,x:localX(x),z:localZ(z),y,baseDepth,
       width:dimensions?.w,depth:dimensions?.d},kit,materials);
     root.updateMatrixWorld(true);
     for(const mesh of root.children)mesh.userData[house?"house":"place"]=house||place;
     models.push({root,place,site,house,meshes:root.children,box:new T.Box3().setFromObject(root)});
   }
   const pickable=[];
   return {pickable,update(frustum,town){
     const visible=[];
     pickable.length=0;
     for(const {root,place,site,house,meshes,box} of models){
       const detailedBuilding=house||site.blocks?.length;
       const showAlternate=site.previewOf?state.place?.id===place.id:state.place?.previewOf!==place.id;
       const minimumScale=site.kind==="industry" ? .09 : detailedBuilding ? .16 : .25;
       root.visible=showAlternate&&active.has(place.group)&&(!detailedBuilding||town)&&
         state.s>=minimumScale&&frustum.intersectsBox(box);
       if(root.visible){
         pickable.push(...meshes);
         visible.push([place.id,box]);
       }
     }
     return visible;
   }};
 };
 return function create(scene){
   const world=new T.Group(), churchHouses=houses.filter(hasTempleModel);
   const indexed=new Map(churchHouses.map(h=>[h.id,h]));
   const groups=new Map();
   let made=false;
   function prepare(){
     if(made)return;
     made=true;
     const materials=Object.fromEntries(Object.entries({...palette,
       silver:[0x777d83],metalRoof:[0x687177],blueRoof:[0x87aabb],brick:[0x934b38],skyPlaster:[0x83aabc],
       wood:[0x554335],woodTrim:[0x75604a],wallLime:[0xe9e7db],wallTrim:[0xf2f1e8],wallShade:[0xc9c5b6],
       wallPanel:[0xdcd9cd],wallGreen:[0x366b55],wallSilver:[0x7b8284]})
       .map(([key,[color]])=>[key,new T.MeshLambertMaterial({color})]));
     const anchor=id=>{
       const house=indexed.get(id),ring=D.features.building[house.index].slice(0,-2);
       const {l,r,t,b}=house.shape,x=(l+r)/2,z=(t+b)/2;
       return {ring,x,z,y:groundHeight(x,z)};
     };
     function add(ids,factory){
       const count=world.children.length;factory();
       const roots=world.children.slice(count);
       if(roots.length!==ids.length)throw new Error("Количество моделей храмов не совпадает с контурами");
       roots.forEach((root,i)=>{
         const house=indexed.get(ids[i]);
         root.position.set(localX(root.position.x),groundHeight(root.position.x,root.position.z),localZ(root.position.z));
         root.updateMatrixWorld(true);
         for(const mesh of root.children)mesh.userData.house=house;
         groups.set(house.id,{root,box:new T.Box3().setFromObject(root)});
       });
     }
     add([493655278,493655281],()=>{
       const gate=trinity(world,anchor(493655278),materials,
         (model,w,d,h)=>gateArch(model,w,d,h,{center:-2.8,offset:2.8,radius:1.65}));
       const {w,d,yaw,origin}=orientedFootprint(anchor(493655281));
       const scale=w/15.4,shift=2.8*scale;
       gate.position.set(origin.x+Math.cos(yaw)*shift,origin.y,origin.z-Math.sin(yaw)*shift);
       gate.rotation.y=yaw;
       gate.scale.set(scale,1,d/6.9);
     });
     add([122430565],()=>annunciation(world,anchor(122430565),materials));
     add([122062524,122062574],()=>spaso(world,{spasoCathedral:anchor(122062524),spasoChurch:anchor(122062574)},materials));
     add([493666056],()=>nicholas(world,anchor(493666056),materials));
     for(const house of churchHouses)if(!groups.has(house.id))add([house.id],()=>detailModel(world,house,anchor(house.id),materials));
     for(const site of D.monasteryWalls){
       const box=new T.Box3(),place=byId.get(site.place);
       for(const [ax,az,bx,bz] of site.walls){
         for(const [x,z] of [[ax,az],[bx,bz]])box.expandByPoint(new T.Vector3(localX(x),groundHeight(x,z),localZ(z)));
       }
       box.min.addScalar(-4);box.max.add(new T.Vector3(4,13,4));
       groups.set(site.place,{box,build(){
         const root=monasteryEnclosure(world,site,materials);
         root.updateMatrixWorld(true);
         for(const mesh of root.children)mesh.userData.place=place;
         return root;
       }});
     }
     scene.add(world);
   }
   const pickable=[];
   function update(visible,frustum){
     if(visible)prepare();
     const drawn=[];
     pickable.length=0;
     for(const [id,group] of groups){
       const inView=visible&&frustum.intersectsBox(group.box);
       if(inView&&!group.root){
         group.root=group.build();
         group.box.setFromObject(group.root);
       }
       if(group.root)group.root.visible=inView;
       if(inView){
         pickable.push(...group.root.children);
         drawn.push([indexed.get(id)?.osmId??id,group.box]);
       }
     }
     return drawn;
   }
   return {update,pickable};
 };
})();

function bridgeDecks(){
 const vertices=[], indices=[];
 for(const [kind,width] of [["bridgeRoad",8],["bridgeRail",5]]){
   for(const flat of D.features[kind]){
     const last=flat.length-2;
     if(last<2)continue;
     const firstHeight=groundHeight(flat[0],flat[1]);
     const lastHeight=groundHeight(flat[last],flat[last+1]);
     let distance=0;
     const cumulative=[0];
     for(let i=2;i<=last;i+=2){
       distance+=Math.hypot(flat[i]-flat[i-2],flat[i+1]-flat[i-1]);cumulative.push(distance);
     }
     if(!distance)continue;
     const offset=vertices.length/3;
     for(let i=0;i<=last;i+=2){
       const prev=Math.max(0,i-2),next=Math.min(last,i+2);
       const dx=flat[next]-flat[prev],dy=flat[next+1]-flat[prev+1],length=Math.hypot(dx,dy)||1;
       const f=cumulative[i/2]/distance;
       const height=Math.max(groundHeight(flat[i],flat[i+1])+1.2,firstHeight+(lastHeight-firstHeight)*f+1.2);
       const x=localX(flat[i]),z=localZ(flat[i+1]),pad=width/2/length;
       vertices.push(x-dy*pad,height,z+dx*pad,x+dy*pad,height,z-dx*pad);
       const a=offset+i;
       if(i<last)indices.push(a,a+1,a+2,a+1,a+3,a+2);
     }
   }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 return new T.Mesh(geometry,new T.MeshLambertMaterial({color:"#d6be99",side:T.DoubleSide}));
}

function approachRoad(line){
 const road=new T.Group(),samples=[];
 let distance=0;
 for(let i=1;i<line.length;i++){
   const [ax,az]=line[i-1],[bx,bz]=line[i],length=Math.hypot(bx-ax,bz-az);
   const steps=Math.ceil(length/1.8);
   for(let step=0;step<steps;step++){
     const u=step/steps;
     samples.push([ax+(bx-ax)*u,az+(bz-az)*u,distance+length*u]);
   }
   distance+=length;
 }
 samples.push([...line.at(-1),distance]);
 function surface(left,right,color,lift,dashed=false){
   const positions=[],colors=[],indices=[],columns=Math.ceil((right-left)/2);
   for(const [index,[x,z,along]] of samples.entries()){
     const [ax,az]=samples[Math.max(0,index-1)],[bx,bz]=samples[Math.min(samples.length-1,index+1)];
     const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
     const opacity=Math.min(1,along/26,(distance-along)/26);
     for(let column=0;column<=columns;column++){
       const offset=left+(right-left)*column/columns;
       const px=x-offset*dz/length,pz=z+offset*dx/length;
       positions.push(localX(px),groundHeight(px,pz)+lift,localZ(pz));
       colors.push(1,1,1,opacity);
       if(!index||!column||(dashed&&Math.floor(along/4)%2))continue;
       const at=index*(columns+1)+column,above=at-columns-1;
       indices.push(above-1,above,at-1,above,at,at-1);
     }
   }
   const geometry=new T.BufferGeometry();
   geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
   geometry.setAttribute("color",new T.Float32BufferAttribute(colors,4));
   geometry.setIndex(indices);
   geometry.computeVertexNormals();
   const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({
     color,side:T.DoubleSide,vertexColors:true,transparent:true,depthWrite:false
   }));
   mesh.renderOrder=road.children.length+1;
   road.add(mesh);
 }
 surface(-5.0,5.0,"#a1967e",.100);
 surface(-3.6,3.6,"#555756",.115);
 surface(-.055,.055,"#e7e4d0",.133,true);
 return road;
}

function approachShelterbelt(ring){
 const belt=new T.Group(),points=[];
 const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
 function inside(x,z){
   let crossed=false;
   for(let i=1;i<ring.length;i++){
     const [ax,az]=ring[i-1],[bx,bz]=ring[i];
     if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)crossed=!crossed;
   }
   return crossed;
 }
 for(let x=Math.min(...xs);x<Math.max(...xs);x+=5){
   for(let z=Math.min(...zs);z<Math.max(...zs);z+=5){
     const u=x+hash(x,z)*3.5,v=z+hash(z,x)*3.5;
     if(inside(u,v))points.push([u,v,8.3+hash(x+12,z)*3.7]);
   }
 }
 const trunk=new T.InstancedMesh(new T.CylinderGeometry(.11,.22,1,6),
   new T.MeshLambertMaterial(),points.length);
 const leaves=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),
   new T.MeshLambertMaterial(),points.length*2);
 const tree=new T.Object3D(),color=new T.Color();
 for(const [i,[x,z,h]] of points.entries()){
   const ground=groundHeight(x,z),turn=hash(i,73)*Math.PI*2,radius=h*(.23+hash(i,42)*.09);
   tree.rotation.y=turn;
   tree.position.set(localX(x),ground+h*.25,localZ(z));
   tree.scale.set(1,h*.55,1);
   tree.updateMatrix();
   trunk.setMatrixAt(i,tree.matrix);
   trunk.setColorAt(i,color.set(i%4===0?"#aaa28c":"#756450"));
   for(const crown of [0,1]){
     tree.position.set(localX(x)+crown*radius*.55*Math.cos(turn),
       ground+h*(.70-crown*.12),localZ(z)+crown*radius*.55*Math.sin(turn));
     tree.scale.set(radius*(1-crown*.22),h*(.32-crown*.10),radius*(.88-crown*.18));
     tree.updateMatrix();
     leaves.setMatrixAt(i*2+crown,tree.matrix);
     leaves.setColorAt(i*2+crown,color.setHSL(.25+hash(i,17)*.06,.28,.22+hash(i,8)*.08));
   }
 }
 belt.add(trunk,leaves);
 return belt;
}

window.createAtlas3d=function(surface){
 const context=surface.getContext("webgl2",{alpha:false,antialias:true});
 if(!context)return null;
 const renderer=new T.WebGLRenderer({canvas:surface,context,antialias:true});
 const scene=new T.Scene();
 scene.background=new T.Color("#e4dfc6");
 scene.fog=new T.Fog("#e4dfc6",12500,28000);
 scene.add(new T.HemisphereLight("#fff5da","#9b9075",2));
 const sunlight=new T.DirectionalLight("#fff1cc",1.75);
 sunlight.position.set(-5,8,-3);scene.add(sunlight);

 const textureCanvas=document.createElement("canvas");
 const painter=textureCanvas.getContext("2d");
 const texture=new T.CanvasTexture(textureCanvas);
 texture.colorSpace=T.SRGBColorSpace;
 texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const material=new T.MeshLambertMaterial({color:"#a49c8e"});
 const terrain=new T.Mesh(terrainGeometry(),material);
 scene.add(terrain);
 const bridges=bridgeDecks();
 const entryRoad=approachRoad(D.bylinaApproach.road);
 const entryBelt=approachShelterbelt(D.bylinaApproach.shelterbelt);
 scene.add(bridges,entryRoad,entryBelt);
 const images=Object.fromEntries(["land","plain","roads"].map(key=>{
   const image=new Image();
   image.onload=redraw;image.src=D.terrain3d[key];
   return [key,image];
 }));
 let lastSkin="";
 function updateSkin(nature,transport){
   const key=nature?"land":"plain", stamp=key+String(transport);
   if(stamp===lastSkin||!images[key].naturalWidth||(transport&&!images.roads.naturalWidth))return;
   const image=images[key];
   if(textureCanvas.width!==image.width||textureCanvas.height!==image.height){
     textureCanvas.width=image.width;textureCanvas.height=image.height;
   }
   painter.drawImage(image,0,0);
   if(transport)painter.drawImage(images.roads,0,0);
   texture.needsUpdate=true;
   if(material.map!==texture){material.map=texture;material.color.set("#c9c4b9");material.needsUpdate=true}
   lastSkin=stamp;
 }

 const tiles=new Map();
 for(const house of houses){
   if(hasTempleModel(house)||civicFootprints.has(house.osmId))continue;
   const {l,r,t,b}=house.shape, key=houseKey((l+r)/2,(t+b)/2);
   if(!tiles.has(key))tiles.set(key,{box:new T.Box3(),houses:[],mesh:null});
   const tile=tiles.get(key);
   tile.houses.push(house);
   tile.box.expandByPoint(new T.Vector3(localX(l),0,localZ(t)));
   tile.box.expandByPoint(new T.Vector3(localX(r),groundHeight((l+r)/2,(t+b)/2)+house.modelHeight+4,localZ(b)));
 }
 const houseMaterial=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const windowDetail={value:0};
 setWindowMaterial(houseMaterial,windowDetail);
 const builtTiles=new Map(), maxCachedTiles=160, pickMeshes=[];
 const camera=new T.PerspectiveCamera(39,1,1,50000);
 const temples=createTemples(scene);
 const civic=window.createCivicModels(scene);
 const river=createRiverScene(scene,()=>renderer.render(scene,camera));
 const focus=new T.Vector3(), screen=new T.Vector3(), direction=new T.Vector3(), look=new T.Vector3();
 const modelBounds=new Map();
 const clip=new T.Frustum(),matrix=new T.Matrix4(),raycaster=new T.Raycaster(),pixel=new T.Vector2();
 const initialPitch=49, initialYaw=.8;
 let yaw=initialYaw,pitch=initialPitch*Math.PI/180, width=0,height=0,dpr=0, cursor=null,highlight=null;
 let banksView=false, civicView=null;
 const monastery=byId.get("r8379148");
 const bankPoints=[{
   label:"Городской берег",x:monastery.x,y:monastery.y,
 },{label:"Правобережная пойма",x:monastery.x+1000,y:monastery.y}].map(point=>({
   ...point,meters:Math.round(elevationMeters(point.x,point.y)),
 }));
 let left=-Infinity,right=Infinity,top=-Infinity,bottom=Infinity;

 function updateCamera(){
   const w=Math.max(1,state.w),h=Math.max(1,state.h);
   camera.aspect=w/h;
   const distance=h/(2*Math.tan(camera.fov*Math.PI/360)*Math.max(state.s,.01));
   const lift=nearCivic()?civicView.height*.46*clamp((state.s-1)/2,0,1):0;
   const ground=groundHeight(state.x,state.y)+lift;
   focus.set(localX(state.x),ground,localZ(state.y));
   camera.position.set(focus.x+distance*Math.sin(pitch)*Math.sin(yaw),
     focus.y+distance*Math.cos(pitch),focus.z+distance*Math.sin(pitch)*Math.cos(yaw));
   camera.up.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
   camera.lookAt(focus);
   camera.updateProjectionMatrix();camera.updateMatrixWorld();
   look.subVectors(focus,camera.position).normalize();
   clip.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   const lowAngle=clamp((pitch*180/Math.PI-66)/16,0,1);
   scene.fog.near=12500-8700*lowAngle;
   scene.fog.far=28000-19300*lowAngle;
   sunlight.position.set(-5-4*lowAngle,8-3*lowAngle,-3);
 }
 function project(x,y,lift=0){
   screen.set(localX(x),groundHeight(x,y)+lift,localZ(y));
   direction.subVectors(screen,camera.position);
   if(direction.dot(look)<camera.near)return null;
   screen.project(camera);
   return [(screen.x+1)*state.w/2,(1-screen.y)*state.h/2];
 }
 function projectModelBox({min,max}){
   let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
   for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
     screen.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
     screen.z=Math.min(screen.z,-camera.near);
     screen.applyMatrix4(camera.projectionMatrix);
     const px=(screen.x+1)*state.w/2,py=(1-screen.y)*state.h/2;
     l=Math.min(l,px);r=Math.max(r,px);t=Math.min(t,py);b=Math.max(b,py);
   }
   return [l-4,t-4,r+4,b+4];
 }
 function ground(px,py){
   raycaster.setFromCamera(pixel.set(px/state.w*2-1,1-py/state.h*2),camera);
   const {origin,direction}=raycaster.ray;
   const down=direction.y;
   if(down>-.07){
     // Near the horizon keep pan/zoom anchored to the visible centre.
     return [state.x+(px-state.w/2)/state.s,state.y+(py-state.h/2)/state.s];
   }
   let level=focus.y,distance=0;
   for(let i=0;i<4;i++){
     distance=(level-origin.y)/down;
     level=groundHeight(origin.x+distance*direction.x+D.W/2,origin.z+distance*direction.z+D.H/2);
   }
   return [origin.x+distance*direction.x+D.W/2,origin.z+distance*direction.z+D.H/2];
 }
 function isVisible(shape){return shape.r>=left&&shape.l<=right&&shape.b>=top&&shape.t<=bottom}
 function cacheTile(key,tile){
   let mesh=tile.mesh;
   if(!mesh){
     const positions=[],colors=[],facades=[],owners=[];
     for(const house of tile.houses)houseGeometry(house,positions,colors,facades,owners);
     mesh=tile.mesh=coloredMesh({positions,colors,facades},houseMaterial);
     mesh.userData.owners=owners;scene.add(mesh);
   }
   builtTiles.delete(key);builtTiles.set(key,tile);
   mesh.visible=true;pickMeshes.push(mesh);
 }
 function updateBuildings(show,selected){
   for(const mesh of pickMeshes)mesh.visible=false;
   pickMeshes.length=0;
   const visible=show&&state.s>=.16;
   if(visible){
     for(const [key,tile] of tiles){
       if(clip.intersectsBox(tile.box))cacheTile(key,tile);
     }
   }
   for(const [key,tile] of builtTiles){
     if(builtTiles.size<=maxCachedTiles||tile.mesh.visible)break;
     scene.remove(tile.mesh);tile.mesh.geometry.dispose();tile.mesh=null;builtTiles.delete(key);
   }
   if(selected!==cursor){
     if(highlight){
       scene.remove(highlight);highlight.geometry.dispose();
       if(highlight.material!==houseMaterial)highlight.material.dispose();
       highlight=null;
     }
     if(selected){
       if(hasTempleModel(selected)||civicFootprints.has(selected.osmId)){
         const outline=D.features.building[selected.index],points=[];
         for(let i=0;i<outline.length;i+=2){
           const x=outline[i],z=outline[i+1];
           points.push(new T.Vector3(localX(x),groundHeight(x,z)+.35,localZ(z)));
         }
         highlight=new T.LineLoop(new T.BufferGeometry().setFromPoints(points),
           new T.LineBasicMaterial({color:"#f5b64b"}));
       }else{
         const positions=[],colors=[],facades=[];
         houseGeometry(selected,positions,colors,facades,null,true);
         highlight=coloredMesh({positions,colors,facades},houseMaterial);
         highlight.position.y=.08;
       }
       scene.add(highlight);
     }
     cursor=selected;
   }
   modelBounds.clear();
   for(const [id,box] of [...temples.update(visible,clip),...civic.update(clip,show)]){
     modelBounds.set(id,projectModelBox(box));
   }
   if(highlight)highlight.visible=show;
 }
 function pickObject(px,py){
   raycaster.setFromCamera(pixel.set(px/state.w*2-1,1-py/state.h*2),camera);
   return raycaster.intersectObjects([...pickMeshes,...temples.pickable,...civic.pickable,...river.pickable],false)[0];
 }
 function pickHouse(px,py){
   const hit=pickObject(px,py);
   return hit&&(hit.object.userData.house||hit.object.userData.owners?.[hit.faceIndex]);
 }
 function pickPlace(px,py){return pickObject(px,py)?.object.userData.place}
 function pickModel(px,py){
   const data=pickObject(px,py)?.object.userData;
   return data?.house||data?.place?data:null;
 }
 function setTilt(value){pitch=clamp(value,0,Number(el("tilt").max))*Math.PI/180;el("tilt").value=Math.round(pitch*180/Math.PI)}
 function rotate(turn,incline){yaw+=turn;setTilt((pitch+incline)*180/Math.PI)}
 function resetView(){civicView=null;banksView=false;yaw=initialYaw;setTilt(initialPitch)}
 function lookFromRiver(){civicView=null;banksView=false;yaw=1.12;setTilt(65)}
 function lookAtWall(bearing){civicView=null;banksView=false;yaw=bearing;setTilt(77)}
 function lookAcrossRiver(){civicView=null;banksView=true;yaw=state.w<560 ? 1.54 : 1.49;setTilt(81)}
 function lookAtCivic(site){civicView=site;banksView=false;yaw=site.yaw+(site.viewYaw??.27);setTilt(site.viewPitch??(site.kind==="station"?58:74))}
 function nearCivic(){return civicView&&Math.hypot(state.x-civicView.x,state.y-civicView.z)<civicView.span}
 function civicDetail(){return Boolean(nearCivic()&&state.s>2.8)}
 function zoomLimit(){return nearCivic()?Math.max(4.8,(Math.min(state.w,state.h)/civicView.span)*2):4.8}
 function bankSection(){
   return banksView&&Math.abs(state.x-monastery.x-400)<650&&Math.abs(state.y-monastery.y)<650?bankPoints:null;
 }
 function draw(selected,nature,transport,town){
   if(width!==state.w||height!==state.h||dpr!==state.dpr){
     width=state.w;height=state.h;dpr=state.dpr;
     renderer.setPixelRatio(Math.min(dpr,1.65));renderer.setSize(width,height,false);
   }
   updateCamera();
   const bounds=[[0,0],[width,0],[0,height],[width,height],[width/2,0]].map(p=>ground(...p));
   const xs=bounds.map(p=>p[0]),ys=bounds.map(p=>p[1]),margin=300;
   left=Math.min(...xs)-margin;right=Math.max(...xs)+margin;top=Math.min(...ys)-margin;bottom=Math.max(...ys)+margin;
   updateSkin(nature,transport);bridges.visible=transport;
   entryRoad.visible=transport&&state.s>.35;
   entryBelt.visible=nature&&state.s>.35;
   windowDetail.value=clamp((state.s-.42)/.42,0,1);
   updateBuildings(town,selected);
   const dock=river.update(transport,clip);
   if(dock)modelBounds.set(dock[0],projectModelBox(dock[1]));
   renderer.render(scene,camera);
 }
 surface.addEventListener("webglcontextlost",event=>{
   event.preventDefault();setMapMode(false);atlas3d=null;
   showViewNotice("Подключение к 3D прервано. Карта открыта в 2D.");
 });
 return {draw,project,ground,pickHouse,pickPlace,pickModel,modelBounds,updateCamera,isVisible,rotate,setTilt,resetView,lookFromRiver,lookAtWall,lookAcrossRiver,lookAtCivic,civicDetail,zoomLimit,bankSection};
};

})(MuromThree);
