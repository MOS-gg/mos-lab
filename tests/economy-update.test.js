import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dailyReward, levelReward, ticketReturn } from '../src/engine.js';
import { applyProfileAction, newProfile, migrateProfile } from '../src/profile-engine.js';
import { migrateState } from '../src/schema.js';
import { parseBackup, createBackup } from '../src/backup.js';

const defaults = JSON.parse(await readFile(new URL('../data/defaults.json', import.meta.url), 'utf8'));
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-7, `${a} != ${b}`);
test('ouro multiplica só Follow e Assistir; demais moedas do dia são fixas', () => {
  const gold = defaults.levels.find(level => level.name === 'Ouro');
  near(dailyReward(defaults,'panel',gold).coins + defaults.drops[0].coins, 6202.2);
  near(dailyReward(defaults,'noIdle',gold).coins,9802);
  near(dailyReward(defaults,'withIdle',gold).coins,10187);
  for (const id of ['daily','raid','ead','task','quest']) {
    const row = defaults.actions.find(row => row.id === id);
    near(levelReward(row,{...gold,xpMultiplier:3}).coins,row.coins);
    near(levelReward(row,{...gold,xpMultiplier:3}).xp,row.xp);
  }
});
test('12 tickets de live de 15 minutos retornam 3 horas sobre 10 horas farmadas', () => {
  assert.deepEqual(ticketReturn(1200,100,15,10),{quantity:12,hours:3,ratio:.3,unitsPerHour:1.2});
  assert.equal(ticketReturn(1299,100,15,0).quantity,12);
  assert.equal(ticketReturn(1299,100,15,0).ratio,null);
});
test('catálogo importa nomes e preços sem perder os ajustes de um JSON antigo', () => {
  const state=structuredClone(defaults); state.actions[1].coins=123;
  state.liveDrops.items.forEach(item => delete item.price);
  const migrated=migrateState(state);
  assert.equal(migrated.actions[1].coins,123);
  assert.deepEqual(migrated.liveDrops.items.map(item => item.price),[250,250,250,500,500,500,1000,1000,2500,2500,2500,2500,2500]);
  assert.equal(migrated.liveDrops.items.find(item=>item.id==='medkit').name,'Cura');
});
test('nível de teste, Follow, missão e drops não alteram indevidamente os multiplicadores', () => {
  let profile=newProfile(defaults);
  profile=applyProfileAction(profile,defaults,{type:'level',kind:'Ouro'}).profile;
  assert.equal(profile.xp,0);
  profile=applyProfileAction(profile,defaults,{type:'follow'}).profile;
  near(profile.generated.coins,25.2); assert.equal(profile.actions.follow,1);
  profile=applyProfileAction(profile,defaults,{type:'daily'}).profile;
  near(profile.generated.coins,1025.2);
  const before=profile.chests.rare;
  profile=applyProfileAction(profile,defaults,{type:'drop',kind:'7'},()=>0).profile;
  assert.equal(profile.chests.rare,before+1);
  near(profile.lastReward.coins,15);
  assert.equal(profile.actions.drop,1);
});
test('resets separados mantêm moedas/XP e reset de ações zera MMR sem apagar inventário', () => {
  let profile=applyProfileAction(newProfile(defaults),defaults,{type:'follow'}).profile;
  profile.items.coffee=7;
  const before=structuredClone(profile);
  profile=applyProfileAction(profile,defaults,{type:'reset-actions'}).profile;
  assert.equal(profile.mmr,0); assert.equal(profile.xp,before.xp); assert.equal(profile.coins,before.coins);
  assert.equal(profile.items.coffee,7); assert.equal(profile.actions.follow,0);
  profile=applyProfileAction(profile,defaults,{type:'reset-inventory'}).profile;
  assert.equal(profile.items.coffee,0); assert.equal(profile.coins,before.coins);
  assert.deepEqual(profile.chests,newProfile(defaults).chests);
});
test('tempo é compartilhado por Live/Idle e sessões de Idle continuam na faixa correta', () => {
  let profile=newProfile(defaults);
  profile=applyProfileAction(profile,defaults,{type:'set-time',hours:10}).profile;
  profile=applyProfileAction(profile,defaults,{type:'claim'},()=>.99).profile;
  near(profile.time.remainingMinutes/60,9.75);
  profile=applyProfileAction(profile,defaults,{type:'idle',hours:4}).profile;
  near(profile.time.remainingMinutes/60,5.75); near(profile.lastReward.coins,280);
  profile=applyProfileAction(profile,defaults,{type:'idle',hours:2}).profile;
  near(profile.lastReward.coins,70);
  profile=applyProfileAction(profile,defaults,{type:'idle',hours:2}).profile;
  near(profile.lastReward.coins,35); near(profile.time.remainingMinutes/60,1.75);
  assert.throws(()=>applyProfileAction(profile,defaults,{type:'idle',hours:1}),/limite/);
  assert.equal(profile.actions.idle,3);
});
test('sem tempo a ação é rejeitada e não muda inventário, moedas ou contadores', () => {
  let profile=applyProfileAction(newProfile(defaults),defaults,{type:'set-time',hours:.1}).profile;
  const before=structuredClone(profile);
  assert.throws(()=>applyProfileAction(profile,defaults,{type:'claim'}),/Tempo insuficiente/);
  assert.deepEqual(profile,before);
  profile=applyProfileAction(profile,defaults,{type:'reset-time'}).profile;
  near(profile.time.remainingMinutes,6);
});
test('inventário anterior à atualização migra e continua exportável', () => {
  const profile=newProfile(defaults); delete profile.time; delete profile.actions; delete profile.generated; delete profile.selectedLevel; delete profile.lastReward;
  const migrated=migrateProfile(profile);
  assert.equal(migrated.time.remainingMinutes,1440);
  assert.equal(parseBackup(createBackup(defaults,profile),defaults).profile.actions.idle,0);
});

