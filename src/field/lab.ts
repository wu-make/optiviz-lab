import './lab.css';
import { Colony, distance, type Point } from './colony';
import { Evolution, phases } from './evolution';
import { Pond } from './pond';
import { Anneal } from './anneal';
import { Renderer, type Experiment } from './renderer';
import { tone } from './illustration';
import { ant, moth, koi } from './animals';
import { CanvasVideoRecorder } from '../core/mediaExporter';

const q = new URLSearchParams(location.search);
const labs = ['ants', 'moths', 'fish', 'heat'];
let lab = Math.max(0, labs.indexOf(q.get('lab') ?? 'ants'));
let en = q.get('lang') === 'en';
const t = (zh: string, english: string) => en ? english : zh;
const $ = (id: string) => document.getElementById(id)!;
const paths: Record<string, string> = {
  ants: 'M9 4 6 1m9 3 3-3 M9 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M10 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M8 18a4 5 0 1 0 8 0a4 5 0 1 0-8 0 M10 10 5 8 3 4m11 6 5-2 2-4M10 12H5l-3 2m12-2h5l3 2M9 14l-4 2-2 5m12-7 4 2 2 5',
  moths: 'M12 11C7 2 1 1 2 7q0 5 5 6-6 5-1 7 4 1 6-7 2 8 6 7 5-2-1-7 5-1 5-6 1-6-10 4Zm0 0-2-7m2 7 2-7',
  fish: 'M6 12Q13 1 22 12 13 23 6 12L2 7v10l4-5Zm8-5-3-3-2 5m8 2v.1',
  heat: 'M12 2q4 5 2 10l4-5q7 12-6 15Q0 20 6 9l2 4q0-6 4-11Z M12 22q-5-3 0-8 5 5 0 8Z',
  play: 'M6 4 20 12 6 20Z', pause: 'M8 5v14M16 5v14', step: 'M5 5 15 12 5 19ZM19 5v14',
  reset: 'M3 4v6h6 M3 10a9 9 0 1 1 2 8', link: 'M5 19 19 5M6 5h13v13',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM8 13a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  rec: 'M2 5h13v14H2ZM15 10l7-4v12l-7-4', eye: 'M2 12q10-15 20 0-10 15-20 0ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  plus:'M12 4v16M4 12h16', stone:'M2 15 7 5l9-2 6 11-3 6H5ZM7 5l7 7 8 2m-8-2-9 8',
  slider:'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7ZM13 14h4v6h-4Z',
  clock:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l4 2',
  info:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5m0-9v.3',
  expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
};
const icon = (key: string) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
const names = () => [t('蚁群觅食','Ant trails'), t('遗传与伪装','Evolution'), t('鱼群觅食','Schooling'), t('模拟退火','Annealing')];
const titles = () => [t('蚂蚁怎样找到食物？','How do ants find food?'), t('谁能躲过鸟的眼睛？','Which moths escape the bird?'),
  t('一条鱼发现食物，其他鱼怎么知道？','How does a school find food?'), t('降温怎样改变粒子排列？','How does cooling change order?')];
