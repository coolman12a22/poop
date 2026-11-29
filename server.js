// Archon: Island Conquest. Authoritative multiplayer server (Node 18+, ws). Deploy on Render.
const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const W=44,H=30,N=W*H,WIN=.5,R=Math.random,J=JSON.stringify;
const BASE=[0,.5,.4,.6,.2],DEF=[0,1,1.4,1.8,1],CLAIM=[0,1,1,2,1],COST={1:60,2:90,3:120};
const slots=[0,1,2,3].map(id=>({id,name:'Bot '+(id+1),ws:null,gold:0,inc:0,tiles:1,units:0,dead:false}));
let G;
const nb=i=>{const x=i%W,r=[];if(x>0)r.push(i-1);if(x<W-1)r.push(i+1);if(i>=W)r.push(i-W);if(i<N-W)r.push(i+W);return r};
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function noise(r,sc){const gw=Math.ceil(W/sc)+2,gh=Math.ceil(H/sc)+2,g=Array.from({length:gw*gh},()=>r()),s=t=>t*t*(3-2*t);
  return(x,y)=>{const a=x/sc,b=y/sc,i=a|0,j=b|0,u=s(a-i),v=s(b-j),q=(p,k)=>g[k*gw+p],
    t=q(i,j)+(q(i+1,j)-q(i,j))*u,m=q(i,j+1)+(q(i+1,j+1)-q(i,j+1))*u;return t+(m-t)*v}}
// 0 water, 1 grass, 2 forest, 3 mountain, 4 desert. A new island every match.
function genMap(seed){const r=rng(seed),a=noise(r,8),b=noise(r,4),m=noise(r,6),k=noise(r,5),map=new Array(N);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const d=Math.hypot((x-W/2)/(W/2),(y-H/2)/(H/2)),e=.6*a(x,y)+.4*b(x,y)+.3-d*.62;
    map[y*W+x]=e<.3?0:(k(x,y)>.66&&e>.4)?3:m(x,y)<.3?4:m(x,y)>.6?2:1}
  return map}
function spawn(map,id){const an=Math.PI/4+id*Math.PI/2,cx=W/2+Math.cos(an)*W*.27,cy=H/2+Math.sin(an)*H*.27;let best=0,bd=1e9;
  for(let i=0;i<N;i++){if(!map[i]||map[i]===3)continue;const d=(i%W-cx)**2+((i/W|0)-cy)**2;if(d<bd){bd=d;best=i}}
  return best}
const init=p=>({t:'init',me:p.id,w:W,h:H,map:G.map});
function reset(){const map=genMap(R()*1e9|0);
  G={t:0,over:0,win:'',map,own:new Array(N).fill(-1),gar:new Array(N).fill(0),b:new Array(N).fill(0),land:map.filter(v=>v).length};
  for(const p of slots){p.gold=100;p.inc=0;p.tiles=1;p.dead=false;const i=spawn(map,p.id);G.own[i]=p.id;G.gar[i]=4;G.b[i]=2;if(p.ws)p.ws.send(J(init(p)))}}
// m.t: build{i,b} | recruit{i} | go{i,j} = claim neutral / attack enemy / reinforce own
function act(p,m){if(G.over||p.dead)return;const i=m.i|0,j=m.j|0,{own,gar,b,map}=G;if(i<0||i>=N||own[i]!==p.id)return;
  if(m.t==='build'){const c=COST[m.b];if(c&&!b[i]&&p.gold>=c){p.gold-=c;b[i]=m.b}}
  else if(m.t==='recruit'){if(b[i]===2&&p.gold>=20&&gar[i]<99){p.gold-=20;gar[i]++}}
  else if(m.t==='go'&&j>=0&&j<N&&nb(i).includes(j)&&map[j]&&gar[i]>1){
    if(own[j]===p.id){gar[j]+=gar[i]-1;gar[i]=1}
    else if(own[j]<0){const c=CLAIM[map[j]];if(gar[i]>c){gar[i]-=c;own[j]=p.id;gar[j]=c}}
    else{const n=gar[i]-1,a=n*(.9+R()*.2),d=(gar[j]+.5)*DEF[map[j]]*(b[j]===3?1.6:1);gar[i]=1;
      if(a>d){own[j]=p.id;gar[j]=Math.max(1,Math.round(n*(1-d/a)))}else gar[j]=Math.max(0,Math.round(gar[j]*(1-a/d)))}}}
