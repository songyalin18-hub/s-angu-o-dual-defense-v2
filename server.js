'use strict';
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.static(__dirname + '/public'));
app.get('/health', (_req, res) => res.json({ ok: true, game: '赵云与阿斗·双人共守', version: '2.1.1-hero-expansion' }));

const COLS = 12, ROWS = 9, MAX_LEVEL = 6;
// 中央公共道路：浅 S 形路线，左右行进；双方在道路两侧拥有镜像建造区。
const PATH = [[0,4],[1,4],[2,3],[3,3],[4,3],[5,4],[6,4],[7,5],[8,5],[9,5],[10,4],[11,4]].map(([x,y])=>({x,y}));
const PATH_SET = new Set(PATH.map(p => `${p.x},${p.y}`));
// 对角转弯处增加路肩格，视觉上道路连续，且这些格同样不可建造。
for(let i=1;i<PATH.length;i++){const a=PATH[i-1],b=PATH[i];if(a.y!==b.y)PATH_SET.add(`${b.x},${a.y}`);}
function ownerFor(x,y){
  if(PATH_SET.has(`${x},${y}`))return -1;
  let best=Infinity,side=0;
  for(let i=1;i<PATH.length;i++){
    const a=PATH[i-1],b=PATH[i],dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/len2));
    const qx=a.x+t*dx,qy=a.y+t*dy,d2=(x-qx)**2+(y-qy)**2;
    if(d2<best){best=d2;side=dx*(y-qy)-dy*(x-qx);}
  }
  return side<0?0:1;
}
// 两位玩家各6格，紧邻怪物出生段，并关于公共道路镜像对称。
const INITIAL_OPEN = new Set([
  '0,2','1,2','2,2','0,3','1,3','0,1',
  '0,6','1,6','2,6','0,5','1,5','0,7'
]);

const HEROES = [
  ['赵云','突进七探','快速连续攻击同一目标，最后一击造成额外伤害','multi',2.2,1.7,1.05],
  ['关羽','青龙偃月','重斩当前目标，并对附近敌人造成溅射','cleave',2.0,2.0,1.35],
  ['张飞','雷霆怒吼','震慑附近敌人，使其短暂停滞','stun',1.7,1.8,1.25],
  ['诸葛亮','八阵图','对范围内多个敌人造成法术伤害','aoe',4.0,1.45,1.65],
  ['刘备','仁德号令','提升附近友军攻击速度','aura',2.0,1.2,1.0],
  ['马超','西凉疾袭','高速攻击并优先追击前方敌人','rapid',2.0,1.55,0.78],
  ['黄忠','百步穿杨','远距离精准射击，造成高额单体伤害','snipe',5.0,1.55,1.9],
  ['魏延','奇兵绕后','攻击最接近终点的敌人并造成破甲','pierce',2.5,1.5,1.35],
  ['曹操','奸雄号令','短时间强化附近友军伤害','command',2.0,1.25,1.0],
  ['司马懿','鬼才星落','周期性对最密集敌群降下星落','meteor',4.0,2.5,2.1],
  ['张辽','逍遥突袭','对前方敌人连续突刺','flurry',2.5,1.7,1.1],
  ['夏侯惇','拔矢啖睛','生命值概念不适用，受到攻击以外仍能蓄力反击','counter',1.5,1.55,1.55],
  ['夏侯渊','神速奔袭','快速攻击并短暂减速目标','slow',3.5,1.5,1.2],
  ['许褚','虎痴重锤','对单个目标造成强力重击','smash',1.5,2.0,2.2],
  ['典韦','古之恶来','近距离连续旋斩周围敌人','spin',1.5,1.75,1.4],
  ['荀彧','王佐之才','提升范围内友军经验获取效率','wisdom',3.0,1.5,0.9],
  ['郭嘉','遗计定策','周期性削弱一批敌人的移动速度','weaken',4.0,1.7,1.15],
  ['周瑜','赤壁业火','在敌群中制造持续燃烧区域','burn',4.0,2.0,1.7],
  ['孙权','江东统御','提升附近友军攻击范围','rangeAura',2.5,1.4,0.95],
  ['孙策','霸王冲阵','向敌人发动冲击并造成范围伤害','charge',2.0,1.9,1.6],
  ['甘宁','锦帆夜袭','暴击生命值较高的敌人','execute',2.5,1.6,1.65],
  ['陆逊','火烧连营','火焰在多个敌人之间扩散','spread',4.0,1.8,1.45],
  ['太史慈','神射双戟','同时攻击两个不同目标','double',4.0,1.55,1.15],
  ['大乔','国色清音','周期性鼓舞周围友军','inspire',3.0,1.7,0.9],
  ['吕布','天下无双','对范围内敌人造成极高伤害','ultimate',3.0,2.6,2.6],
  ['貂蝉','闭月迷舞','使一组敌人陷入混乱，暂时减速','charm',3.5,1.75,1.25],
  ['庞统','凤雏连环','连接多个敌人并传递部分伤害','chain',3.5,1.8,1.35],
  ['法正','奇谋妙算','周期性标记高进度敌人使其易伤','mark',3.0,1.55,1.45],
  ['徐庶','剑影破阵','对直线方向敌人造成穿透伤害','line',3.5,1.55,1.3],
  ['鲁肃','榻上筹策','提升友军对Boss造成的伤害','bossAura',3.0,1.8,1.0],
  ['姜维','麒麟九伐','连续突击前方敌人，第二段攻击造成额外伤害','flurry',2.8,1.65,1.18],
  ['黄月英','机巧连弩','自动鼓舞附近己方单位，提高攻击速度与攻击力','aura',3.2,1.8,0.95],
  ['关平','青龙继志','挥刀重击目标，并波及邻近敌人','cleave',2.0,1.9,1.38],
  ['廖化','老将先登','对单体敌人发动蓄力反击','counter',1.8,1.7,1.5],
  ['张郃','巧变破阵','快速攻击两个不同目标','double',3.2,1.6,1.12],
  ['徐晃','长驱直入','蓄力重斧造成高额单体伤害','smash',2.0,2.0,1.85],
  ['于禁','军令如山','周期性提升附近己方单位的攻击力与攻速','command',3.0,1.8,0.9],
  ['乐进','先登夺旗','连续快速打击同一目标','rapid',2.0,1.45,0.82],
  ['曹仁','坚壁据守','周期性为附近己方单位提供战斗增益','aura',2.8,1.9,0.92],
  ['曹丕','典论威压','削弱目标移动速度，使其更容易被集火','weaken',3.5,1.75,1.15],
  ['甄姬','洛水惊鸿','使目标短暂迟滞，并对其造成法术伤害','charm',3.8,1.8,1.22],
  ['孙尚香','枭姬连射','远距离精准射击，技能造成高额单体伤害','snipe',5.0,1.6,1.82],
  ['黄盖','苦肉烈焰','点燃目标，使其持续受到灼烧伤害','burn',3.0,1.9,1.42],
  ['吕蒙','白衣渡江','破除目标防护并施加易伤标记','mark',3.5,1.7,1.35],
  ['袁绍','河北号令','提升附近己方单位的攻击力与攻击速度','command',3.2,1.9,1.0],
  ['公孙瓒','白马突骑','发动冲锋，对目标及周围敌人造成伤害','charge',3.0,1.8,1.48],
  ['华雄','汜水斩将','对单个目标发动强力处决攻击','execute',2.2,1.85,1.72],
  ['张角','太平天雷','召唤天雷打击目标周围的敌群','meteor',4.2,2.35,1.9],
  ['颜良','河北猛斩','重击目标并破除其防护','pierce',2.4,1.85,1.55],
  ['文丑','冲阵裂军','连续突击并对目标造成额外伤害','flurry',2.4,1.75,1.3]
].map(([name,skill,desc,effect,range,interval,mult], i) => ({ id:'hero'+i, name, skill, desc, effect, range, interval, mult }));

