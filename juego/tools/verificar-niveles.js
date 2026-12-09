// Verifica que cada nivel se pueda completar con la física del juego (ignora enemigos).
// Uso: node tools/verificar-niveles.js
global.window = {}; require(require('path').join(__dirname, '../www/levels.js')); const LEVELS = window.LEVELS;
const T=16, ROWS=14, STEP=1/120, GRAVITY=1500, MAX_FALL=520, RUN=135, ACCEL_GROUND=1300, ACCEL_AIR=900, FRICTION=1600, JUMP_V=440, SPRING_V=680, COYOTE=0.09, JUMP_BUFFER=0.12;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
function solve(def){
  const W=Math.max(...def.map.map(r=>r.length)); const grid=def.map.map(r=>[...r.padEnd(W,' ')]);
  let start,goal; const springs=[];
  grid.forEach((r,y)=>r.forEach((c,x)=>{const px=x*T,py=y*T;
    if(c==='P')start={x:px+2,y:py+2}; else if(c==='F')goal={x:px+4,y:py-16,w:8,h:32}; else if(c==='B')springs.push({x:px+2,y:py+8,w:12,h:8});
    if('PoEBCF'.includes(c)) grid[y][x]=' ';}));
  const tileAt=(tx,ty)=>(ty<0||ty>=ROWS||tx<0||tx>=W?' ':grid[ty][tx]);
  const isSolid=(tx,ty)=>tx<0||tx>=W||tileAt(tx,ty)==='#'||tileAt(tx,ty)==='=';
  const isOneWay=(tx,ty)=>tileAt(tx,ty)==='-';
  function moveBody(b,dt){b.x+=b.vx*dt;const top=Math.floor(b.y/T),bottom=Math.floor((b.y+b.h-0.001)/T);
    if(b.vx>0){const tx=Math.floor((b.x+b.w-0.001)/T);for(let ty=top;ty<=bottom;ty++)if(isSolid(tx,ty)){b.x=tx*T-b.w;b.vx=0;break;}}
    else if(b.vx<0){const tx=Math.floor(b.x/T);for(let ty=top;ty<=bottom;ty++)if(isSolid(tx,ty)){b.x=(tx+1)*T;b.vx=0;break;}}
    const prevBottom=b.y+b.h;b.y+=b.vy*dt;b.onGround=false;b.bumped=false;const left=Math.floor(b.x/T),right=Math.floor((b.x+b.w-0.001)/T);
    if(b.vy>0){const ty=Math.floor((b.y+b.h-0.001)/T);for(let tx=left;tx<=right;tx++)if(isSolid(tx,ty)||(isOneWay(tx,ty)&&prevBottom<=ty*T+0.5)){b.y=ty*T-b.h;b.vy=0;b.onGround=true;break;}}
    else if(b.vy<0){const ty=Math.floor(b.y/T);for(let tx=left;tx<=right;tx++)if(isSolid(tx,ty)){b.y=(ty+1)*T;b.vy=0;b.bumped=true;break;}}}
  function spikes(b){const x0=Math.floor(b.x/T),x1=Math.floor((b.x+b.w)/T),y0=Math.floor(b.y/T),y1=Math.floor((b.y+b.h)/T);
    for(let ty=y0;ty<=y1;ty++)for(let tx=x0;tx<=x1;tx++)if(tileAt(tx,ty)==='^'&&overlap(b,{x:tx*T+3,y:ty*T+8,w:10,h:8}))return true;return false;}
  function stepP(p,inp,dt){const dir=(inp.right?1:0)-(inp.left?1:0);
    if(dir){const accel=p.onGround?ACCEL_GROUND:ACCEL_AIR;const turning=Math.sign(p.vx)===-dir?2:1;p.vx=clamp(p.vx+dir*accel*turning*dt,-RUN,RUN);}
    else if(p.onGround){const f=FRICTION*dt;p.vx=Math.abs(p.vx)<=f?0:p.vx-Math.sign(p.vx)*f;} else p.vx*=1-1.5*dt;
    p.coyote=p.onGround?COYOTE:p.coyote-dt;p.buffer=inp.jumpPressed?JUMP_BUFFER:p.buffer-dt;
    if(p.buffer>0&&p.coyote>0){p.vy=-JUMP_V;p.buffer=0;p.coyote=0;p.jumping=true;}
    if(p.jumping&&(p.vy>=0||!inp.jump)){if(p.vy<0)p.vy*=0.45;p.jumping=false;}
    p.vy=Math.min(p.vy+GRAVITY*dt,MAX_FALL);moveBody(p,dt);if(p.bumped)p.jumping=false;
    if(p.y>ROWS*T+24||spikes(p))return 'dead';
    for(const s of springs)if(p.vy>=0&&overlap(p,s)&&p.y+p.h<=s.y+8){p.vy=-SPRING_V;p.jumping=false;p.y=s.y-p.h;}
    if(overlap(p,goal))return 'win';return 'ok';}
  const actions=[];for(const d of[-1,0,1])for(const j of[0,1])actions.push([d,j]);
  const init={x:start.x,y:start.y,w:12,h:14,vx:0,vy:0,onGround:false,coyote:0,buffer:0,jumping:false,pj:0,path:[]};
  const key=p=>[Math.round(p.x/3),Math.round(p.y/3),Math.round(p.vx/25),Math.round(p.vy/50),p.onGround?1:0,p.pj,p.jumping?1:0].join();
  const seen=new Set([key(init)]);let frontier=[init];let nodes=0;
  while(frontier.length&&nodes<6e6){
    frontier.sort((a,b)=>b.x-a.x); const cur=frontier.length>600?frontier.slice(0,600):frontier; frontier=[];
    for(const s of cur){for(const[d,j]of actions){const p={...s};let r='ok';
      for(let k=0;k<8&&r==='ok';k++){r=stepP(p,{left:d<0,right:d>0,jump:!!j,jumpPressed:k===0&&j&&!s.pj},STEP);}
      nodes++; if(r==='dead')continue; p.pj=j; p.path=s.path.concat([[d,j]]);
      if(r==='win')return {ok:true,steps:p.path.length,nodes};
      const kk=key(p);if(seen.has(kk))continue;seen.add(kk);frontier.push(p);}}
  }
  return {ok:false,nodes,maxx:[...seen].reduce((m,k)=>Math.max(m,+k.split(",")[0]*3),0)};
}
for(const lv of LEVELS){const t=Date.now();const r=solve(lv);console.log(lv.name.padEnd(18),r.ok?`OK en ${(r.steps*8/120).toFixed(1)}s de juego`:`SIN SOLUCIÓN maxx=${r.maxx} tile=${Math.floor(r.maxx/16)}`,`(${r.nodes} nodos, ${Date.now()-t}ms)`);}