const links = ['tsp-2d&algo=aco&tspMap=double-bridge', 'landscape-3d&algo=ga&ga4beat=1', 'landscape-3d&algo=afsa', 'landscape-3d&algo=sa'];
const seed = Math.min(99999, Math.max(1, Math.floor(Number(q.get('seed')) || 42)));
let speed = 1, running = q.get('paused') !== '1', frame = 0, tool = 0, sim: Experiment, render: Renderer;
let last = 0, debt = 0, dirty = true, toastTimer = 0;
const recorder = new CanvasVideoRecorder();
const root = $('app');
root.className = 'ready field';
const btn = (id: string, label: string, glyph: string, title = label) => `<button id="${id}" title="${title}" aria-label="${title}">${icon(glyph)}${label}</button>`;
function message(str: string) {
  $('toast').textContent = str;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => $('toast').textContent = '', 2600);
}
function reset() {
  const prev = sim;
  sim = new [Colony, Evolution, Pond, Anneal][lab](seed);
  if (sim instanceof Colony && prev instanceof Colony) { sim.sensitivity = prev.sensitivity; sim.halfLife = prev.halfLife; }
  if (sim instanceof Evolution && prev instanceof Evolution) { sim.mutation = prev.mutation; sim.pressure = prev.pressure; sim.pale = prev.pale; }
  if (sim instanceof Pond && prev instanceof Pond) { sim.sight = prev.sight; sim.crowd = prev.crowd; }
  if (sim instanceof Anneal && prev instanceof Anneal) sim.cooling = prev.cooling;
  debt = frame = tool = 0;
  dirty = true;
}
function action(text: string, id: string, fn: () => void) {
  const b = document.createElement('button'); b.textContent = text; b.id = id;
  b.onclick = () => { fn(); controls(); refresh(); dirty = true; };
  $('special').append(b);
}
function slider(label: string, id: string, value: number, min: number, max: number, step: number, unit: string, fn: (v: number) => void) {
  const el = document.createElement('label');
  el.innerHTML = `<span>${label}<output>${value}${unit}</output></span><input type="range" id="${id}" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${value}">`;
  const input = el.querySelector('input')!;
  input.oninput = () => {
    fn(+input.value);
    el.querySelector('output')!.textContent = input.value + unit;
    input.style.setProperty('--value', (Number(input.value) - min) * 100 / (max - min) + '%');
    dirty = true;
  };
  input.style.setProperty('--value', (value - min) * 100 / (max - min) + '%');
  $('sliders').append(el);
}
function controls() {
  $('special').replaceChildren(); $('sliders').replaceChildren();
  const s = sim;
  let options: [string,string][] = [];
  if (s instanceof Colony) {
    options = [['plus',t('放方糖','Add sugar')],['stone',t('放石头','Block path')],['eye',t('跟踪蚂蚁','Track ant')]];
    slider(t('信息素敏感度','Scent sensitivity'),'sensitivity',s.sensitivity,0,3,0.05,'',v => s.sensitivity = v);
    slider(t('信息素半衰期','Scent half-life'),'lifetime',s.halfLife,1,24,1,' s',v => s.halfLife = v);
    action(render.scent ? t('隐藏气味','Hide trails') : t('显示气味','Show trails'),'scent',() => render.scent = !render.scent);
    action(t('擦除气味','Erase trails'),'erase',() => s.clearTrails());
    if (s.stone) action(t('移开石头','Lift rock'),'lift',() => s.stone = undefined);
  } else if (s instanceof Evolution) {
    slider(t('捕食对比敏感度','Contrast sensitivity'),'pressure',s.pressure,0,100,5,'%',v => s.pressure = v);
    slider(t('每个位点的突变率','Mutation per locus'),'mutation',s.mutation,0,25,1,'%',v => s.mutation = v);
    action(s.pale ? t('换成深色树皮','Darken bark') : t('换成浅色树皮','Lighten bark'),'bark',() => { s.pale = !s.pale; render.prepare(s); });
    action(t('下一代','Next generation'),'generation',() => {
      running = false; const g = s.generation;
      while (s.generation === g || s.phase === 'hatch') advance();
    });
  } else if (s instanceof Pond) {
    options = [['plus',t('撒鱼食','Feed')],['eye',t('跟踪锦鲤','Track koi')]];
    slider(t('感知半径','Sight radius'),'sight',s.sight,40,300,5,'',v => s.sight = v);
    slider(t('拥挤阈值','Crowding threshold'),'crowd',s.crowd,1,10,1,'',v => s.crowd = v);
    action(render.scent ? t('隐藏视野','Hide vision') : t('显示视野','Show vision'),'vision',() => render.scent = !render.scent);
  } else {
    slider(t('每秒降温系数','Cooling rate'),'cooling',s.cooling,0,0.55,0.01,'',v => s.cooling = v);
    action(t('重新加热','Reheat'),'reheat',() => { s.temperature = 1.65; s.uphill = s.acceptedUp = 0; });
    action(t('快速淬火','Quench'),'quench',() => { s.temperature = 0.012; s.uphill = s.acceptedUp = 0; });
  }
  $('tools').innerHTML = options.map(([glyph,label],i) => btn('tool' + i,label,glyph)).join('');
  options.forEach((_,i) => {
    $('tool' + i).classList.toggle('chosen', tool === i);
    $('tool' + i).onclick = () => { tool = i; controls(); };
  });
  $('hint').textContent = [
    [t('点击空地投放方糖，薄荷色线条表示返巢留下的气味。','Click open ground to add sugar. Mint trails are laid on the way home.'),
      t('点击气味路径放置石头，观察工蚁怎样绕行。','Place a rock across a trail and watch for a detour.'),
      t('点击一只蚂蚁，虚线显示它记住的路线。','Pick an ant. Its remembered route is dashed.')][tool],
    t('点击蛾子查看遗传信息，换树皮后比较几代的平均翅色。','Select a moth. Switch the bark and compare later generations.'),
    tool ? t('点击锦鲤查看它能感知的范围。','Select a koi to inspect its field of view.') : t('点击池面撒鱼食。圆圈内是所选鱼的感知范围。','Click to feed. The circle shows the selected fish’s sensory range.'),
    t('连线表示接近平衡间距的粒子。暂停后单步检查一次试移。','Links mark near-equilibrium spacing. Pause to examine the last trial move.')
  ][lab];
}
function touch(p: Point) {
  const closest = (arr: Point[]) => arr.reduce((k, v, i) => distance(v, p) < distance(arr[k], p) ? i : k, 0);
  if (sim instanceof Colony) {
    if (tool === 2) {
      const index = closest(sim.ants);
      render.focus = index === render.focus ? -1 : index;
    }
    else if (!(tool === 0 ? sim.addFood(p) : sim.placeStone(p))) message(t('这里太挤了，请选一块空地。','Choose an open patch of ground.'));
    else controls();
  } else if (sim instanceof Evolution) {
    if (sim.phase !== 'breed') sim.focus = sim.moths.indexOf(sim.survivors[closest(sim.survivors)]);
  } else if (sim instanceof Pond) {
    if (tool === 0) sim.feed(p); else sim.focus = closest(sim.fish);
  }
  refresh(); dirty = true;
}
function mount() {
  last = 0;
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  document.title = names()[lab] + ' · OptiViz Lab';
  root.innerHTML = `<header><div class="bar">
    <div class="logo"><svg viewBox="0 0 32 32"><path d="M3 25Q5 9 28 4Q28 26 11 26M4 29L22 10M11 22L10 14M15 18L23 19"/></svg>OptiViz<span>Lab</span></div>
    <nav>${names().map((n, i) => `<button data-lab="${i}" aria-pressed="${lab === i}">${icon(labs[i])}${n}</button>`).join('')}</nav>
    <div class="switch"><a href="?stage=landscape-3d&lang=${en?'en':'zh'}">${t('算法工作台','Workbench')} ${icon('link')}</a><button id="lang">${en?'中文':'EN'}</button></div>
  </div></header>
  <main><div class="heading"><div class="title"><span class="num">0${lab + 1} / ${['ACO','GA','AFSA','SA'][lab]}</span><h1>${titles()[lab]}</h1></div>
    <div class="utilities">${btn('photo',t('截图','Snapshot'),'camera')}${btn('video',t('录制 5 秒','Record 5 s'),'rec')}</div>
  </div>
  <div class="desk"><section id="stage">
    <div class="scene"><canvas id="world" aria-label="${titles()[lab]}"></canvas>
    <div id="tools"></div><div id="toast" role="status"></div>
    ${btn('expand','','expand',t('全屏','Fullscreen'))}</div>
    <div class="transport">
    ${btn('play','','pause',t('暂停','Pause'))}${btn('step','','step',t('单步','Step'))}${btn('reset','','reset',t('重置','Reset'))}
    <span class="time"></span><div class="speeds">${[0.5,1,2,4].map(v => `<button data-speed="${v}">${v}×</button>`).join('')}</div>
    </div>
    <div class="hint">${icon('info')}<span id="hint"></span></div>
  </section>
  <aside><section class="instrument">
    <h2><i></i>${t('现场观察','Observations')}<small id="status"></small></h2>
    <div id="stats"></div>
    <div class="inspection"><canvas id="lens" width="156" height="144"></canvas><div><b id="detail"></b><div id="sub"></div></div></div>
    <div id="genes"></div><p id="note"></p>
  </section>
  <section class="settings"><h2>${icon('slider')}${t('实验条件','Conditions')}</h2><div id="sliders"></div><div id="special"></div></section>
  <a class="more" href="?stage=${links[lab]}&lang=${en?'en':'zh'}&seed=${seed}">${[t('对照实验 · 蚁群双桥','Compare · Double bridge'),t('对照实验 · 实数编码遗传算法','Compare · Real-coded GA'),t('对照实验 · 人工鱼群算法','Compare · Artificial fish swarm'),t('对照实验 · 函数退火寻优','Compare · Annealing on terrain')][lab]} ${icon('link')}</a>
  </aside></div></main>`;
  const canvas = $('world') as HTMLCanvasElement;
  const old = render;
  render = new Renderer(canvas); render.en = en;
  if (old && old.en !== en) { render.scent = old.scent; render.focus = old.focus; }
  render.prepare(sim);
  document.querySelectorAll<HTMLButtonElement>('[data-lab]').forEach(b => b.onclick = () => {
    if (recorder.isRecording()) return message(t('录制完成后即可切换场景。','Switch scenes after recording ends.'));
    if (lab === +b.dataset.lab!) return;
    lab = +b.dataset.lab!; running = true; reset(); syncURL(); mount();
  });
  $('lang').onclick = () => { if (!recorder.isRecording()) { en = !en; syncURL(); mount(); } };
  $('play').onclick = () => { running = !running; refresh(); dirty = true; };
  $('step').onclick = () => {
    running = false;
    const n = sim instanceof Evolution ? 6 : sim instanceof Anneal ? 1 : 5;
    for (let i = 0; i < n; i++) advance();
    refresh(); dirty = true;
  };
  $('reset').onclick = () => { reset(); render.focus = -1; render.prepare(sim); controls(); refresh(); };
  $('expand').onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('stage').requestFullscreen(); }
    catch { message(t('此浏览器不支持全屏','Fullscreen unavailable')); }
  };
  $('photo').onclick = () => {
    render.draw(sim);
    const a = document.createElement('a'); a.href = canvas.toDataURL(); a.download = `optiviz-${labs[lab]}-${frame}.png`; a.click();
  };
  $('video').onclick = () => {
    if (recorder.isRecording()) return;
    const b = $('video'); const initial = b.innerHTML;
    if (!recorder.start(canvas, 5, `optiviz-${labs[lab]}.webm`, n => b.textContent = '●  ' + n + ' s',
      () => b.innerHTML = initial)) message(t('此浏览器不支持 WebM 录制','WebM recording unavailable'));
    else { running = true; dirty = true; }
  };
  canvas.onclick = e => {
    const box = canvas.getBoundingClientRect();
    touch({ x: (e.clientX - box.left) / box.width * 1000, y: (e.clientY - box.top) / box.height * 600 });
  };
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(b => b.onclick = () => {
    speed = +b.dataset.speed!; dirty = true;
  });
  controls(); refresh(); dirty = true;
}
function syncURL() {
  const url = new URL(location.href);
  url.searchParams.set('lab', labs[lab]); url.searchParams.set('lang', en ? 'en' : 'zh');
  url.searchParams.delete('paused');
  if (location.protocol !== 'file:') history.replaceState(null,'',url);
}
function refresh() {
  const s = sim, c = ($('lens') as HTMLCanvasElement).getContext('2d')!;
  c.clearRect(0, 0, 156, 144); c.save(); c.translate(78, 72);
  const status = running ? t('运行中','Live') : t('已暂停','Paused');
  $('status').textContent = status;
  root.classList.toggle('paused', !running);
  const play = $('play'), label = running ? t('暂停','Pause') : t('播放','Play');
  if (play.title !== label || !play.textContent) {
    play.innerHTML = icon(running ? 'pause' : 'play') + label;
    play.title = label; play.setAttribute('aria-label', label);
  }
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(b => b.classList.toggle('chosen', speed === +b.dataset.speed!));
  const pad = (v: number) => String(Math.floor(v)).padStart(2,'0');
  document.querySelector('.time')!.textContent = pad(frame / 1800) + ':' + pad((frame / 30) % 60);
  let labels: string[], values: (number|string)[], detail: string, sub: string, note: string, genes = '';
  if (s instanceof Colony) {
    const loads = s.ants.filter(a => a.load);
    labels = [t('已运回','Delivered'),t('搬运中','Carrying'),t('剩余方糖','On ground')];
    values = [s.delivered, loads.length, s.food.reduce((n, f) => n + f.stock,0)];
    const a = s.ants[render.focus] ?? loads[0] ?? s.ants[0];
    c.rotate(-0.55); c.scale(3.9, 3.9); ant(c, a.stride, a.load);
    const mode = { scout: t('探索','Exploring'), smell: t('闻到食物','Sensing food'), carry: t('负重返巢','Returning with food'),
      follow: t('跟随气味','Following scent'), detour: t('绕开路障','Detouring'), home: t('空载回巢','Returning empty') }[a.mode];
    detail = `#${s.ants.indexOf(a) + 1}  ·  ${mode}`;
    sub = t(`记住 ${a.memory.length - 1} 段路，已搬 ${a.trips} 粒`, `${a.memory.length - 1} links in memory · ${a.trips} deliveries`);
    const picked = a.options?.find(o => o.to === a.next);
    if (render.focus >= 0 && picked) {
      const pct = (100 * picked.probability).toFixed(1);
      genes = `<small>${t(`上个路口有 ${a.options!.length} 个方向。圆点越大，选中的概率越高。黄绿色标记是它的实际选择，概率为 ${pct}%。`, `${a.options!.length} directions at the last junction. Larger dots mean higher odds. The chosen direction is lime (${pct}%).`)}</small>`;
    }
    note = !s.food.length ? t('地上的方糖已取完。旧气味会逐渐消散，可以在新位置放糖。','The last sugar has been picked up. Place more as old trails fade.') :
      s.stone ? t(`路障覆盖的气味已被清除。遇阻的工蚁尝试接回自己的旧路线，已绕行 ${s.reroutes} 次。`, `The rock erased covered trails. Carriers have repaired their return routes ${s.reroutes} times.`) :
      !s.trails.size ? t('工蚁从巢口出发，只有靠近方糖才能闻到它。找到糖后，它会沿记住的路返回。','Scouts can smell sugar only nearby. A successful ant retraces its own route.') :
      t('带糖回巢的蚂蚁沿路留下信息素。路口的气味越浓，下一只蚂蚁越可能沿这条路走。','Loaded ants lay scent on the way home. Stronger trails attract more scouts at each junction.');
  } else if (s instanceof Evolution) {
    const m = s.current, f = m.family;
    c.scale(1.72,1.72); moth(c, m.genes);
    labels = [t('代数','Generation'), t('存活','Alive'),t('平均亮度','Paleness')];
    values = [s.generation,s.survivors.length + '/24', Math.round(s.meanShade * 100) + '%'];
    const name = [t('停栖','Settling'),t('捕食','Predation'),t('选择','Selection'),t('繁殖','Breeding'),t('新一代','New brood')][phases.indexOf(s.phase)];
    detail = `#${m.id}  ·  ${name}` + (m.eaten ? t(' · 已被捕食',' · Eaten') : '');
    sub = t(`翅色 ${Math.round(m.shade * 100)}% · 斑点 ${m.spots} · 条纹 ${m.band}`, `Pale ${Math.round(m.shade * 100)}% · ${m.spots} spots · ${m.band} bars`);
    const row = (id: number, g: string, role: number) => `<div class="row"><span>#${id}</span>${[...g].map((b,i) => {
      const source = !f ? 'base' : i < f.cut ? 'left' : 'right';
      const cls = role === 2 && f?.flips.includes(i) ? 'flip' : role === 2 || (role === 0) === (source === 'left') ? source : '';
      return `<i class="${cls}">${b}</i>`;
    }).join('')}</div>`;
    genes = (f ? row(f.a.id,f.a.genes,0) + row(f.b.id,f.b.genes,1) : '') + row(m.id,m.genes,2) +
      `<small>${f ? t(`交叉点 ${f.cut}  ·  粉色标出突变（${f.flips.length} 位）`, `Cut ${f.cut} · ${f.flips.length} mutations in pink`) : t('前 6 位决定翅色，随后 4 位和 2 位控制斑点与条纹。','Six bits for tone, four for spots, two for bands.')}</small>`;
    if (s.history.length > 1) {
      const swatches = s.history.slice(-8);
      genes += `<div class="swatches"><span>${t('历代翅色','Generations')}</span>${swatches.map((v,i) => `<span style="background:${tone(v)};color:${v > .51 ? '#131d19' : '#fff'}" title="${Math.round(v*100)}%">${s.generation-swatches.length+1+i}</span>`).join('')}</div>`;
    }
    note = t('亮度越高，翅色越浅。', 'Higher means paler. ') + (s.phase === 'breed' || s.phase === 'hatch' ?
      t('子代从两只幸存亲代各继承一段基因，随后各位独立突变。','Each child inherits a segment from each survivor. Each bit can then flip independently.') :
      t('翅色和花纹越显眼，被鸟发现的概率越高。每代 15 只幸存者参与配对。','Stronger contrast increases capture risk. Only 15 survivors can breed.'));
  } else if (s instanceof Pond) {
    const f = s.fish[s.focus]; c.scale(2.25,2.25); c.rotate(-0.42); koi(c, f.phase, s.focus);
    labels = [t('鱼群','Koi'),t('已吃掉','Eaten'),t('剩余饲料','Food left')];
    values = [s.fish.length, s.supplied - s.flakes.length, s.flakes.length];
    detail = '#' + (s.focus+1) + '  ·  ' + {wander:t('游动','Roaming'),school:t('聚群','Schooling'),follow:t('跟随','Following'),avoid:t('避让','Avoiding'),forage:t('觅食','Feeding')}[f.mode];
    sub = t(`视野内 ${f.neighbours} 个同伴 · 已吃 ${f.food} 粒`, `${f.neighbours} neighbours · ${f.food} eaten`);
    note = t('每条鱼只能感知附近的饲料和同伴。它会跟随食物更丰富的邻鱼，过于拥挤时则分散。','Koi sense nearby food and neighbours. They follow better-fed patches, but separate when crowded.');
  } else {
    const m = s.last;
    c.fillStyle = m.accepted ? '#215947' : '#773b38';
    c.beginPath(); c.arc(0,0,60,0,Math.PI*2); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.fillText(Math.round(m.chance * 100) + '%',0,10);
    labels = [t('温度 T','Temp. T'),t('势能','Energy'),t('升能接受率','Uphill rate')];
    values = [s.temperature.toFixed(3),s.energy.toFixed(1),s.uphill ? (s.acceptedUp * 100 / s.uphill).toFixed(1)+'%' : '—'];
    detail = s.moves ? `#${m.i+1} · ${m.accepted ? t('接受移动','Accepted') : t('拒绝移动','Rejected')}` : t('等待试移','Ready');
    sub = `ΔE ${m.delta.toFixed(3)} · u ${m.roll.toFixed(3)}`;
    note = t('按粒子间距计算势能。升能时，随机数 u 小于接受概率 exp(−ΔE/T) 才移动。冷却后越难跳出局部结构。','Pair distances determine energy. Uphill moves require u < exp(−ΔE/T). Cooling locks in local structures.');
  }
  c.restore();
  $('detail').textContent = detail; $('sub').textContent = sub; $('note').textContent = note;
  if ($('genes').innerHTML !== genes) $('genes').innerHTML = genes;
  $('stats').innerHTML = labels.map((n,i) => `<div><strong>${values[i]}</strong><span>${n}</span></div>`).join('');
}
function advance() { sim.tick(1/30); frame++; }
function loop(time: number) {
  if (running && !document.hidden) debt += Math.min(0.15, (time - (last || time)) / 1000) * speed;
  last = time;
  let moved = false, update = false;
  while (debt >= 1 / 30 && running) {
    advance(); debt -= 1 / 30; moved = true;
    if (frame % 4 === 0) update = true;
  }
  if (moved || dirty) render.draw(sim);
  if (update || dirty) refresh();
  dirty = false;
  requestAnimationFrame(loop);
}
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement)) {
    e.preventDefault(); $('play').click();
  }
});
reset(); mount(); requestAnimationFrame(loop);