const BOSS_POOLS = {
  5: [
    {name:'张梁',skill:'人公冲阵',desc:'短时间大幅提高移动速度',effect:'haste',cooldown:15000},
    {name:'管亥',skill:'破阵狂斧',desc:'进入狂暴，攻击与移动加快',effect:'rage',cooldown:16000},
    {name:'华雄',skill:'汜水关威势',desc:'短时间获得伤害减免',effect:'armor',cooldown:16000},
    {name:'徐荣',skill:'伏兵突现',desc:'召来3只当前波次普通怪',effect:'summon3',cooldown:14000},
    {name:'邓茂',skill:'黄巾急行',desc:'突进并带领援军快速前进',effect:'dashAdds',cooldown:16000}
  ],
  10: [
    {name:'张宝',skill:'地公符阵',desc:'为附近敌人施加护盾',effect:'shield',cooldown:16000},
    {name:'李傕',skill:'凉州骑袭',desc:'召唤3只高速骑兵',effect:'cavalry',cooldown:15000},
    {name:'郭汜',skill:'乱军分身',desc:'生命低于一半时制造两个分身',effect:'clone',cooldown:18000},
    {name:'颜良',skill:'斩将夺旗',desc:'压制我方火力一段时间',effect:'suppress',cooldown:17000},
    {name:'十常侍',skill:'矫诏乱政',desc:'降低全场友军攻击速度',effect:'debuff',cooldown:18000},
    {name:'文丑',skill:'河北猛冲',desc:'短时间高速冲向城门',effect:'unstoppable',cooldown:16000},
    {name:'淳于琼',skill:'乌巢粮援',desc:'为场上敌军持续恢复生命',effect:'healingAura',cooldown:18000},
    {name:'公孙瓒',skill:'白马义从',desc:'所有骑兵获得移动速度加成',effect:'whiteHorse',cooldown:17000},
    {name:'张绣',skill:'宛城夜袭',desc:'短暂隐匿身形并快速突进',effect:'nightRaid',cooldown:17000}
  ],
  15: [
    {name:'张角',skill:'黄天召兵',desc:'召唤5只黄巾军，持续补充战场',effect:'yellowArmy',cooldown:14000},
    {name:'董卓',skill:'暴虐饮宴',desc:'周围敌人被击杀时恢复自身生命',effect:'feast',cooldown:18000},
    {name:'袁绍',skill:'四世三公',desc:'布下军阵，获得护盾并提升随从推进速度',effect:'warFormation',cooldown:16000},
    {name:'孟获',skill:'七擒不屈',desc:'首次被击败后复活一次',effect:'revive',cooldown:20000},
    {name:'贾诩',skill:'连环毒计',desc:'降低防守单位攻击速度并使敌军加速',effect:'poisonChain',cooldown:16000},
    {name:'李儒',skill:'鸩酒毒雾',desc:'毒雾压制防守火力并侵蚀敌军沿线',effect:'poisonMist',cooldown:18000},
    {name:'袁术',skill:'僭号称帝',desc:'召集禁军并为自身披上护盾',effect:'falseEmperor',cooldown:17000}
  ],
  20: [
    {name:'兀突骨',skill:'藤甲铁军',desc:'进入藤甲状态，大幅抵抗远程攻击',effect:'vine',cooldown:15000},
    {name:'木鹿大王',skill:'驱兽术',desc:'召唤不受数量上限限制的猛兽',effect:'beasts',cooldown:16000},
    {name:'祝融夫人',skill:'飞刃燎原',desc:'发动火刃风暴，持续压制友军火力',effect:'firestorm',cooldown:14000},
    {name:'十常侍',skill:'乱政倾朝',desc:'连续发动两轮全场干扰',effect:'finalDebuff',cooldown:17000},
    {name:'韩遂',skill:'西凉合围',desc:'召唤精锐骑兵从道路两侧夹击',effect:'alliance',cooldown:15000},
    {name:'蹋顿',skill:'乌桓铁骑',desc:'召唤高速乌桓骑兵并提升其冲锋能力',effect:'steppeRide',cooldown:15000},
    {name:'彻里吉',skill:'羌王铁阵',desc:'建立重骑铁阵并获得强力护盾',effect:'ironCavalry',cooldown:16000},
  ],
  25: [
    {name:'董卓',skill:'暴虐乱世',desc:'恢复自身生命并召唤精锐援军',effect:'feast',cooldown:18000},
    {name:'吕布',skill:'天下无双',desc:'进入最终狂暴阶段并召唤精锐援军',effect:'finalRage',cooldown:17000},
    {name:'张角',skill:'黄天终局',desc:'召唤黄巾军并压制我方火力',effect:'yellowArmy',cooldown:15000},
    {name:'袁绍',skill:'河北总动员',desc:'布下军阵并强化随从',effect:'warFormation',cooldown:16000},
    {name:'孟获',skill:'七擒不屈',desc:'首次被击败后复活一次',effect:'revive',cooldown:20000}
  ]
};
const BASE = {
  '刀': {damage:28,range:1,interval:1000,style:'slash'},
  '枪': {damage:35,range:2,interval:1200,style:'thrust'},
  '弓': {damage:32,range:4,interval:1500,style:'arrow'},
  '骑': {damage:45,range:2,interval:1400,style:'cavalry'}
};
const UNIT_GROWTH=[1,1.45,2,2.7,3.5];
const HERO_GROWTH=[1,1.45,2.05,2.75,3.6,4.6]; // 提高全体英雄Lv2-Lv6成长倍率
// 敌方数值重平衡：保留基础兵/英雄已确认的攻击数值，先降低单怪硬度，再让敌种随波次逐步解锁。
// 数组依次为 [基础生命, 基础防御, 基础移动速度]。
const ENEMY_BASE={
  轻步兵:[240,3,.65], 盾兵:[420,9,.45], 骑兵:[280,6,.90],
  精锐步兵:[700,14,.60], 精锐骑兵:[680,11,1.0], 重装盾兵:[1100,18,.4],
  精锐怪:[620,12,.6], '黄巾军':[260,4,.65], '猛兽':[760,13,.7], '分身':[900,16,.6]
};
const ENEMY_HP_SCALE=[1,1.12,1.28,1.48,1.72];
const ENEMY_DEF_ADD=[0,1,2,3,4];
const ENEMY_SPEED_SCALE=[1,1.02,1.04,1.06,1.08];
const WAVE_COUNTS = Array.from({length:25},(_,i)=>Math.min(10+i*5,100));
// 前期先让玩家熟悉轻步兵，再逐步加入盾兵、骑兵和精锐/重装单位。
const ENEMY_WEIGHTS_BY_STAGE=[
  {'轻步兵':100},
  {'轻步兵':60,'骑兵':25,'盾兵':15},
  {'轻步兵':40,'骑兵':20,'盾兵':25,'精锐步兵':15},
  {'轻步兵':25,'骑兵':16,'盾兵':22,'精锐步兵':18,'精锐骑兵':13,'重装盾兵':6},
  {'轻步兵':20,'骑兵':15,'盾兵':20,'精锐步兵':20,'精锐骑兵':15,'重装盾兵':10},
  {'轻步兵':15,'骑兵':14,'盾兵':18,'精锐步兵':21,'精锐骑兵':18,'重装盾兵':14}
];
const BOSS_XP = {5:150,10:250,15:400,20:600,25:800};
const rooms = new Map();
const rand = arr => arr[Math.floor(Math.random()*arr.length)];
const pickN = (arr,n) => [...arr].sort(()=>Math.random()-.5).slice(0,n);
function pickHeroPool(){
  const shuffled=[...HEROES];
  for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
  const chosen=[];let longNames=0;
  for(const hero of shuffled){
    const long=[...hero.name].length>=3;
    if(long&&longNames>=2)continue;
    chosen.push(hero);if(long)longNames++;
    if(chosen.length===10)break;
  }
  return chosen;
}
const roomCode = () => Math.random().toString(36).slice(2,8).toUpperCase();
const cellKey = (x,y) => `${x},${y}`;

