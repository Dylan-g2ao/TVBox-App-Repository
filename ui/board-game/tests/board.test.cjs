'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const file=join(__dirname,'../board.js');
const board=require(file);
const {runInNewContext}=require('node:vm');

test('15-line board centers, edge intersections and clicks agree at non-integer scale',()=>{
    assert.equal(typeof board.geometry,'function');
    const view=board.geometry(15);
    const rect={left:23.5,top:18.5,width:480,height:480};
    assert.deepEqual(view.point(7,7),{x:.5,y:.5});
    assert.deepEqual(view.point(0,14),{x:.0625,y:.9375});
    assert.deepEqual(view.pick(rect,263.5,258.5),{x:7,y:7});
    assert.deepEqual(view.pick(rect,60,461),{x:0,y:14});
    assert.deepEqual(view.pick(rect,470,50),{x:14,y:0});
    assert.equal(view.pick(rect,24,25),null);
    assert.equal(view.pick(rect,499,50),null);
    assert.equal(view.pick({...rect,width:0},270,30),null);
    assert.equal(view.label(7,7),'H8');
    assert.equal(view.label(0,14),'A1');
    assert.equal(view.label(14,0),'O15');
    assert.deepEqual(view.stars.map(p=>view.label(p.x,p.y)).sort(),['D12','D4','H8','L12','L4']);
    assert.throws(()=>view.point(15,7),RangeError);
});

test('every supported board has a central star and cannot wrap the cursor through the edge',()=>{
    assert.equal(typeof board.geometry,'function');
    for(const [size,mid,stars] of [[9,4,5],[13,6,5],[15,7,5],[19,9,9]]){
        const grid=board.geometry(size);
        assert.equal(grid.stars.length,stars);
        assert.ok(grid.stars.some(p=>p.x===mid && p.y===mid));
        assert.deepEqual(grid.step({x:0,y:mid},'ArrowLeft'),{x:0,y:mid});
        assert.deepEqual(grid.step({x:mid,y:0},'ArrowUp'),{x:mid,y:0});
        assert.deepEqual(grid.step({x:size-1,y:mid},'ArrowRight'),{x:size-1,y:mid});
        assert.deepEqual(grid.step({x:mid,y:size-1},'ArrowDown'),{x:mid,y:size-1});
        assert.deepEqual(grid.step({x:mid,y:mid},'ArrowDown'),{x:mid,y:mid+1});
    }
    assert.throws(()=>board.geometry(12),RangeError);
});

test('player clocks round down, show elapsed hours, and never run backwards below zero',()=>{
    assert.equal(typeof board.duration,'function');
    assert.equal(board.duration(-1),'00:00');
    assert.equal(board.duration(13999),'00:13');
    assert.equal(board.duration(3599999),'59:59');
    assert.equal(board.duration(3601000),'1:00:01');
});

test('only published palettes can be selected, arbitrary identifiers never become CSS',()=>{
    assert.equal(typeof board.theme,'function');
    const target={dataset:{}};
    for(const name of ['classic-wood','oriental-ink','chinese-classic']){
        board.theme(target,name);
        assert.equal(target.dataset.boardTheme,name);
    }
    board.theme(target,'untrusted palette');
    assert.equal(target.dataset.boardTheme,'classic-wood');
});

test('only known board components are callable, with a separate optional Xiangqi renderer',()=>{
    assert.equal(typeof board.make,'function');
    assert.throws(()=>board.make('constructor'),RangeError);
    assert.throws(()=>board.make('xiangqi-board'),RangeError);
    assert.throws(()=>board.make('grid-board',{size:18}),RangeError);
    assert.throws(()=>board.make('stone',{size:9,x:10,y:3,player:1}),RangeError);
});