test('Follow não gasta horas e limita dez resgates; missão limita um', () => {
  let p = newProfile(defaults); p.time.remainingMinutes = 0; p.time.spentMinutes = 1440;
  for (let i=0;i<10;i++) p=applyProfileAction(p,defaults,{type:'follow'}).profile;
  assert.equal(p.time.remainingMinutes,0); assert.equal(p.time.spentMinutes,1440);
  const before=structuredClone(p);
  assert.throws(()=>applyProfileAction(p,defaults,{type:'follow'}),/10 follows/);
  assert.deepEqual(p,before);
  p=applyProfileAction(p,defaults,{type:'daily'}).profile;
  assert.throws(()=>applyProfileAction(p,defaults,{type:'daily'}),/já resgatada/);
  p=applyProfileAction(p,defaults,{type:'reset-actions'}).profile;
  assert.equal(applyProfileAction(p,defaults,{type:'daily'}).profile.actions.daily,1);
});
test('Idle aceita frações e mantém teto oito mesmo com faixas maiores', () => {
  const state=structuredClone(defaults); state.idle.tiers[0].hours=10;
  let p=newProfile(state);
  for (const hours of [.25,.25,7.5]) p=applyProfileAction(p,state,{type:'idle',hours}).profile;
  assert.equal(p.time.idleMinutes,480);
  assert.throws(()=>applyProfileAction(p,state,{type:'idle',hours:.01}),/limite/);
});
test('rótulos e resultado da premium usam moedas editadas', async () => {
  const { rouletteLabel }=await import('../src/profile-engine.js');
  const state=structuredClone(defaults);
  state.roulette.premium.forEach(row=>row.coins/=10);
  const row=state.roulette.premium.find(row=>row.coins>0);
  assert.ok(rouletteLabel(row).includes(new Intl.NumberFormat('pt-BR').format(row.coins)));
  state.roulette.premium.forEach(item=>item.weight=item===row?1:0);
  const result=applyProfileAction(newProfile(state),state,{type:'spin',kind:'premium'},()=>0);
  assert.equal(result.event.outcome,rouletteLabel(row));
  assert.ok(result.event.message.startsWith(rouletteLabel(row)));
});

test('comum grátis ilimitada e premium cobra custo editável', () => {
  const state=structuredClone(defaults);
  assert.equal(state.playground.commonSpinCost,0);
  assert.equal(state.playground.premiumSpinCost,2000);
  state.roulette.common=[{name:'Nada',label:'Teste',weight:1,coins:0,chest:'none'}];
  let p=newProfile(state); p.coins=0;
  for(let i=0;i<12;i++) p=applyProfileAction(p,state,{type:'spin',kind:'common'},()=>0).profile;
  assert.equal(p.coins,0);
  assert.throws(()=>applyProfileAction(p,state,{type:'spin',kind:'premium'}),/insuficientes/);
  state.playground.premiumSpinCost=123;
  state.roulette.premium=[{name:'Nada',label:'Sem sorte',weight:1,coins:0,chest:'none'}];
  p.coins=123;
  const result=applyProfileAction(p,state,{type:'spin',kind:'premium'},()=>0);
  assert.equal(result.profile.coins,0);
  assert.equal(result.event.outcome,'Sem sorte · Sem prêmio');
});
test('backup aceita adicionar e remover prêmios e preserva rótulos e custos', () => {
  const state=migrateState(defaults);
  state.roulette.common.splice(0,2);
  state.roulette.premium.push({name:'Novo prêmio',label:'Bônus de teste',weight:2,coins:45,chest:'normal'});
  state.playground.commonSpinCost=5;
  const result=parseBackup(createBackup(state,newProfile(state)),migrateState(defaults));
  assert.deepEqual(result.state.roulette,state.roulette);
  assert.equal(result.state.playground.commonSpinCost,5);
  state.roulette.common=[];
  assert.throws(()=>parseBackup(createBackup(state,newProfile(state)),migrateState(defaults)));
});
test('migração de regras antigas ajusta custos uma vez e preserva prêmios', () => {
  const old=structuredClone(defaults);
  for(const kind of ['common','premium']) old.roulette[kind].forEach(row=>delete row.label);
  old.playground.commonSpinCost=100; old.playground.premiumSpinCost=1000;
  old.roulette.premium[0].coins=123;
  const migrated=migrateState(old);
  assert.equal(migrated.playground.commonSpinCost,0);
  assert.equal(migrated.playground.premiumSpinCost,2000);
  assert.equal(migrated.roulette.premium[0].coins,123);
  migrated.playground.premiumSpinCost=456;
  assert.equal(migrateState(migrated).playground.premiumSpinCost,456);
});

test('loja migra preços de craft sem vendedor e preserva valores editados no backup', () => {
  const state=structuredClone(defaults);
  state.craft.forEach(item=>delete item.price);
  state.liveDrops.items.forEach(item=>item.seller='MOS.gg');
  const migrated=migrateState(state);
  assert.deepEqual(migrated.craft.map(item=>item.price),[100,150,200,250,600,750,900,1000,2000,3000,3500,4000]);
  assert.ok(migrated.liveDrops.items.every(item=>!Object.hasOwn(item,'seller')));
  migrated.craft[0].price=321;
  assert.equal(parseBackup(createBackup(migrated,newProfile(migrated)),migrateState(defaults)).state.craft[0].price,321);
});