function makeShop(heroPool, st=null) {
  return Array.from({length:5},()=>rollOffer(heroPool,st));
}
function rollOffer(heroPool, st=null) {
  const r=Math.random();
  if(r<.50) return {id:Math.random().toString(36).slice(2),kind:'unit',value:rand(Object.keys(BASE))};
  if(r<.75) return {id:Math.random().toString(36).slice(2),kind:'shovel',value:'铲'};
  const eligible=heroPool.filter(h=>!st?.cells?.some(c=>c.tile?.heroId===h.id&&c.tile.level>=6));
  if(!eligible.length) return {id:Math.random().toString(36).slice(2),kind:'unit',value:rand(Object.keys(BASE))};
  const h=rand(eligible);
  return {id:Math.random().toString(36).slice(2),kind:'letter',value:rand([...h.name])};
}
function newRoomState() {
  const heroPool=pickHeroPool();
  const players=[0,1].map(i=>({name:`玩家${i+1}`,gold:5,refreshCost:5,refreshes:0,shop:makeShop(heroPool)}));
  const cells=[];
  for(let y=0;y<ROWS;y++) for(let x=0;x<COLS;x++) cells.push({id:`${x}-${y}`,x,y,owner:ownerFor(x,y),open:INITIAL_OPEN.has(cellKey(x,y)),tile:null});
  return {
    players, heroPool, cells, wave:0, phase:'waiting', gateHp:3, enemies:[],
    bossName:null, bossSkill:null, usedBosses:[], status:'playing',
    notices:['房间已创建。两名玩家共用一张地图。'], createdAt:Date.now(),
    debuffUntil:0, nextUnitId:1, nextEnemyId:1,
    lastTick:Date.now(), currentWaveRegular:0, regularSpawned:0, regularKilled:0,
    bossSpawned:false, bossPending:false, gameOverReason:null
  };
}
function cellAt(st,x,y){return st.cells[y*COLS+x];}
function addNotice(room,msg){room.state.notices.unshift({t:Date.now(),msg});room.state.notices=room.state.notices.slice(0,30);io.to(room.code).emit('notice',msg);}
function emitRoom(room){
  room.state.connectedPlayers=room.sockets.filter(Boolean).length;
  // Send each player their own shop only; battle state and both gold balances stay shared.
  room.sockets.forEach((socketId,viewer)=>{if(!socketId)return;const view=JSON.parse(JSON.stringify(room.state));view.players.forEach((p,index)=>{if(index!==viewer)p.shop=[];});io.to(socketId).emit('gameState',view);});
}
function makeUnit(st, owner, kind, value, x,y) {
  const id='u'+(st.nextUnitId++);
  if(kind==='unit') return {id,owner,kind:'unit',type:value,level:1,x,y,attackAt:0,damage:BASE[value].damage,range:BASE[value].range,interval:BASE[value].interval,style:BASE[value].style};
  if(kind==='letter') return {id,owner,kind:'letter',char:value,x,y};
  return null;
}
function eligibleHeroNames(st){return st.heroPool.map(h=>h.name);}
function checkHeroMerge(st,owner,row) {
  const rowCells=st.cells.filter(c=>c.y===row&&c.owner===owner).sort((a,b)=>a.x-b.x);
  for(const h of st.heroPool){
    const chars=[...h.name];
    for(let i=0;i<=rowCells.length-chars.length;i++){
      const segment=rowCells.slice(i,i+chars.length);
      if(segment.some((c,j)=>!c.tile||c.tile.kind!=='letter'||c.tile.char!==chars[j])) continue;
      if(segment.some((c,j)=>j>0&&c.x!==segment[j-1].x+1)) continue;
      const x=segment[0].x,y=row;
      segment.forEach(c=>c.tile=null);
      const baseDamage=Math.round(18*h.mult*1.10); // 全体英雄基础攻击提升10%
      const unit={id:'u'+(st.nextUnitId++),owner,kind:'hero',heroId:h.id,name:h.name,skill:h.skill,desc:h.desc,effect:h.effect,level:1,x,y,exp:0,attackAt:0,skillAt:Date.now()+5000,damage:baseDamage,skillDamage:Math.round(baseDamage*3),range:h.range,interval:Math.round(h.interval*1000),mult:h.mult};
      cellAt(st,x,y).tile=unit;
      addNoticeByState(st,`${h.name}合成成功！专属技能：${h.skill}`);
      return true;
    }
  }
  return false;
}
function addNoticeByState(st,msg){st.notices.unshift({t:Date.now(),msg});st.notices=st.notices.slice(0,30);}
function xpToNext(level){return [0,100,250,500,900,1500][level]||999999;}
function giveXp(st,unit,xp){if(!unit||unit.kind!=='hero'||unit.level>=6)return;unit.exp=(unit.exp||0)+xp;while(unit.level<6&&unit.exp>=xpToNext(unit.level)){unit.exp-=xpToNext(unit.level);unit.level++;unit.damage=Math.round(unit.damage*HERO_GROWTH[unit.level-1]/HERO_GROWTH[unit.level-2]);unit.skillDamage=Math.round(unit.skillDamage*HERO_GROWTH[unit.level-1]/HERO_GROWTH[unit.level-2]);addNoticeByState(st,`${unit.name}升至 Lv.${unit.level}！`);} }
function enemyTier(wave){return wave<=4?0:wave<=8?1:wave<=12?2:wave<=16?3:4;}
function rollEnemyType(wave){
  const stage=wave<=2?0:wave<=4?1:wave<=8?2:wave<=12?3:wave<=16?4:5;
  const weights=ENEMY_WEIGHTS_BY_STAGE[stage];
  const total=Object.values(weights).reduce((sum,n)=>sum+n,0);
  let pick=Math.random()*total;
  for(const [type,weight] of Object.entries(weights)){pick-=weight;if(pick<0)return type;}
  return '轻步兵';
}
function spawnEnemy(st, wave, extra={}) {
  const type=extra.type||rollEnemyType(wave);
  const [baseHp,baseDef,baseSpeed0]=ENEMY_BASE[type]||ENEMY_BASE['轻步兵'];
  const tier=enemyTier(wave);
  const hpScale=ENEMY_HP_SCALE[tier],defAdd=ENEMY_DEF_ADD[tier],speedScale=ENEMY_SPEED_SCALE[tier];
  const hp=extra.hp??Math.round(baseHp*hpScale); const defense=(extra.defense??(baseDef+defAdd));
  const eliteTypes=new Set(['精锐怪','精锐步兵','精锐骑兵','重装盾兵']);
  const eliteSpeedFactor=eliteTypes.has(type)?0.85:1;
  const baseSpeed=(extra.speed||baseSpeed0*speedScale)*eliteSpeedFactor;
  st.enemies.push({id:'e'+(st.nextEnemyId++),name:extra.name||type,type,hp,maxHp:hp,defense,pathPos:0,speed:baseSpeed,baseSpeed,isBoss:false,isSummon:!!extra.isSummon,damageByHero:{},buffs:{},...extra});
}
function spawnBoss(st,wave) {
  const pool=BOSS_POOLS[wave]||[];
  let choices=pool.filter(b=>!st.usedBosses.includes(b.name)); if(!choices.length) choices=pool;
  const b={...rand(choices)}; st.usedBosses.push(b.name);
  // Boss 的血量与防御按队伍成长逐段提升；避免高防御让低等级单位只造成保底1点伤害。
  const hp=({5:4160,10:8000,15:15200,20:25600,25:34000}[wave]||4160); // Boss血量降低20%
  const defense=({5:14,10:19,15:26,20:34,25:40}[wave]||14);
  const bossSpeedFactor=({5:0.78,10:0.68,15:0.58,20:0.48,25:0.38}[wave]||0.38); // 后期Boss进一步减速
  const bossBaseSpeed=(.27+wave*.004)*bossSpeedFactor;
  const boss={id:'e'+(st.nextEnemyId++),name:b.name,type:'Boss',hp,maxHp:hp,pathPos:0,speed:bossBaseSpeed,baseSpeed:bossBaseSpeed,isBoss:true,isSummon:false,defense,skill:b.skill,skillDesc:b.desc,skillEffect:b.effect,skillCooldown:b.cooldown,skillReadyAt:Date.now()+6000,damageByHero:{},buffs:{},revived:false,phase70:false,phase30:false};
  st.enemies.push(boss);st.bossName=b.name;st.bossSkill=b.skill;
  addNoticeByState(st,`第${wave}波Boss「${b.name}」登场：${b.skill}。`);
}
function createGame(room){room.state=newRoomState();room.spawnQueue=[];room.nextSpawnAt=0;room.bossSpawnAt=0;}
function startWave(room) {
  const st=room.state;
  if(room.sockets.filter(Boolean).length<2) return '需要两名玩家都加入后才能开始。';
  if(st.status!=='playing') return '本局已经结束。';
  if(st.phase==='active') return '当前波次还没有结束。';
  if(st.wave>=25) return '已经完成全部25波。';
  st.wave++;
  st.phase='active';st.enemies=[];st.bossName=null;st.bossSkill=null;
  const count=WAVE_COUNTS[st.wave-1]; st.currentWaveRegular=count;st.regularSpawned=0;st.regularKilled=0;
  room.spawnQueue=Array.from({length:count},()=>({type:rollEnemyType(st.wave)}));
  room.nextSpawnAt=Date.now()+500;room.bossSpawnAt=[5,10,15,20,25].includes(st.wave)?Date.now()+2500:0;
  st.bossSpawned=false;st.bossPending=!!room.bossSpawnAt;
  addNotice(room,`第${st.wave}波开始！普通怪 ${count} 只${room.bossSpawnAt?'，Boss即将出现':''}。`);
  return null;
}
function enemyPosition(enemy){
  const p=Math.max(0,Math.min(PATH.length-1,enemy.pathPos));
  const i=Math.floor(p),f=p-i,a=PATH[i],b=PATH[Math.min(PATH.length-1,i+1)];
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
}
function advanceEnemyPath(enemy,distanceStep){
  let pos=Math.max(0,Math.min(PATH.length-1,enemy.pathPos||0));
  let remaining=Math.max(0,distanceStep);
  while(remaining>1e-8&&pos<PATH.length-1){
    const i=Math.floor(pos),frac=pos-i,a=PATH[i],b=PATH[Math.min(PATH.length-1,i+1)];
    const segmentLength=Math.hypot(b.x-a.x,b.y-a.y)||1;
    const left=(1-frac)*segmentLength;
    if(remaining>=left-1e-8){pos=i+1;remaining-=left;}
    else{pos+=remaining/segmentLength;remaining=0;}
  }
  enemy.pathPos=Math.min(PATH.length-1,pos);
}
function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function nearestTarget(st,unit){
  const from={x:unit.x+.5,y:unit.y+.5};
  return st.enemies.filter(e=>e.hp>0 && !(e.buffs?.hiddenUntil>Date.now()) && distance(from,enemyPosition(e))<=unit.range+.55)
    .sort((a,b)=>b.pathPos-a.pathPos)[0]||null;
}
function applyDamage(room,st, enemy, damage, heroUnit=null) {
  if(enemy.hp<=0)return;
  let actual=Math.max(1,damage-(enemy.defense||0));
  const now=Date.now();
  if(enemy.buffs?.armorUntil>now) actual*=.5;
  if(enemy.buffs?.shieldUntil>now) actual*=.65;
  if(enemy.skillEffect==='vine' && enemy.buffs?.vineUntil>now && heroUnit?.style==='arrow') actual*=.3;
  actual=Math.max(1,Math.round(actual));
  enemy.hp-=actual;
  if(heroUnit?.kind==='hero') enemy.damageByHero[heroUnit.id]=(enemy.damageByHero[heroUnit.id]||0)+actual;
  if(enemy.hp<=0){
    if(enemy.isBoss && enemy.skillEffect==='revive' && !enemy.revived){enemy.revived=true;enemy.hp=Math.round(enemy.maxHp*.3);enemy.buffs.armorUntil=now+1500;addNoticeByState(st,`${enemy.name}发动七擒不屈，重新站起！`);io.to(room.code).emit('bossSkillFx',{bossId:enemy.id,name:enemy.name,skill:'七擒不屈',effect:'revive',point:enemyPathPoint(enemy),at:now});return;}
    enemy.hp=0;
    st.players.forEach(p=>p.gold+=1);
    if(!enemy.isBoss&&!enemy.isSummon) st.regularKilled++;
    if(heroUnit?.kind==='hero'&&!enemy.isBoss){const baseXp=({轻步兵:10,盾兵:15,骑兵:20,精锐怪:30,精锐步兵:30,精锐骑兵:40,重装盾兵:50}[enemy.type]||10);giveXp(st,heroUnit,baseXp);}
    if(enemy.isBoss) awardBossXp(st,enemy,heroUnit);
    if(enemy.isBoss) addNoticeByState(st,`Boss「${enemy.name}」被击败！双方各获得1金币。`);
    else addNoticeByState(st,`${enemy.name}被击败，双方各获得1金币。`);
    // 董卓饮宴：敌人倒下时恢复自身生命
    const dong=st.enemies.find(e=>e.isBoss&&e.skillEffect==='feast'&&e.hp>0);
    if(dong){const oldHp=dong.hp;dong.hp=Math.min(dong.maxHp,dong.hp+Math.round(dong.maxHp*.035));if(dong.hp>oldHp)io.to(room.code).emit('bossSkillFx',{bossId:dong.id,name:dong.name,skill:'暴虐饮宴',effect:'feast',point:enemyPathPoint(dong),at:now});}
  }
}
function awardBossXp(st,boss,killer){
  const pool=BOSS_XP[st.wave]||100;
  const heroes=[];
  for(const c of st.cells) if(c.tile?.kind==='hero') heroes.push(c.tile);
  const totalDamage=Object.values(boss.damageByHero||{}).reduce((a,b)=>a+b,0);
  const killerIsHero=killer?.kind==='hero';
  if(killerIsHero) giveXp(st,killer,Math.floor(pool*.2));
  const remaining=pool-(killerIsHero?Math.floor(pool*.2):0);
  if(totalDamage>0){
    for(const h of heroes){const d=boss.damageByHero[h.id]||0;if(d>0)giveXp(st,h,Math.floor(remaining*d/totalDamage));}
  }
}
function summonAdds(st,boss,count,type='精锐怪',speed=.4){
  const baseHp=(ENEMY_BASE[type]||ENEMY_BASE['精锐怪'])[0];
  const hpScale=ENEMY_HP_SCALE[enemyTier(st.wave)];
  for(let i=0;i<count;i++) spawnEnemy(st,st.wave,{type,name:type,isSummon:true,hp:Math.round(baseHp*hpScale*.65),speed});
  addNoticeByState(st,`${boss.name}召唤了${count}只${type}！`);
}
function useBossSkill(room,st,boss,now){
  const eff=boss.skillEffect;
  if(eff==='haste'){boss.speed=boss.baseSpeed*1.5;boss.buffs.speedUntil=now+3000;}
  else if(eff==='rage'){boss.speed=boss.baseSpeed*1.15;boss.buffs.speedUntil=now+5000;boss.buffs.armorUntil=now+5000;}
  else if(eff==='armor'){boss.buffs.armorUntil=now+5000;}
  else if(eff==='summon3') summonAdds(st,boss,3,'精锐怪');
  else if(eff==='yellowArmy'){summonAdds(st,boss,5,'黄巾军',.42);}
  else if(eff==='warFormation'){boss.buffs.armorUntil=now+6500;st.enemies.filter(e=>e.id!==boss.id&&e.hp>0).slice(0,10).forEach(e=>e.buffs.armorUntil=now+6500);}
  else if(eff==='dashAdds'){boss.pathPos=Math.min(PATH.length-2,boss.pathPos+2);boss.speed=boss.baseSpeed*1.25;boss.buffs.speedUntil=now+3000;summonAdds(st,boss,2,'轻步兵',.52);}
  else if(eff==='unstoppable'){boss.pathPos=Math.min(PATH.length-2,boss.pathPos+3);boss.speed=boss.baseSpeed*1.8;boss.buffs.speedUntil=now+4500;}
  else if(eff==='healingAura'){st.enemies.filter(e=>e.id!==boss.id&&e.hp>0).forEach(e=>e.hp=Math.min(e.maxHp,e.hp+Math.round(e.maxHp*.18)));}
  else if(eff==='whiteHorse'){st.enemies.filter(e=>e.type==='骑兵'&&e.hp>0).forEach(e=>{e.speed=e.baseSpeed*1.7;e.buffs.speedUntil=now+6000;});}
  else if(eff==='nightRaid'){boss.buffs.armorUntil=now+4000;boss.buffs.hiddenUntil=now+3000;boss.pathPos=Math.min(PATH.length-2,boss.pathPos+1.5);}
  else if(eff==='poisonChain'){st.debuffUntil=now+6500;st.enemies.filter(e=>e.id!==boss.id&&e.hp>0).forEach(e=>{e.speed=e.baseSpeed*1.12;e.buffs.speedUntil=now+6500;});}
  else if(eff==='poisonMist'){st.debuffUntil=now+7000;boss.buffs.armorUntil=now+3000;}
  else if(eff==='falseEmperor'){boss.buffs.shieldUntil=now+6000;summonAdds(st,boss,2,'精锐怪');}
  else if(eff==='shield'){st.enemies.filter(e=>!e.isBoss&&e.hp>0).slice(0,8).forEach(e=>e.buffs.shieldUntil=now+5000);}
  else if(eff==='cavalry') summonAdds(st,boss,3,'骑兵',.62);
  else if(eff==='clone'){if(!boss.cloned&&boss.hp<boss.maxHp*.5){boss.cloned=true;for(let i=0;i<2;i++)spawnEnemy(st,st.wave,{type:'分身',name:boss.name+'分身',isSummon:true,hp:Math.round(boss.maxHp*.3),speed:boss.speed});}else{boss.skillReadyAt=now+2000;return;}}
  else if(eff==='feast'){boss.skillReadyAt=now+60000;return;}
  else if(eff==='suppress'||eff==='debuff'||eff==='finalDebuff'){st.debuffUntil=now+(eff==='finalDebuff'?7000:5000);if(eff==='finalDebuff')summonAdds(st,boss,2,'精锐怪');}
  else if(eff==='vine'){boss.buffs.vineUntil=now+6500;boss.buffs.armorUntil=now+6500;}
  else if(eff==='revive'){boss.buffs.armorUntil=now+3500;summonAdds(st,boss,2,'精锐怪',.42);}
  else if(eff==='beasts')summonAdds(st,boss,2,'猛兽',.45);
  else if(eff==='alliance')summonAdds(st,boss,4,'骑兵',.58);
  else if(eff==='steppeRide')summonAdds(st,boss,5,'骑兵',.68);
  else if(eff==='ironCavalry'){boss.buffs.armorUntil=now+6500;summonAdds(st,boss,2,'骑兵',.5);}
  else if(eff==='firestorm'){st.debuffUntil=now+8000;st.enemies.filter(e=>e.id!==boss.id&&e.hp>0).slice(0,10).forEach(e=>e.buffs.burnUntil=now+4000);}
  else if(eff==='finalRage'){boss.speed=boss.baseSpeed*1.1;boss.buffs.speedUntil=now+4000;boss.buffs.armorUntil=now+4000;summonAdds(st,boss,3,'骑兵',.6);}
  boss.skillReadyAt=now+(boss.skillCooldown||16000);
  addNoticeByState(st,`Boss「${boss.name}」发动【${boss.skill}】！`);
  // Boss技能由服务端广播，两个玩家在同一时刻看到相同的施法特效。
  io.to(room.code).emit('bossSkillFx',{bossId:boss.id,name:boss.name,skill:boss.skill,effect:eff,point:enemyPathPoint(boss),at:now});
}
function heroAttack(room,st,unit,target,now){
  const h=HEROES.find(x=>x.id===unit.heroId); if(!h)return;
  const from={x:unit.x,y:unit.y},to=enemyPathPoint(target);
  // 英雄平A和技能分开发送事件，视觉上不会再与基础兵或技能混成一类。
  io.to(room.code).emit('heroAttackFx',{heroId:h.id,heroName:h.name,from,to,effect:h.effect,at:now});
  const damage=Math.round(unit.damage);
  applyDamage(room,st,target,damage,unit);
  if(now>=(unit.skillAt||0)){
    const skillDamage=Math.round(unit.skillDamage||unit.damage*3);
    const fxTargets=[to];
    if(['aoe','cleave','spin','meteor','ultimate','burn','spread','chain','charge','line'].includes(h.effect)){
      const center=enemyPosition(target),radius=h.effect==='ultimate'?2.4:1.4;
      const nearby=st.enemies.filter(e=>e.id!==target.id&&e.hp>0&&distance(center,enemyPosition(e))<=radius).slice(0,5);
      nearby.forEach(e=>{applyDamage(room,st,e,skillDamage*.55,unit);fxTargets.push(enemyPathPoint(e));});
    }
    if(['double','multi','flurry'].includes(h.effect)){
      const second=st.enemies.filter(e=>e.id!==target.id&&e.hp>0).sort((a,b)=>b.pathPos-a.pathPos)[0];
      if(second){applyDamage(room,st,second,skillDamage*.65,unit);fxTargets.push(enemyPathPoint(second));}
    }
    if(['slow','charm','weaken','stun'].includes(h.effect)){target.speed=target.baseSpeed*.72;target.buffs.speedUntil=now+2500;}
    if(h.effect==='snipe'||h.effect==='execute'||h.effect==='smash'||h.effect==='counter')applyDamage(room,st,target,skillDamage*(h.effect==='counter'?1.5:1),unit);
    if(h.effect==='rapid') {applyDamage(room,st,target,skillDamage*.45,unit);applyDamage(room,st,target,skillDamage*.45,unit);}
    if(h.effect==='bossAura'&&target.isBoss)applyDamage(room,st,target,skillDamage*.75,unit);
    if(h.effect==='pierce'||h.effect==='mark')target.buffs.armorUntil=0;
    if(h.effect==='burn')target.buffs.burnUntil=now+3000;
    if(['command','aura','inspire','rangeAura','bossAura','wisdom'].includes(h.effect)){
      const allies=st.cells.map(c=>c.tile).filter(t=>t&&t.id!==unit.id&&t.owner===unit.owner&&distance({x:unit.x,y:unit.y},{x:t.x,y:t.y})<=3.5);
      allies.forEach(a=>{a.buffs=a.buffs||{};a.buffs.boostUntil=now+5000;a.buffs.attackBoost=1.25;a.buffs.speedBoost=1.25;fxTargets.push({x:a.x,y:a.y});});
    }
    io.to(room.code).emit('heroSkillFx',{heroId:h.id,heroName:h.name,skill:h.skill,effect:h.effect,from,to,targets:fxTargets,at:now});
    unit.skillAt=now+(h.effect==='ultimate'?9000:7000);
  }
  const speedFactor=unit.buffs?.boostUntil>now?(unit.buffs.speedBoost||1.25):1;unit.attackAt=now+Math.max(450,unit.interval/speedFactor*(st.debuffUntil>now?1.35:1));
}
function enemyPathPoint(enemy){
  const pos=Math.max(0,Math.min(PATH.length-1,enemy.pathPos||0));
  const i=Math.floor(pos),f=pos-i,a=PATH[i],b=PATH[Math.min(PATH.length-1,i+1)];
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
}
function emitUnitAttackFx(room,unit,target){
  // Sent by the authoritative server so both players see the same attack at the same time.
  io.to(room.code).emit('attackFx',{kind:'unit',unitId:unit.id,owner:unit.owner,style:unit.style,from:{x:unit.x,y:unit.y},to:enemyPathPoint(target),at:Date.now()});
}