function bot(p){const mine=[];for(let i=0;i<N;i++)if(G.own[i]===p.id)mine.push(i);const pick=()=>mine[R()*mine.length|0];
  if(p.gold>=60&&R()<.3)act(p,{t:'build',i:pick(),b:p.gold>=90&&R()<.6?2:1});
  for(const i of mine)if(G.b[i]===2&&p.gold>=40&&G.gar[i]<8)act(p,{t:'recruit',i});
  for(let k=0;k<4;k++){const i=pick();if(G.gar[i]<2)continue;
    const o=nb(i).filter(j=>G.map[j]&&G.own[j]!==p.id&&(G.own[j]<0||G.gar[j]*2<G.gar[i]));if(o.length)act(p,{t:'go',i,j:o[R()*o.length|0]})}}
function tick(){if(G.over){if(--G.over<1)reset();return}G.t++;
  const inc=[0,0,0,0],un=[0,0,0,0],cnt=[0,0,0,0];
  for(let i=0;i<N;i++){const o=G.own[i];if(o<0)continue;cnt[o]++;un[o]+=G.gar[i];inc[o]+=BASE[G.map[i]]+(G.b[i]===1?3:0)}
  for(const p of slots){p.tiles=cnt[p.id];p.units=un[p.id];p.inc=inc[p.id]-un[p.id]*.25;p.dead=!cnt[p.id];
    if(p.dead)continue;p.gold=Math.max(0,p.gold+p.inc);if(!p.ws&&G.t%2===0)bot(p)}
  const alive=slots.filter(p=>!p.dead),w=slots.find(p=>p.tiles>=G.land*WIN)||(alive.length===1&&alive[0]);
  if(w){G.win=w.name;G.over=15}}
function view(p){const vis=new Array(N).fill(0);
  for(let i=0;i<N;i++)if(G.own[i]===p.id)for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){const X=i%W+x,Y=(i/W|0)+y;
    if(X>=0&&X<W&&Y>=0&&Y<H&&Math.abs(x)+Math.abs(y)<=2)vis[Y*W+X]=1}
  const f=(a,d)=>a.map((v,i)=>vis[i]?v:d);
  return J({t:'s',tk:G.t,win:G.win,over:G.over,o:f(G.own,-2),g:f(G.gar,-1),b:f(G.b,-1),gold:p.gold|0,inc:+(p.inc||0).toFixed(1),units:p.units,
    ps:slots.map(s=>({n:s.name,c:s.tiles,d:s.dead,h:!!s.ws}))})}
const push=p=>{if(p.ws&&p.ws.readyState===1)p.ws.send(view(p))};
const srv=http.createServer((q,r)=>{if(q.url==='/healthz'){r.end('ok');return}
  fs.readFile(path.join(__dirname,'index.html'),(e,d)=>{r.writeHead(e?500:200,{'content-type':'text/html; charset=utf-8'});r.end(d)})});
const wss=new WebSocketServer({server:srv});
wss.on('connection',ws=>{const p=slots.find(s=>!s.ws);if(!p){ws.send(J({t:'full'}));return ws.close()}
  p.ws=ws;ws.send(J(init(p)));
  ws.on('message',d=>{try{const m=JSON.parse(d);if(m.t==='name')p.name=String(m.n).slice(0,12)||p.name;else act(p,m);push(p)}catch(e){}});
  ws.on('close',()=>{if(p.ws===ws){p.ws=null;p.name='Bot '+(p.id+1)}})});
reset();setInterval(()=>{tick();slots.forEach(push)},1000);
srv.listen(process.env.PORT||3000,()=>console.log('Archon up'));