test('mount refuses an unavailable rules engine or unknown game variant before replacing content',()=>{
    assert.equal(typeof board.mount,'function');
    assert.throws(()=>board.mount({}),/TVGomoku/);
    globalThis.TVGomoku=require('../gomoku.js');
    try {
        assert.throws(()=>board.mount({}, {mode:'custom'}),RangeError);
        for (const size of [9,12,13,19]) assert.throws(()=>board.mount({}, {size}),RangeError);
    } finally {
        delete globalThis.TVGomoku;
    }
});

// Minimal DOM and virtual clock to test mounting in the offline Node suite.
function mounted(options={}) {
    class Node {
        constructor(tag) {
            this.tag=tag; this.dataset={}; this.children=[];
            this.classList={toggle(){},add(){}};
            this.style={setProperty(){}};
        }
        setAttribute() {}
        addEventListener() {}
        focus() { document.activeElement=this; }
        contains(node) { return this.all().includes(node); }
        remove() {}
        append(...nodes) { this.children.push(...nodes); }
        replaceChildren(...nodes) { this.children=nodes; }
        all() { return [this,...this.children.flatMap(n=>n.all())]; }
        querySelector(selector) {
            return this.all().find(n=>n.tag===selector || '.'+n.className===selector);
        }
        querySelectorAll(selector) {
            assert.equal(selector,'button:not(:disabled)');
            return this.all().filter(n=>n.tag==='button' && !n.disabled);
        }
    }
    const root=new Node('main'), events={};
    const document={
        hidden:false,createElement:tag=>new Node(tag),createDocumentFragment:()=>new Node(),
        addEventListener:(key,fn)=>{events[key]=fn;}, removeEventListener:key=>delete events[key]
    };
    let now=0, tick;
    const ctx={TVGomoku:require('../gomoku.js'),document,performance:{now:()=>now},
        setInterval:fn=>{tick=fn;},clearInterval(){},clearTimeout(){}};
    runInNewContext(readFileSync(file,'utf8'),ctx);
    const controller=ctx.TVBoard.mount(root,options);
    return {root,controller,events,document,press(key,repeat=false){
        events.keydown({target:document.activeElement,key,repeat,preventDefault(){},stopPropagation(){}});
    },advance(ms,hidden=document.hidden){
        now+=ms;
        if (hidden===document.hidden) tick();
        else {document.hidden=hidden;events.visibilitychange();}
    }};
}

test('mount preserves a 16-character catalog title and destroy releases input listeners',()=>{
    const title='闲庭对弈春夏秋冬山川湖海五子棋局';
    const {root,controller,events}=mounted({title});
    assert.equal(root.querySelector('h1').textContent,title);
    assert.equal(root.tvGomoku,controller);
    controller.destroy();
    assert.equal(root.tvGomoku,undefined);
    assert.deepEqual(events,{});
});

test('clocks count play up to hiding and ignore a suspended WebView interval',()=>{
    const game=mounted();
    game.advance(2400,true);
    game.advance(60000,false);
    game.advance(1100);
    assert.equal(game.root.querySelector('time').textContent,'00:03');
});

test('standalone board pages fit the viewport without the default body margin',()=>{
    const css=readFileSync(join(__dirname,'../board.css'),'utf8');
    assert.match(css,/html\[data-tvbox-gomoku\]\s+body\s*\{[^}]*margin:\s*0\b/);
});

test('D-pad only remotes can enter and leave the menu without a Back key or wrapping the cursor',()=>{
    const game=mounted({size:15});
    const grid=game.document.activeElement;
    for(let i=0;i<8;i++) game.press('ArrowRight',i>0);
    assert.equal(game.controller.snapshot().cursor.x,14);
    assert.ok(game.document.activeElement===grid);
    game.press('ArrowRight');
    assert.equal(game.document.activeElement.dataset.gomokuAction,'hint');
    game.press('ArrowLeft');
    assert.ok(game.document.activeElement===grid);
    game.press('ArrowLeft');
    assert.equal(game.controller.snapshot().cursor.x,13);
    game.press('Escape');
    assert.equal(game.document.activeElement.dataset.gomokuAction,'hint');
    game.press('Backspace');
    assert.ok(game.document.activeElement===grid);
});