function tickRoom(room, now){
  const st=room.state;if(st.phase!=='active'||st.status!=='playing')return;
  let changed=false;
  // natural monster deployment; the 100 cap only limits this queue, never Boss summons/clones.
  while(room.spawnQueue.length&&now>=room.nextSpawnAt){
    const next=room.spawnQueue.shift();spawnEnemy(st,st.wave,next);st.regularSpawned++;room.nextSpawnAt=now+Math.max(250,850-st.wave*24);changed=true;
  }
  if(room.bossSpawnAt&&now>=room.bossSpawnAt&&!st.bossSpawned){spawnBoss(st,st.wave);st.bossSpawned=true;st.bossPending=false;room.bossSpawnAt=0;changed=true;}
  for(const e of st.enemies){
    if(e.hp<=0)continue;
    if(e.buffs?.speedUntil&&now>=e.buffs.speedUntil){e.speed=e.baseSpeed;delete e.buffs.speedUntil;}
    if(e.isBoss){
      if(st.wave===25&&!e.phase70&&e.hp<=e.maxHp*.7){e.phase70=true;useBossSkill(room,st,e,now);}
      if(st.wave===25&&!e.phase30&&e.hp<=e.maxHp*.3){e.phase30=true;e.speed=e.baseSpeed*1.1;e.buffs.speedUntil=now+12000;summonAdds(st,e,3,'精锐怪',.55);addNoticeByState(st,`${e.name}进入最终狂暴阶段！`);}
      if(now>=(e.skillReadyAt||Infinity))useBossSkill(room,st,e,now);
    }
    if(e.buffs?.burnUntil>now){e.hp-=Math.max(1,Math.round(e.maxHp*.008));if(e.hp<=0){e.hp=0;st.players.forEach(p=>p.gold+=1);addNoticeByState(st,`${e.name}被灼烧击败，双方各获得1金币。`);}}
    advanceEnemyPath(e,e.speed*.2);
    if(e.pathPos>=PATH.length-1){e.hp=0;st.gateHp=Math.max(0,st.gateHp-1);addNoticeByState(st,`${e.name}抵达城门！城门耐久 -1。`);if(st.gateHp<=0){st.status='defeat';st.phase='ended';st.gameOverReason='城门耐久归零';addNoticeByState(st,'城门失守！本局失败。');break;}}
    changed=true;
  }
  if(st.status==='playing') for(const c of st.cells){const u=c.tile;if(!u||u.kind==='letter')continue;if(u.attackAt>now)continue;
    if(st.debuffUntil>now && Math.random()<.3)continue;
    const target=nearestTarget(st,u);if(!target)continue;
    if(u.kind==='hero') heroAttack(room,st,u,target,now);
    else {let dmg=u.damage;let interval=u.interval;if(u.buffs?.boostUntil>now){dmg*=u.buffs.attackBoost||1.25;interval/=(u.buffs.speedBoost||1.25);}emitUnitAttackFx(room,u,target);applyDamage(room,st,target,dmg,u);u.attackAt=now+interval*(st.debuffUntil>now?1.35:1);}
    changed=true;
  }
  st.enemies=st.enemies.filter(e=>e.hp>0);
  if(st.status==='playing'&&room.spawnQueue.length===0&&st.enemies.length===0&&(!room.bossSpawnAt||st.bossSpawned)){
    st.phase='cleared';addNoticeByState(st,`第${st.wave}波全部清除！可以开始下一波。`);
    if(st.wave===25){st.status='victory';st.phase='ended';addNoticeByState(st,'恭喜！成功守住25波，获得胜利！');}
    changed=true;
  }
  if(changed)emitRoom(room);
}

