// Original, deterministic vector artwork for the offline layout examples.
window.TVLayoutArt = (() => {
  'use strict';
  // sky, horizon, sun, far ridge, mid ridge, near ridge, water, foreground
  const palettes = [
    ['#91cfe0','#fff4d4','#fffbd7','#8ab5bd','#4c9190','#317674','#4b9baa','#12485c'],
    ['#f79077','#ffdb95','#fff2b7','#e38965','#ae5754','#6b445b','#e98a68','#2b2c4a'],
    ['#6e9eb9','#ffe6c6','#fff7d5','#8795ac','#556782','#354c6a','#7ca2b6','#1e304b'],
    ['#d6eee0','#fef8da','#fff9d3','#9ac7b7','#70a99b','#417e74','#8dbbb0','#22514e'],
    ['#5451a2','#ffc6a1','#fff2d6','#b87f96','#765985','#433b6b','#9873ae','#24244e'],
    ['#efc494','#ffedd0','#fff6d3','#dfac83','#c47b51','#8c4f3b','#66aba7','#4b363d']
  ];
  let id = 0;
  function view(content) {
    return '<svg viewBox="0 0 800 460" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' + content + '</svg>';
  }
  function gradient(name, start, end) {
    return '<linearGradient id="'+name+'" x2="0" y2="1"><stop stop-color="'+start+'"/><stop offset="1" stop-color="'+end+'"/></linearGradient>';
  }
  function repeat(n, fn) {
    return Array.from({length:n}, (_,i) => fn(i)).join('');
  }
  function random(seed) {
    let n = seed;
    return () => (n = n * 16807 % 2147483647) / 2147483647;
  }
  function landscape(index, night = false) {
    const suffix = ++id, sky = 'sky'+suffix, water = 'lake'+suffix;
    const rand = random(8675 + index*143);
    const scenes = [
      ['#080f30','#8a8cce','#fff9db','#58659d','#394678','#253561','#3e5088','#0a1635'],
      ['#060e22','#4c9eae','#ddffe7','#32728b','#21536e','#103b52','#28647a','#081a2e'],
      ['#170d32','#ce7397','#ffe6c0','#905082','#64365d','#422d57','#874c76','#1c1430']
    ];
    const [top, horizon, sun, far, mid, near, lake, foreground] = night ? scenes[index] : palettes[index];
    const x = [530,335,555,310,510,400][index], y = night ? 135 : 157;
    const trees = (offset, sign) => repeat(29, i => {
      const height = (37+rand()*99)*(1-i/36);
      return '<path transform="translate('+(offset+sign*i*6)+' '+(353+i*2.1)+') scale('+height/100+')" d="M0-100L-11-72L-6-74L-18-51L-10-54L-25-25L-13-28L-28-4L-2-6V20H2V-6L28-4L13-28L25-25L10-54L18-51L6-74L11-72Z"/>';
    });
    const stars = repeat(night ? 260 : 0, i => {
      const cx = rand()*800, cy = rand()*285;
      return i%26 ? '<circle cx="'+cx+'" cy="'+cy+'" r="'+(.25+rand()*.96)+'" opacity="'+(.22+rand()*.78)+'"/>' :
        '<path transform="translate('+cx+' '+cy+')" d="M0-5Q0 0 4 0Q0 0 0 5Q0 0 -4 0Q0 0 0-5"/>';
    });
    const sunDisc = '<g fill="'+sun+'"><circle cx="'+x+'" cy="'+y+'" r="102" opacity=".07"/><circle cx="'+x+'" cy="'+y+'" r="75" opacity=".13"/><circle cx="'+x+'" cy="'+y+'" r="'+(night ? 37 : 59)+'"/></g>';
    const birds = '<g fill="none" stroke="'+foreground+'" stroke-width="3">'+repeat(3, i =>
      '<path transform="translate('+(x-120+35*i)+' '+(y-22+rand()*30)+') scale('+(i+2)/4+')" d="M-15-4Q-6-5 0 1Q5-5 14-4"/>')+'</g>';
    const horizonArt = night ? '<g fill="white">'+stars+'</g>' :
      '<path fill="#ffffff" opacity=".46" d="M10 112Q41 109 88 109Q120 100 158 105Q184 76 235 92Q266 88 290 104Q343 102 371 112M764 171H516Q534 163 581 166Q612 151 635 157Q680 126 719 162Z"/>';
    const reflections = repeat(60, i => {
      const yy = rand()*111;
      return '<path stroke-width="'+(1+rand()*3)+'" stroke-opacity="'+(.24+rand()*.5)+'" d="M'+(x-(rand()-.4)*(130-yy))+' '+(318+yy)+'h'+(rand()*36+2)+'"/>';
    });
    const shift = index%2 ? 'translate(800 0) scale(-1 1)' : '';
    const ridge = '<g transform="'+shift+'"><path fill="'+far+'" d="M0 190L110 243L168 209L215 218L313 124L359 179L374 170L453 238L510 204L626 263L751 172L800 198V328H0Z"/>'+
      '<path fill="'+sun+'" opacity=".61" d="M215 218L313 124L359 179L324 160L341 186L319 178L303 200L302 174L279 187L275 175Z"/>'+
      '<path fill="'+mid+'" d="M0 188L107 233L126 227L196 262L260 240L296 255L338 248L433 283L574 221L609 232L711 201L800 155V328H0Z"/>'+
      '<path fill="'+near+'" d="M0 215L169 272L206 268L269 287L414 315L499 291L519 294L638 263L663 265L800 241V331H0Z"/></g>';
    const beacon = '<g transform="translate(635 295)"><path d="M-58 22L-6-11L32 0L105-15L165-33V22Z" fill="'+near+'"/><path fill="#ffefd6" d="M-15-4H12L8-68H-9Z"/><path fill="#ce543e" d="M-12-23H11L10-41H-11ZM-14-72H14L0-86Z"/><path fill="'+foreground+'" d="M-13-69H13V-64H-13Z"/><path fill="#ffb04b" d="M-7-73V-69H7V-73Z"/></g>';
    const boat = '<g transform="translate(404 354)"><path fill="#fff6df" d="M-5-61V-7H-37ZM-1-76Q14-50 20-7H-1Z"/><path fill="'+foreground+'" d="M-40-3H28L17 4H-31Z"/></g>';
    const left = night || index===2 || index===3;
    return view('<defs>'+gradient(sky,top,horizon)+gradient(water,horizon,lake)+'</defs>'+
      '<path fill="url(#'+sky+')" d="M0 0H800V335H0Z"/>'+horizonArt+sunDisc+(night?'':birds)+ridge+
      (index===0&&!night?beacon:'')+'<path fill="url(#'+water+')" d="M0 316H800V460H0Z"/>'+
      '<g stroke="'+sun+'">'+reflections+'</g><path fill="'+near+'" d="M0 311L240 334L0 349ZM800 310L581 329L800 334Z"/>'+
      (!night && index!==2?boat:'')+'<g fill="'+foreground+'"><path d="M0 330L124 377L254 424L390 460H0ZM800 340L740 367L530 422L474 460H800Z"/>'+
      (left?trees(0,1)+trees(800,-1):'')+'</g>');
  }
  const icons = {
    center:'M16 6a12 12 0 1 1-1 0h1M16 11v6l4 3M13 2h6M26 6l2 2',
    split:'M11 23V8L26 5v15M11 13l15-3M11 23a4 3.5 0 1 1-8 0a4 3.5 0 0 1 8 0M26 20a4 3.5 0 1 1-8 0a4 3.5 0 0 1 8 0',
    grid:'M4 4h9v9H4zM19 4h9v9h-9zM4 19h9v9H4zM19 19h9v9h-9z',
    dashboard:'M21 25H9a6 6 0 0 1 1-12a8 8 0 0 1 15 2a5 5 0 0 1-1 10h-3M8 6V3M4 9L2 7M11 7a4 4 0 0 0-6 4',
    immersive:'M18 3a13 13 0 1 0 11 18A12 12 0 0 1 18 3ZM24 5v8M20 9h8',
    carousel:'M4 7h24v19H4zM5 24l7-8l5 5l5-5l6 6M21 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
    list:'M7 5h18v23H7zM12 3v4M20 3v4M12 14h8M12 19h8M12 24h4',
    back:'M19 7l-9 9l9 9',
    check:'M6 16l7 7l13-14'
  };
  function icon(name) {
    return '<svg aria-hidden="true" viewBox="0 0 32 32" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+icons[name]+'"/></svg>';
  }
  return {landscape,icon};
})();
