// Each example uses the same public runtime as a packaged TV application.
(() => {
  'use strict';
  const ui = TVBoxUI.create(TVBOX_UI_DATA);
  const {icon,landscape} = TVLayoutArt;
  const app = document.querySelector('[data-tv-layout]');
  const params = new URLSearchParams(location.search);
  const demos = [
    ['center','中心聚焦','专注计时','nature',clock],
    ['split','左右分栏','唱片收藏','midnight',album],
    ['grid','卡片网格','客厅工具箱','neon',tools],
    ['dashboard','数据仪表盘','海岸气象','minimal-light',weather],
    ['immersive','全屏沉浸','星野漫游','midnight',sky],
    ['carousel','横向轮播','山海邮局','kids',postcards],
    ['list','信息列表','今日安排','nature',agenda]
  ];
  const selected = demos.find(([id]) => id===params.get('layout'));
  const id = selected ? selected[0] : 'gallery';
  const fromGrid = params.get('from')==='grid' && id!=='gallery' && id!=='grid';
  const parent = fromGrid ? 'grid' : 'gallery';
  const choose = (slug, extra='') => {
    location.href = 'index.html?layout='+slug+extra;
  };
  function node(tag,cls,text) {
    const el = document.createElement(tag);
    if (cls) el.className=cls;
    if (text) el.textContent=text;
    return el;
  }
  function slot(name) {
    const section=node(name==='header'?'header':name==='aside'?'aside':'section');
    section.dataset.tvSlot=name;
    app.append(section);
    return section;
  }
  function button(label, fn, variant='secondary') {
    const b=ui.make('button',{label,variant});
    b.addEventListener('tv-action',fn);
    return b;
  }
  function initial(el) { el.setAttribute('data-tv-initial',''); return el; }
  function picture(markup,cls='picture') {
    const el=node('span',cls);
    // Artwork comes from the bundled vector library only.
    el.innerHTML=markup;
    el.setAttribute('aria-hidden','true');
    return el;
  }
  function alignFocus(items) {
    const preferred=params.get('select');
    initial(items.find(el=>el.dataset.demo===preferred) || items[0]);
  }
  function back() { choose(parent,'&select='+id); }
  function header() {
    const h=slot('header');
    const home=button(fromGrid?'工具箱':'布局图鉴',back);
    home.classList.add('back');
    home.prepend(picture(icon('back')));
    h.append(home,node('h1','tvl-title',selected[2]));
    return h;
  }
  function duration(seconds) {
    return [Math.floor(seconds/60), seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
  }
  document.documentElement.dataset.tvboxLayout=selected?id:'grid';
  document.documentElement.dataset.tvboxUi=selected?selected[3]:'midnight';
  document.body.className=id;
  ui.theme(document.documentElement.dataset.tvboxUi);
  if (selected) {
    app.setAttribute('aria-label',selected[1]+'示例');
    document.title=selected[2]+' · '+selected[1]+' · TVBox UI';
    document.addEventListener('keydown',e=>{
      if (!e.defaultPrevented && !document.querySelector('dialog[open]') &&
          ['Escape','Backspace','BrowserBack','GoBack'].includes(e.key)) {
        e.preventDefault();
        if(!e.repeat) back();
      }
    });
    selected[4]();
  } else gallery();

  function gallery() {
    const h=slot('header'), content=slot('content');
    const brand=node('div','brand');
    brand.append(picture(icon('grid')),node('span','','TVBox UI'));
    h.append(brand,node('h1','tvl-title','电视布局图鉴'));
    const cards=demos.map(([slug,name,label])=>{
      const b=button(name,()=>choose(slug));
      b.classList.add('tile');
      b.dataset.demo=slug;
      const image=picture(thumbnail(slug),'mini');
      const title=node('span','tile-title');
      title.append(picture(icon(slug)),node('strong','',name));
      b.replaceChildren(image,title,node('span','tile-label',label));
      content.append(b);
      return b;
    });
    alignFocus(cards);
    const footer=slot('actions'), library=button('主题与组件  ↗',()=>location.href='../index.html');
    footer.append(node('span','tvl-muted','方向键选择，确认进入，返回键退出示例。'),library);
  }

  function thumbnail(slug) {
    if (slug==='center') return landscape(3)+'<b>25:00</b>';
    if (slug==='split') return '<span>'+landscape(1)+'</span><i></i>';
    if (slug==='grid') return demos.filter(([s])=>s!=='grid').map(([s])=>'<i>'+icon(s)+'</i>').join('');
    if (slug==='dashboard') return '<b>19°</b>'+'<i></i>'.repeat(4);
    if (slug==='immersive') return landscape(0,true);
    if (slug==='carousel') return [0,1,2].map(i=>'<i>'+landscape(i)+'</i>').join('');
    return '<i></i>'.repeat(3);
  }

  function clock() {
    header().append(node('span','tvl-muted','专注模式'));
    const stage=slot('content'), dial=node('div','dial');
    const scene=picture(landscape(3),'vista');
    document.body.prepend(scene);
    const ring=picture('<svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="112"/>'+
      '<circle class="rim" cx="120" cy="120" r="112" pathLength="100" stroke-dasharray="100 100"/></svg>');
    const time=node('strong','tvl-value'), status=node('span','tvl-muted','准备开始');
    const minutes=[25,15,5];
    let index=0, interval=0, end=0, left=minutes[index]*60;
    dial.append(ring,picture(icon('center'),'clock-face'),time,status);
    stage.append(dial);
    const go=initial(button('开始专注',()=>interval?pause():start(),'primary'));
    function update() {
      time.textContent=duration(left);
      ring.querySelector('.rim').style.strokeDashoffset=100-left*100/(minutes[index]*60);
    }
    function pause() {
      clearInterval(interval);
      interval=0;
      go.textContent='继续专注';
      status.textContent='已暂停';
    }
    function start() {
      if(!left) left=minutes[index]*60;
      end=Date.now()+left*1000;
      status.textContent='专注中';
      go.textContent='暂停';
      update();
      interval=setInterval(()=>{
        left=Math.max(0,Math.ceil((end-Date.now())/1000));
        update();
        if(!left) {
          pause();
          go.textContent='再来一次';
          status.textContent='本轮完成';
        }
      },250);
    }
    function reset() {
      pause();
      left=minutes[index]*60;
      go.textContent='开始专注';
      status.textContent='准备开始';
      update();
    }
    const period=button('25 分钟',()=>{
      index=(index+1)%minutes.length;
      period.textContent=minutes[index]+' 分钟';
      reset();
    });
    slot('actions').append(period,go,button('重置',reset));
    update();
  }

  function album() {
    const track=node('span','tvl-muted');
    header().append(track);
    const content=slot('content'), panel=slot('aside');
    const cover=node('div','cover'), title=node('h2','tvl-title'), genre=node('span','tvl-muted');
    const meter=node('div','meter'), row=node('div','row');
    content.append(node('div','vinyl'),cover);
    panel.append(node('div','kicker','原声小辑'),title,genre,meter,row);
    // A short local melody starts on an explicit press. No media request.
    const songs=[
      ['潮汐和弦','海风与黄昏',1,[60,64,67,72,69,67,64,62,57,60,64,67,64,60,62,55]],
      ['云上栈道','山谷与晨雾',2,[57,60,64,69,67,60,62,64,57,60,65,69,72,69,67,64]],
      ['林间小径','树影与清泉',3,[62,66,69,74,69,67,66,64,59,62,66,71,69,66,62,57]]
    ];
    let index=0, tick=0, timer=0, context;
    const play=initial(button('播放',toggle,'primary'));
    row.append(button('上一首',()=>switchTo(-1)),play,button('下一首',()=>switchTo(1)));
    function draw() {
      const [name,description,scene]=songs[index];
      cover.replaceChildren(picture(landscape(scene)),node('span','',name));
      title.textContent=name;
      track.textContent='0'+(index+1)+' / 03';
      genre.textContent=description+' · 电子琴';
      progress();
    }
    function progress() {
      meter.replaceChildren(ui.make('progress',{label:duration(Math.floor(tick/2))+' / 00:32',value:Math.round(100*tick/64)}));
    }
    function note() {
      if(tick>=64) { stop(); tick=0; progress(); return; }
      const osc=context.createOscillator(), gain=context.createGain();
      osc.frequency.value=440*2**((songs[index][3][tick%16]-69)/12);
      const t=context.currentTime;
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.055,t+.03);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.49);
      osc.connect(gain).connect(context.destination);
      osc.start(t);
      osc.stop(t+.5);
      tick++;
      progress();
    }
    function stop() {
      clearInterval(timer);
      timer=0;
      play.textContent='播放';
    }
    function toggle() {
      if(timer) return stop();
      if(!window.AudioContext && !window.webkitAudioContext) {
        genre.textContent='设备不支持音频播放';
        return;
      }
      context ||= new (window.AudioContext||window.webkitAudioContext)();
      if(context.state==='suspended') context.resume();
      if(tick>=64) tick=0;
      play.textContent='暂停';
      note();
      timer=setInterval(note,500);
    }
    function switchTo(step) {
      stop();
      index=(index+step+songs.length)%songs.length;
      tick=0;
      draw();
    }
    draw();
  }

  function tools() {
    header().append(node('span','tvl-muted','选择应用'));
    const content=slot('content');
    alignFocus(demos.filter(([slug])=>slug!=='grid').map(([slug,_,label])=>{
      const b=button(label,()=>choose(slug,'&from=grid'));
      b.classList.add('tool');
      b.dataset.demo=slug;
      b.prepend(picture(icon(slug)));
      content.append(b);
      return b;
    }));
  }

  function weather() {
    const h=header(), content=slot('content');
    const tabs=ui.make('navigation',{items:['清晨','午后','傍晚']});
    initial(tabs.querySelector('button'));
    tabs.addEventListener('tv-action',e=>show(e.detail.value));
    h.append(tabs);
    const forecasts=[
      [0,'19°','晴间多云','68%','东北风','3 级','良好','24 km','适中'],
      [3,'26°','晴朗','53%','东南风','2 级','优','31 km','较强'],
      [1,'22°','晚霞','62%','南风','2 级','优','27 km','较弱']
    ];
    function show(i) {
      const [scene,temp,sky,humidity,wind,level,air,sight,uv]=forecasts[i];
      const major=node('article','major');
      major.append(picture(landscape(scene)),node('h2','','青岛 · 示例预报'),node('strong','tvl-value',temp),node('span','condition',sky));
      const cards=[['相对湿度',humidity,'沿海地区'],['风向',wind,level],['能见度',sight,'空气质量 '+air],['紫外线',uv,'户外指数']];
      content.replaceChildren(major,...cards.map(([tag,title,description])=>ui.make('card',{tag,title,description})));
    }
    show(0);
  }

  function sky() {
    header().append(node('span','sky-tag','夜空画廊'));
    const viewport=slot('content'), caption=node('div','sky-caption');
    const title=node('h2',''), note=node('p','');
    caption.append(title,note);
    const scenes=[['月升山谷','松林的尽头，湖水收留了月光。'],['青蓝极夜','远山静立在薄荷色的夜幕下。'],['落霞余晖','最后一缕霞光溶入星海。']];
    let i=0;
    function draw() {
      title.textContent=scenes[i][0];
      note.textContent=scenes[i][1];
      viewport.replaceChildren(picture(landscape(i,true),'night'),caption);
    }
    const hide=button('隐藏文字',()=>{
      caption.hidden=!caption.hidden;
      hide.textContent=caption.hidden?'显示文字':'隐藏文字';
    });
    slot('actions').append(initial(button('下一幅',()=>{ i=(i+1)%scenes.length; draw(); },'primary')),hide);
    draw();
  }

  function postcards() {
    const count=node('span','tvl-muted','已收藏 0 张');
    header().append(count);
    const content=slot('content');
    const cards=[
      ['白塔海岸','乘着晨风，沿着海岸线走到灯塔尽头。'],
      ['橘色海湾','天边还留着夕阳的颜色，帆船正要靠岸。'],
      ['雪峰倒影','一场细雪过后，湖水像一面新磨的镜子。'],
      ['松林清晨','穿过松针间的晨雾，在湖边深呼吸。'],
      ['暮色归舟','最后一班渡船，载着紫色的云回家。'],
      ['金色山岭','秋天的第一束光，从山脊上漫过来。']
    ];
    const saved=new Set();
    cards.forEach(([name,message],i)=>{
      const b=button(name,()=>{
        const dialog=ui.make('dialog',{title:name,message,cancelLabel:'返回',confirmLabel:saved.has(i)?'取消收藏':'收藏'});
        dialog.addEventListener('tv-action',e=>{
          if(e.detail.action==='confirm') {
            if(saved.has(i)) saved.delete(i); else saved.add(i);
            b.setAttribute('aria-pressed',String(saved.has(i)));
            count.textContent='已收藏 '+saved.size+' 张';
          }
          dialog.remove();
          b.focus();
        },{once:true});
        document.body.append(dialog);
        dialog.showModal();
      });
      if(!i) initial(b);
      b.classList.add('postcard');
      b.setAttribute('aria-pressed','false');
      b.replaceChildren(picture(landscape(i)),node('span','serial','0'+(i+1)+' / 06'),node('strong','',name));
      content.append(b);
    });
    slot('actions').append(node('span','tvl-muted','左右浏览，确认查看明信片。'));
  }

  function agenda() {
    const stats=node('span','tvl-muted');
    header().append(stats);
    const content=slot('content');
    const tasks=[
      ['07:30','晨间慢跑'],['09:00','整理书架'],['10:30','阅读半小时'],['12:00','午餐与休息'],
      ['14:30','练习吉他'],['17:00','公园散步'],['19:30','家庭电影之夜'],['21:00','记录今日心情']
    ];
    const buttons=tasks.map(([time,title],i)=>{
      const b=ui.make('list-item',{title,description:''});
      b.prepend(node('time','',time));
      b.setAttribute('aria-pressed',String(i===0));
      b.lastElementChild.remove();
      b.append(picture(icon('check'),'checkmark'));
      b.addEventListener('tv-action',()=>{
        b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));
        recount();
      });
      content.append(b);
      return b;
    });
    function recount() {
      stats.textContent='完成 '+buttons.filter(b=>b.getAttribute('aria-pressed')==='true').length+' / '+tasks.length;
    }
    recount();
    initial(buttons[1]);
    slot('actions').append(node('span','tvl-muted','上下浏览，确认切换完成状态。'));
  }
})();
