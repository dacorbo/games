import * as T from '/three/three.module.js'; export {T};
export function rng(s){return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
export const V=(x,y,z)=>new T.Vector3(x,y,z);
export const mat=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:.85,flatShading:true,...o});
export function mk(p,g,c,x=0,y=0,z=0,o){const m=new T.Mesh(g,c.isMaterial?c:mat(c,o));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;p.add(m);return m}
export const box=(p,w,h,d,c,x,y,z,o)=>mk(p,new T.BoxGeometry(w,h,d),c,x,y,z,o);
export const cyl=(p,a,b,h,c,x,y,z,n=16,o)=>mk(p,new T.CylinderGeometry(a,b,h,n),c,x,y,z,o);
export const ball=(p,r,c,x,y,z,o)=>mk(p,new T.IcosahedronGeometry(r,3),c,x,y,z,{flatShading:false,...o});
export const grp=(p,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{const g=new T.Group();g.position.set(x,y,z);g.rotation.set(rx,ry,rz);p.add(g);return g};
export const shape=(p,pts,c,o)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));g.computeVertexNormals();return mk(p,g,mat(c,{side:T.DoubleSide,...o}))};
export const tube=(p,pts,r,c,o)=>mk(p,new T.TubeGeometry(new T.CatmullRomCurve3(pts),80,r,6),c,0,0,0,o);
export function setup({top,bot,fog,near=30,far=180,sun='#fff',si=3,amb=1.6,ground='#887766',sp=[-25,45,25],cam,look,fov=58,roll=0}){
 const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(1600,900);r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.toneMapping=T.ACESFilmicToneMapping;document.body.prepend(r.domElement);
 const s=new T.Scene();const c=document.createElement('canvas');c.width=4;c.height=512;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,512);g.addColorStop(0,top);g.addColorStop(.75,bot);g.addColorStop(1,bot);x.fillStyle=g;x.fillRect(0,0,4,512);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;s.background=t;s.fog=new T.Fog(fog||bot,near,far);
 s.add(new T.HemisphereLight(bot,ground,amb));const l=new T.DirectionalLight(sun,si);l.position.set(...sp);l.castShadow=true;l.shadow.mapSize.set(4096,4096);Object.assign(l.shadow.camera,{left:-70,right:70,top:70,bottom:-70,far:220});l.shadow.bias=-.0006;l.shadow.normalBias=.06;s.add(l);
 const k=new T.PerspectiveCamera(fov,16/9,.1,600);k.position.set(...cam);k.lookAt(...look);k.rotateZ(roll);
 const shot=()=>{r.render(s,k);k.updateMatrixWorld();document.querySelectorAll('[data-at]').forEach(e=>{const v=V(...e.dataset.at.split(',').map(Number)).project(k);e.style.left=(v.x+1)*800+'px';e.style.top=(1-v.y)*450+'px'});window.done=1};
 return{s,k,r,shot}}
export const hud=h=>document.body.insertAdjacentHTML('beforeend',h);
export function plane(p,c,c2,x,y,z,rx,ry,rz){const g=grp(p,x,y,z,rx,ry,rz);
 const f=cyl(g,.55,.22,3,c,0,0,.2);f.rotation.x=-Math.PI/2;box(g,5.4,.13,1.1,c2,0,.65,-.3);box(g,4.8,.13,1,c2,0,-.35,-.3);
 for(const s of[-1,1]){cyl(g,.05,.05,1,'#50382c',s*1.7,.15,-.3);box(g,.7,.15,1.14,c,s*2.3,.66,-.3)}
 box(g,2,.1,.7,c2,0,.1,1.6);box(g,.1,.9,.7,c,0,.5,1.65);const n=ball(g,.28,'#f4d35e',0,0,-1.5);const pr=cyl(g,1,1,.02,mat('#fff',{transparent:true,opacity:.25}),0,0,-1.55,32);pr.rotation.x=Math.PI/2;pr.castShadow=false;
 ball(g,.33,'#7a4a2c',0,.75,.45);cyl(g,.1,.1,.5,'#333',-.3,-.75,-.7).rotation.x=0;return g}