function validRoomAction(socket, code){const r=rooms.get(String(code||'').toUpperCase());if(!r||socket.data.room!==r.code||socket.data.player==null)return null;return r;}
function join(socket,code,room){const slot=room.sockets.findIndex(s=>!s);if(slot<0)return socket.emit('errorMsg','房间已满。');room.sockets[slot]=socket.id;socket.join(code);socket.data.room=code;socket.data.player=slot;socket.emit('roomJoined',{room:code,player:slot});emitRoom(room);if(room.sockets.filter(Boolean).length===2)addNotice(room,'两名玩家已加入！共用S形公共道路，分别负责道路两侧的镜像建造区。');}

io.on('connection',socket=>{
  socket.on('createRoom',()=>{let code;do{code=roomCode();}while(rooms.has(code));const room={code,state:newRoomState(),sockets:[null,null],spawnQueue:[],nextSpawnAt:0,bossSpawnAt:0};rooms.set(code,room);join(socket,code,room);});
  socket.on('joinRoom',raw=>{const code=String(raw||'').trim().toUpperCase();const room=rooms.get(code);if(!room)return socket.emit('errorMsg','房间不存在，请检查房间号。');if(room.sockets.filter(Boolean).length>=2)return socket.emit('errorMsg','房间已满。');join(socket,code,room);});
  socket.on('startWave',d=>{const r=validRoomAction(socket,d?.room);if(!r)return;const error=startWave(r);if(error)socket.emit('notice',error);emitRoom(r);});
  socket.on('refreshShop',d=>{const r=validRoomAction(socket,d?.room);if(!r)return;const st=r.state,p=socket.data.player,pl=st.players[p];if(st.status!=='playing')return socket.emit('notice','本局已经结束，不能刷新商店。');if(pl.gold<pl.refreshCost)return socket.emit('notice',`金币不足，需要${pl.refreshCost}金币。`);pl.gold-=pl.refreshCost;pl.refreshes++;const paid=pl.refreshCost;pl.refreshCost++;pl.shop=makeShop(st.heroPool,st);addNotice(r,`玩家${p+1}刷新了自己的商店，花费${paid}金币。`);emitRoom(r);});
  socket.on('claimOffer',d=>{const r=validRoomAction(socket,d?.room);if(!r)return;const st=r.state,p=socket.data.player,pl=st.players[p];if(st.status!=='playing')return socket.emit('notice','本局已经结束，不能操作地图。');const offer=pl.shop.find(o=>o.id===d.offerId);if(!offer)return socket.emit('notice','这个商品已经不在商店里了。');
    const c=st.cells.find(c=>c.id===d.cellId);if(!c||c.owner!==p)return socket.emit('notice','只能在自己负责的区域操作，中央道路为公共道路。');
    if(offer.kind==='shovel'){
      if(c.open||PATH_SET.has(cellKey(c.x,c.y)))return socket.emit('notice','请选择自己区域内未开荒的非道路格子。');
      c.open=true;pl.shop=pl.shop.filter(o=>o.id!==offer.id);addNotice(r,`玩家${p+1}使用铲子开荒了一个格子。`);emitRoom(r);return;
    }
    if(!c.open||PATH_SET.has(cellKey(c.x,c.y)))return socket.emit('notice','请选择自己区域内已开荒的空地。');
    if(c.tile){
      if(offer.kind==='letter'&&c.tile.kind==='hero'&&c.tile.owner===p&&c.tile.level<6&&c.tile.name.includes(offer.value)){
        c.tile.level++;c.tile.exp=0;c.tile.damage=Math.round(c.tile.damage*HERO_GROWTH[c.tile.level-1]/HERO_GROWTH[c.tile.level-2]);c.tile.skillDamage=Math.round(c.tile.skillDamage*HERO_GROWTH[c.tile.level-1]/HERO_GROWTH[c.tile.level-2]);pl.shop=pl.shop.filter(o=>o.id!==offer.id);addNotice(r,`${c.tile.name}使用「${offer.value}」字卡升级至Lv.${c.tile.level}！`);emitRoom(r);return;
      }
      if(offer.kind==='unit'&&c.tile.kind==='unit'&&c.tile.owner===p&&c.tile.type===offer.value&&c.tile.level===1){c.tile.level++;c.tile.damage=Math.round(c.tile.damage*UNIT_GROWTH[1]);pl.shop=pl.shop.filter(o=>o.id!==offer.id);addNotice(r,`${c.tile.type}升级至Lv.${c.tile.level}！`);emitRoom(r);return;}
      return socket.emit('notice','这个格子已有单位。相同兵种同等级可以融合升级；英雄可使用姓名中的字升级。');
    }
    const tile=makeUnit(st,p,offer.kind,offer.value,c.x,c.y);if(!tile)return; c.tile=tile;pl.shop=pl.shop.filter(o=>o.id!==offer.id);
    if(tile.kind==='letter')checkHeroMerge(st,p,c.y);
    addNotice(r,offer.kind==='unit'?`玩家${p+1}放置了${offer.value}。`:`玩家${p+1}放置了字卡「${offer.value}」。`);emitRoom(r);
  });
  socket.on('discardOffer',d=>{
    const r=validRoomAction(socket,d?.room);if(!r)return;
    const st=r.state,p=socket.data.player,pl=st.players[p];
    if(st.status!=='playing')return socket.emit('notice','本局已经结束，不能回收卡片。');
    // 商店中的英雄文字卡
    if(d?.offerId){
      const offer=pl.shop.find(o=>o.id===d.offerId);
      if(!offer)return socket.emit('notice','这张商品卡已经不在商店里了。');
      if(offer.kind!=='letter')return socket.emit('notice','回收桶只能回收英雄文字卡，不能回收基础兵或铲子。');
      pl.shop=pl.shop.filter(o=>o.id!==offer.id);
      addNotice(r,`玩家${p+1}回收了商店英雄字卡「${offer.value}」，不返还金币。`);
      emitRoom(r);return;
    }
    // 已放置在棋盘上的、尚未合成英雄的单张文字卡
    if(d?.cellId){
      const cell=st.cells.find(c=>c.id===d.cellId);
      if(!cell||cell.owner!==p||!cell.tile||cell.tile.owner!==p)return socket.emit('notice','只能回收自己建造区里的卡片。');
      if(cell.tile.kind!=='letter')return socket.emit('notice','只能回收尚未合成英雄的文字卡；基础兵和完整英雄不能回收。');
      const ch=cell.tile.char;cell.tile=null;
      addNotice(r,`玩家${p+1}回收了棋盘上的英雄字卡「${ch}」，不返还金币。`);
      emitRoom(r);return;
    }
    socket.emit('notice','请先选择商店或棋盘上的英雄文字卡。');
  });
  socket.on('moveUnit',d=>{const r=validRoomAction(socket,d?.room);if(!r)return;const st=r.state,p=socket.data.player;if(st.status!=='playing')return;const from=st.cells.find(c=>c.id===d.from),to=st.cells.find(c=>c.id===d.to);if(!from||!to||from.owner!==p||to.owner!==p||!from.tile||!to.open||PATH_SET.has(cellKey(to.x,to.y)))return socket.emit('notice','只能移动自己区域内的单位到空的已开荒格子。');
    if(!to.tile){to.tile=from.tile;from.tile=null;to.tile.x=to.x;to.tile.y=to.y;if(to.tile.kind==='letter')checkHeroMerge(st,p,to.y);emitRoom(r);return;}
    const a=from.tile,b=to.tile;
    if(a.owner!==p||b.owner!==p)return;
    if(a.kind==='unit'&&b.kind==='unit'&&a.type===b.type&&a.level===b.level&&a.level<5){b.level++;b.damage=Math.round(b.damage*UNIT_GROWTH[b.level-1]/UNIT_GROWTH[b.level-2]);from.tile=null;addNotice(r,`${b.type}融合升级至Lv.${b.level}。`);emitRoom(r);return;}
    if(a.kind==='letter'&&b.kind==='hero'&&b.level<6&&b.name.includes(a.char)){b.level++;b.exp=0;b.damage=Math.round(b.damage*HERO_GROWTH[b.level-1]/HERO_GROWTH[b.level-2]);b.skillDamage=Math.round(b.skillDamage*HERO_GROWTH[b.level-1]/HERO_GROWTH[b.level-2]);from.tile=null;addNotice(r,`${b.name}使用「${a.char}」升级至Lv.${b.level}！`);emitRoom(r);return;}
    // 两个已占用格子互换，保留等级、经验和属性。
    from.tile=b;to.tile=a;from.tile.x=from.x;from.tile.y=from.y;to.tile.x=to.x;to.tile.y=to.y;
    if(from.tile.kind==='letter')checkHeroMerge(st,p,from.y);if(to.tile.kind==='letter')checkHeroMerge(st,p,to.y);
    addNotice(r,'已交换两个格子中的单位。');emitRoom(r);
  });
  socket.on('disconnect',()=>{const code=socket.data.room,room=rooms.get(code);if(!room)return;const p=socket.data.player;if(p!=null&&room.sockets[p]===socket.id)room.sockets[p]=null;addNotice(room,`玩家${(p??0)+1}断开连接，房间暂时保留。`);emitRoom(room);});
});
setInterval(()=>{const now=Date.now();for(const room of rooms.values())tickRoom(room,now);},200);
const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log(`赵云与阿斗 server listening on ${PORT}`));
