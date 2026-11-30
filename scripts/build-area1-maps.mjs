import fs from 'node:fs';
const dir='src/assets/stage/area1';
const base=JSON.parse(fs.readFileSync('src/assets/stage/Cainos/cainos_stage.tmj','utf8'));
// [last column exclusive, surface row]. Every ascent is at most two 32px tiles.
const routes=[
 [[10,15],[18,14],[26,12],[34,14],[42,16],[49,15],[56,13],[64,14]],
 [[12,14],[19,16],[29,19],[34,17],[40,15],[47,13],[54,15],[64,16]],
 [[14,15],[18,17],[22,19],[38,20],[43,18],[48,16],[54,14],[64,15]],
 [[10,16],[17,14],[24,12],[31,14],[42,16],[48,14],[55,12],[64,13]],
 [[10,17],[16,15],[23,13],[31,15],[39,18],[45,16],[51,14],[57,12],[64,10]],
];
const gimmicks=[
 [],
 [{kind:'lift',x:768,y:584,width:112,travel:160,period:6400}],
 [15.5,18.5,21.5,24.5,27.5,30.5,33.5,36.5,39.5,42.5,45.5].map(x=>({kind:'crumble',x:x*32,y:480,width:96})),
 [{kind:'gate',x:1280,y:512,width:32,height:160,switchX:1152}],
 [{kind:'lift',x:1120,y:552,width:112,travel:144,period:6200},{kind:'crumble',x:800,y:368,width:96},{kind:'crumble',x:896,y:368,width:96}],
];
const enemyXs=[[432,1168,1744],[240,1376,1904],[272,1008,1872],[320,1104,1840],[240,1328,1936]];
for(let i=0;i<5;i++){
 const m=structuredClone(base),layer=m.layers.find(l=>l.name==='地形');layer.data.fill(0);
 const floors=Array.from({length:64},(_,x)=>routes[i].find(([end])=>x<end)[1]);
 for(let x=0;x<64;x++)for(let y=floors[x];y<23;y++){
  const edge=x===0||floors[x-1]>y?0:x===63||floors[x+1]>y?2:1;
  layer.data[y*64+x]=(y===floors[x]?1:y===22?33:17)+edge;
 }
 const spawn=m.layers.find(l=>l.name==='Objects').objects[0];spawn.y=floors[5]*32-32;
 const dec=m.layers.find(l=>l.name==='装飾');dec.objects=dec.objects.filter((_,n)=>i===1||n%2===i%2);
 dec.objects.forEach((o,n)=>{o.x=260+n*(i===1?280:460);o.y=floors[Math.floor((o.x+o.width/2)/32)]*32;if(i>=3){o.gid=261;o.width=136;o.height=43;o.properties=[{name:'frame',type:'string',value:'brick-wall'}];}});
 m.layers.push({id:4,name:'Gimmicks',type:'objectgroup',visible:true,opacity:1,x:0,y:0,objects:gimmicks[i].map((g,n)=>({id:100+n,name:g.kind,type:g.kind,x:g.x,y:g.y,width:g.width,height:g.height??16,properties:Object.entries(g).filter(([key])=>!['kind','x','y','width','height'].includes(key)).map(([name,value])=>({name,type:'float',value}))}))});
 fs.writeFileSync(`${dir}/stage-1-${i+1}.tmj`,JSON.stringify(m));
 const file=`php/stage/stage${(i+1)*2}.json`,stage=JSON.parse(fs.readFileSync(file,'utf8'));
 stage.enemies.forEach((e,n)=>{e.x=enemyXs[i][n];e.y=floors[Math.floor(e.x/32)]*32;});fs.writeFileSync(file,JSON.stringify(stage,null,2)+'\n');
}
console.log('Built 5 terrain profiles and updated enemy spawns.');
