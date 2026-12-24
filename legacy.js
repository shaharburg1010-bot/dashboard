// Ported from the Claude-artifact dashboard by tools/port_legacy.py — UI code unchanged except where marked.

(function(){
  var STATE = window.__DASH__.initialState();

  function fmt(n){
    var neg = n < 0; n = Math.abs(Math.round(n));
    var s = n.toLocaleString('en-US');
    return (neg ? '-' : '') + s + ' ₪';
  }
  function fmtUsd(n){
    var neg = n < 0; n = Math.abs(Math.round(n));
    return (neg?'-':'') + '$' + n.toLocaleString('en-US');
  }
  // Four-channel model (13.10.2026): short / medium / long / real estate.
  // Totals are computed live from the components, so the daily and monthly
  // agents (which keep writing the same fields as before) flow straight in.
  function securitiesIls(f){
    var sm = f.shortMedium, ib = sm.ibkr || {};
    // Cash in the account is not counted (Shahar, 23.11.2026): only the securities themselves.
    return (sm.bank ? sm.bank.securities : 0) + (ib.totalIls||0);
  }
  // Since-purchase totals: cost is backed out of each holding's current value
  // and its gainPct (costBasis-based), so it stays right as daily prices move.
  // Today: dailyIls is the shekel move of the papers that traded today, dailyPct is that move over the
  // whole portfolio's value at the start of the day (dayMove in prices.js, Shahar 11.12.2026).
  function gainAgg(items, valKey){
    var val=0, cost=0;
    (items||[]).forEach(function(x){
      var v = x[valKey]||0; val += v;
      cost += v - (CT().gainIls(v, x.costIls, x.gainPct) || 0);
    });
    var day = window.__DASH__.dayMove((items||[]).map(function(x){ return {v:x[valKey]||0, changePct:x.changePct}; }));
    return {value:val, cost:cost, gain:val-cost, gainPct: cost? (val/cost-1)*100 : null, dailyIls: day.ils, dailyPct: day.pct};
  }
  // The daily change of a paper, only when it belongs to today in Israel (changeDate from prices.js).
  // At 00:00 Israel time every paper goes back to "—" until its own market trades again.
  function dayChg(x){
    var D = window.__DASH__;
    return (x && x.changePct!=null && D.isTodayChange && D.isTodayChange(x.changeDate)) ? x.changePct : null;
  }
  function todayOnly(list){
    return (list||[]).map(function(x){ var y = {}; for(var k in x){ y[k] = x[k]; } y.changePct = dayChg(x); return y; });
  }
  function gainLineHTML(g){
    if(g.gainPct==null) return '';
    var up = g.gain>=0;
    return '<div class="fin-tile-nolive" style="margin-top:2px;">'+(up?'רווח':'הפסד')+' מאז קנייה: <b class="num" style="color:var(--'+(up?'ok':'critical')+');">'+(up?'+':'')+fmt(g.gain)+'</b> (עלות ~'+fmt(g.cost)+')</div>';
  }
  function shortTotal(f){ return (f.shortTerm && f.shortTerm.total) || 0; }
  // Ranges as Shahar defines them (16.11.2026): short = money-market fund and Israeli bonds,
  // medium = every security held at the bank, long = the funds listed in finance.longFunds (content.js).
  function CT(){ return window.__DASH__.content; }
  function mediumTotal(f){ return securitiesIls(f); }
  function longTotal(f){ return CT().longTotal(f); }
  // Exact shekel amount with sign, shown small above a percent (like the bank's summary)
  function amtHTML(n){
    if(n == null || isNaN(n)) return '<div class="fb-sec-amt flat">—</div>';
    var r = Math.round(n);
    return '<div class="fb-sec-amt '+(r>0?'up':(r<0?'down':'flat'))+'" dir="ltr">'+(r>0?'+':(r<0?'−':''))+'₪'+Math.abs(r).toLocaleString('en-US')+'</div>';
  }
  function signedK(n){
    if(n == null || isNaN(n)) return '<span class="fb-pct flat">—</span>';
    return '<span class="fb-pct '+(n>0.5?'up':(n<-0.5?'down':'flat'))+'" dir="ltr">'+(n>0?'+':'')+fmtK(n)+'</span>';
  }
  function investmentsTotal(f){
    return shortTotal(f) + mediumTotal(f) + longTotal(f);
  }
  function fmtPrice(h){
    var c = dayChg(h);
    if(h.price==null || c==null){ return 'אין מחיר זמין כרגע'; }
    var chgClass = c>=0?'up':'down';
    var chgSign = c>=0?'+':'';
    return 'מחיר: $'+h.price.toFixed(2)+' <span class="chg '+chgClass+'">('+chgSign+c.toFixed(2)+'%)</span>';
  }

  /* ---------- FINANCE TILES (Phase 2 redesign) ---------- */
  var FIN_TILE_COLORS = {
    menorahGemel: 'var(--cat-blue)',
    pension: 'var(--cat-teal)',
    bank: 'var(--cat-olive)',
    analystGemel: 'var(--cat-violet)',
    studyFund: 'var(--cat-orange)'
  };

  function changeArrowHTML(changePct){
    if(changePct==null) return '<span class="fin-tile-change flat">— אין נתון יומי</span>';
    var cls = changePct>=0 ? 'up' : 'down';
    var arrow = changePct>=0 ? '▲' : '▼';
    var sign = changePct>=0 ? '+' : '';
    return '<span class="fin-tile-change '+cls+'">'+arrow+' '+sign+changePct.toFixed(2)+'%</span>';
  }

  function finTileBadge(color, label){
    return '<span class="fin-tile-badge" style="border:1px solid '+color+';color:'+color+';"><span class="dot" style="background:'+color+';"></span>'+esc(label)+'</span>';
  }

  function finSubRow(label, pct, value, color){
    return '<div class="fin-tile-sub-row"><div class="sr-top"><span>'+esc(label)+'</span><span class="v">'+pct+'% · '+fmt(value)+'</span></div>'
         + '<div class="bar-track"><div class="bar-fill" style="width:'+pct+'%;background:'+color+';"></div></div></div>';
  }

  function tileBank(b){
    var color = FIN_TILE_COLORS.bank;
    var html = '<div class="fin-tile">';
    html += '<div class="fin-tile-top">'+finTileBadge(color,'טווח בינוני')+'</div>';
    var bg = gainAgg(todayOnly(b.securitiesBreakdown), 'value');
    html += '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;"><div><div class="fin-tile-title">ניירות ערך בישראל — אוצר החייל</div><div class="fin-tile-value num">'+fmt(b.securities)+'</div>'+gainLineHTML(bg)+'</div>'+finReturnBlockHTML(bg.gainPct, bg.dailyPct)+'</div>';
    html += '<div class="fin-ibkr-holdings">';
    b.securitiesBreakdown.forEach(function(x){
      html += '<div class="fin-holding-row">';
      html += '<div class="fin-holding-top"><span class="nm">'+esc(x.label)+'</span>'+finReturnBlockHTML(x.gainPct, dayChg(x))+'</div>';
      html += '<div class="bar-track"><div class="bar-fill" style="width:'+x.pct+'%;background:'+color+';"></div></div>';
      html += '<div class="fin-holding-vals"><span>'+x.pct.toFixed(2)+'% מהתיק · '+fmt(x.value)+'</span><span>'+(x.price!=null?('₪'+x.price.toFixed(2)):'אין מחיר זמין')+'</span></div>';
      if(x.units!=null){ html += '<div class="fin-holding-vals"><span>'+x.units.toFixed(2)+' יח׳</span><span></span></div>'; }
      html += '</div>';
    });
    html += '</div>';
    html += '<div class="fin-tile-meta">'
          + '<div class="fin-tile-meta-row"><span>מוחזק</span><span class="v">בחשבון ניירות הערך בבנק</span></div>'
          + (b.pricesAsOf?('<div class="fin-tile-meta-row"><span>מחירים (NAV) נכון ל</span><span class="v">'+esc(b.pricesAsOf)+'</span></div>'):'')
          + (b.unitsAsOf?('<div class="fin-tile-meta-row"><span>כמויות/תשואה סונכרנו ב</span><span class="v">'+esc(b.unitsAsOf)+'</span></div>'):'')
          + '</div>';
    html += '</div>';
    return html;
  }

  function tileIbkr(ibkr){
    var color = 'var(--accent)';
    var ig = gainAgg(todayOnly(ibkr.holdings), 'valueIls');
    var html = '<div class="fin-tile">';
    html += '<div class="fin-tile-top">'+finTileBadge(color,'טווח בינוני')+'</div>';
    html += '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;"><div><div class="fin-tile-title">ניירות ערך בחו״ל — אוצר החייל</div><div class="fin-tile-value num">'+fmt(ibkr.totalIls)+' <span style="font-size:14px;color:var(--text-muted);">· '+fmtUsd(ibkr.totalUsd)+'</span></div>'+gainLineHTML(ig)+'</div>'+finReturnBlockHTML(ig.gainPct, ig.dailyPct)+'</div>';
    html += '<div class="fin-ibkr-holdings">';
    ibkr.holdings.forEach(function(h){
      html += '<div class="fin-holding-row">';
      html += '<div class="fin-holding-top"><span class="nm"><b style="color:var(--text);font-family:\'Heebo\',sans-serif;">'+esc(h.ticker)+'</b> — '+esc(h.name)+'</span>'+finReturnBlockHTML(h.gainPct, dayChg(h))+'</div>';
      html += '<div class="bar-track"><div class="bar-fill" style="width:'+h.pct+'%;background:'+color+';"></div></div>';
      html += '<div class="fin-holding-vals"><span>'+h.pct.toFixed(2)+'% מהתיק · '+fmt(h.valueIls)+'</span><span>'+(h.price!=null?('$'+h.price.toFixed(2)):'אין מחיר זמין')+'</span></div>';
      if(h.shares!=null){ html += '<div class="fin-holding-vals"><span>'+(Math.round(h.shares*100)/100)+' יח׳</span><span></span></div>'; }
      html += '</div>';
    });
    html += '</div>';
    html += '<div class="fin-tile-meta">'
          + '<div class="fin-tile-meta-row"><span>מוחזק</span><span class="v">בחשבון ניירות הערך בבנק (חו״ל)</span></div>'
          + '<div class="fin-tile-meta-row"><span>מחירים נכון ל</span><span class="v">'+esc(ibkr.pricesAsOf)+'</span></div>'
          + '<div class="fin-tile-meta-row"><span>שער דולר-שקל</span><span class="v">'+ibkr.fxUsdIls+' (מ-'+esc(ibkr.fxAsOf)+')</span></div>'
          + (ibkr.cashUsd?('<div class="fin-tile-meta-row"><span>'+esc(ibkr.cashNote||'מזומן')+'</span><span class="v">'+fmtUsd(ibkr.cashUsd)+'</span></div>'):'')
          + '</div>';
    html += '</div>';
    return html;
  }

  /* ---------- INSURANCE TILES ---------- */
  function insPremiumBadgeText(p){
    if(p.premiumAnnual != null){
      return fmt(p.premiumAnnual)+' לשנה (≈'+fmt(p.monthlyEquivalent)+' לחודש)';
    }
    return fmt(p.monthlyEquivalent)+' לחודש';
  }

  function tileInsurance(p){
    var html = '<div class="fin-tile">';
    html += '<div class="fin-tile-top">'+finTileBadge(p.domainColor, p.domain)+'<span class="fin-tile-nolive">'+esc(insPremiumBadgeText(p))+'</span></div>';
    html += '<div><div class="fin-tile-title">'+esc(p.company)+' — '+esc(p.title)+'</div>';
    if(p.coverage){
      html += '<div class="fin-tile-value num">'+fmt(p.coverage)+' <span style="font-size:12px;color:var(--text-muted);font-family:\'Assistant\',sans-serif;">סכום ביטוח</span></div>';
    }
    html += '</div>';
    if(p.coverages && p.coverages.length){
      html += '<div class="ins-cov-list">';
      p.coverages.forEach(function(c){
        html += '<div class="ins-cov-row"><span>'+esc(c.label)+'</span><span class="v">'+(c.premium?fmt(c.premium)+' לחודש':'ללא תוספת')+'</span></div>';
      });
      html += '</div>';
    }
    if(p.note){ html += '<div class="fin-tile-nolive">'+esc(p.note)+'</div>'; }
    html += '<div class="fin-tile-meta">'
          + '<div class="fin-tile-meta-row"><span>מספר פוליסה</span><span class="v">'+esc(p.policyNumber)+'</span></div>'
          + '<div class="fin-tile-meta-row"><span>תקופת ביטוח</span><span class="v">'+esc(p.period)+'</span></div>'
          + '</div>';
    html += '</div>';
    return html;
  }

  function insurancePanelHTML(ins){
    var html = '<div class="panel"><div class="panel-head"><h2>ביטוחים</h2><span class="badge">'+ins.policies.length+' פוליסות</span></div>';
    html += '<div class="fin-hero"><div class="n num">'+fmt(ins.totalMonthly)+' <span style="font-size:14px;color:var(--text-muted);font-family:\'Assistant\',sans-serif;">לחודש (משוער)</span></div>';
    html += '<div class="l">כ-'+fmt(ins.totalAnnual)+' בשנה, בכל הענפים (דירה, בריאות, חיים ואבדן כושר עבודה) · נכון ל-'+esc(ins.asOf)+' · '+esc(ins.source)+'</div></div>';
    html += '</div>';
    html += '<div class="fin-grid">';
    ins.policies.forEach(function(p){ html += tileInsurance(p); });
    html += '</div>';
    return html;
  }

  // Return display for each holding: "since purchase" (gainPct) shown large,
  // bold and colored with an arrow; "daily" (changePct) shown the same way
  // but smaller and less prominent, stacked beneath it.
  function finReturnBlockHTML(gainPct, changePct){
    var sinceHtml = gainPct != null
      ? '<div class="fin-return-row"><span class="rlabel">מאז קנייה</span><span class="fin-return-since '+(gainPct>=0?'up':'down')+'">'+(gainPct>=0?'▲':'▼')+' '+(gainPct>=0?'+':'')+gainPct.toFixed(2)+'%</span></div>'
      : '<div class="fin-return-row"><span class="fin-return-since flat">אין נתון תשואה</span></div>';
    var dailyHtml = changePct != null
      ? '<div class="fin-return-row"><span class="rlabel">יומי</span><span class="fin-return-daily '+(changePct>=0?'up':'down')+'">'+(changePct>=0?'▲':'▼')+' '+(changePct>=0?'+':'')+changePct.toFixed(2)+'%</span></div>'
      : '<div class="fin-return-row"><span class="fin-return-daily flat">אין נתון יומי</span></div>';
    return '<div class="fin-return-block">'+sinceHtml+dailyHtml+'</div>';
  }
  function esc(s){
    return String(s).replace(/[&<>"]/g, function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});
  }
  function parseHeDate(s){
    if(!s) return null;
    var parts = String(s).split('.');
    if(parts.length !== 3) return null;
    var d = parseInt(parts[0],10), m = parseInt(parts[1],10), y = parseInt(parts[2],10);
    if(!d || !m || !y) return null;
    return new Date(y, m-1, d);
  }
  // Every page starts with the app bar (☰ + "דשבורד אישי"); the ☰ opens a side menu with all pages
  // (Shahar, 20.11.2026). render() adds it, so pages no longer need their own back link.
  function backLink(){ return ''; }
  // Screens of one subject share a menu entry and are switched with tabs at the top (Shahar, 23.12.2026).
  // [name, icon, colour, [[hash, tab name], ...]]
  function navGroups(){
    var pr = window.__DASH__.content.propertyInfo(STATE);
    return [
      ['ראשי', 'grid', 'a-tasks', [['#home','']]], ['משימות', 'tasks', 'a-tasks', [['#tasks','']]],
      ['כסף', 'money', 'a-tasks', [['#finance','פיננסים'],['#debts','חובות']].concat(pr ? [['#property',pr.name]] : [])],
      ['גוף', 'sport', 'a-body', [['#diet','תזונה'],['#sports','כושר']]],
      ['גיחות', 'fly', 'a-fly', [['#sorties','']]],
      // The home he lives in and the apartment he rents out are two subjects, never one group (Shahar, 23.12.2026).
      ['אישי', 'person', 'a-att', [['#plants','בית'],['#leisure','פנאי'],['#documents','מסמכים']]]
    ];
  }
  function appBarHTML(hash){
    var cur = (!hash || hash === '#') ? '#home' : hash, groups = navGroups(), tabs = '';
    var isOn = function(g){ return g[3].some(function(p){ return p[0]===cur; }); };
    var page = function(p, cls){ return '<a class="'+cls+(p[0]===cur?' on':'')+'" href="'+p[0]+'"'+(p[0]===cur?' aria-current="page"':'')+'>'+esc(p[1])+'</a>'; };
    groups.forEach(function(g){
      if(isOn(g) && g[3].length > 1) tabs = '<nav class="sub-tabs" aria-label="'+esc(g[0])+'">'+g[3].map(function(p){ return page(p, ''); }).join('')+'</nav>';
    });
    // The side menu: every subject is the same row, with or without pages under it (Shahar, 23.12.2026).
    var links = groups.map(function(g){
      return '<div class="nav-group '+g[2]+(isOn(g)?' on':'')+'"><a class="nav-link" href="'+g[3][0][0]+'"'+(isOn(g) && g[3].length < 2 ? ' aria-current="page"' : '')+'><span class="nav-ic">'+hIcon(g[1],19)+'</span>'+esc(g[0])+'</a>'
        + (g[3].length > 1 ? '<div class="nav-subs">'+g[3].map(function(p){ return page(p, 'nav-sub'); }).join('')+'</div>' : '')+'</div>'; }).join('');
    var bar = groups.map(function(g){ return '<a class="appbar-tab'+(isOn(g)?' on':'')+'" href="'+g[3][0][0]+'"'+(isOn(g)?' aria-current="page"':'')+'>'+esc(g[0])+'</a>'; }).join('');
    return '<div class="appbar"><button type="button" class="appbar-menu" id="navOpen" aria-label="פתח תפריט" aria-expanded="false"><span></span><span></span><span></span></button>'
      + '<a class="appbar-title" href="#home">דשבורד אישי</a>'
      // Computer (wide screen): the pages as tabs in the bar instead of the ☰ menu (Shahar, 23.11.2026).
      + '<nav class="appbar-tabs" aria-label="דפים">'+bar+'</nav></div>'
      + '<div class="nav-scrim" id="navScrim"></div>'
      + '<nav class="nav-drawer" id="navDrawer" aria-label="דפים"><div class="nav-drawer-head">דשבורד אישי</div>'+links+'</nav>'+tabs;
  }
  function setNavOpen(open){
    document.documentElement.classList.toggle('nav-open', !!open);
    var b = document.getElementById('navOpen'); if(b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function bindNav(){
    var b = document.getElementById('navOpen'), sc = document.getElementById('navScrim'), dr = document.getElementById('navDrawer');
    if(b) b.addEventListener('click', function(){ setNavOpen(!document.documentElement.classList.contains('nav-open')); });
    if(sc) sc.addEventListener('click', function(){ setNavOpen(false); });
    if(dr) dr.addEventListener('click', function(e){ if(e.target.closest('a')) setNavOpen(false); });
  }
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') setNavOpen(false); });
  // Months elapsed since a "MM/YYYY" purchase date, used to keep the real-estate
  // cumulative negative cash flow current on every page load without needing a
  // republish just for the passage of time.
  function reMonthsSincePurchase(dateStr){
    var parts = String(dateStr||'').split('/');
    if(parts.length!==2) return 0;
    var m = parseInt(parts[0],10), y = parseInt(parts[1],10);
    if(!m || !y) return 0;
    var now = new Date();
    var months = (now.getFullYear()-y)*12 + (now.getMonth()+1 - m);
    return months > 0 ? months : 0;
  }

  /* ---------- CALENDAR LINKING ---------- */
  // Note: "8. צוות מנת"ח" is deliberately excluded — classified calendar,
  // never queried or offered here.
  // Calendar list now lives in the data file (STATE.calendars), not in public code.

  function formatCalEvent(ev){
    if(!ev) return '';
    var s = ev.start || {}, e = ev.end || {};
    var days = ['יום א׳','יום ב׳','יום ג׳','יום ד׳','יום ה׳','יום ו׳','שבת'];
    if(s.dateTime){
      var sd = new Date(s.dateTime), ed = e.dateTime ? new Date(e.dateTime) : null;
      var dateLabel = sd.toLocaleDateString('he-IL', {day:'numeric', month:'numeric'});
      var t1 = sd.toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit'});
      var t2 = ed ? ed.toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit'}) : '';
      return days[sd.getDay()]+' '+dateLabel+' · '+t1+(t2?'–'+t2:'');
    } else if(s.date){
      var sd2 = new Date(s.date);
      var dateLabel2 = sd2.toLocaleDateString('he-IL', {day:'numeric', month:'numeric', timeZone:'UTC'});
      return days[sd2.getUTCDay()]+' '+dateLabel2+' (כל היום)';
    }
    return '';
  }

  var mcpNs = null, mcpTried = false;
  function getMcp(){
    if(mcpTried) return Promise.resolve(mcpNs);
    mcpTried = true;
    return claude.use('mcp').then(function(ns){ mcpNs = ns; return ns; }).catch(function(){ mcpNs = null; return null; });
  }

  var calWatchUnsubs = [];
  function clearCalWatches(){
    calWatchUnsubs.forEach(function(u){ try{ u(); }catch(e){} });
    calWatchUnsubs = [];
  }
  function bindCalWatches(){
    clearCalWatches();
    if(currentRoute() !== '#tasks' && currentRoute() !== '#property') return;
    var linked = STATE.tasks.filter(function(t){ return t.cal && t.cal.calendarId && t.cal.eventId; });
    if(linked.length === 0) return;
    getMcp().then(function(mcp){
      if(!mcp) return;
      linked.forEach(function(t){
        var unsub = mcp.watchTool('Google Calendar', 'get_event', {calendarId: t.cal.calendarId, eventId: t.cal.eventId}, function(ev){
          var chipEl = document.querySelector('[data-calchip="'+t.id+'"]');
          if(!chipEl) return;
          var textEl = chipEl.querySelector('[data-caltext]');
          if(!textEl) return;
          if(ev.type === 'data'){
            var payload = ev.result.payload || {};
            textEl.textContent = formatCalEvent(payload) || (payload.summary || '');
            chipEl.classList.remove('stale');
          } else {
            var code = ev.error && ev.error.code;
            if(code==='needs_reauth' || code==='server_not_connected' || code==='blocked_by_policy' || code==='approval_required' || code==='not_in_manifest'){
              textEl.textContent = 'צריך להתחבר מחדש ליומן';
            }
            chipEl.classList.add('stale');
          }
        }, {refetchInterval: 300000});
        calWatchUnsubs.push(unsub);
      });
    });
  }

  /* ---------- HOME ---------- */
  function homeTasksCard(state){
    var urgent = state.tasks.filter(function(t){return t.urgent;});
    var html = '<a class="home-card" href="#tasks"><div class="hc-head"><h2>משימות</h2><span class="arrow">‹</span></div><div class="hc-body">';
    if(urgent.length===0){
      html += '<div class="hc-empty">אין משימות מסומנות כדחופות כרגע — סמן ⭑ בדף המלא כדי שיופיעו כאן.</div>';
    } else {
      urgent.slice(0,5).forEach(function(t){
        html += '<div class="hc-task-row"><span>'+esc(t.text)+'</span><span class="badge-urgent">דחוף</span></div>';
      });
    }
    html += '<div class="hc-task-row" style="margin-top:8px;color:var(--text-muted);font-size:12px;">סה״כ '+state.tasks.length+' משימות פתוחות</div>';
    html += '</div></a>';
    return html;
  }

  function homeFinanceCard(state){
    var f = state.finance;
    var html = '<a class="home-card hc-hero" href="#finance"><div class="hc-head"><h2>השווי שלך</h2><span class="arrow">‹</span></div><div class="hc-body">';
    html += '<div class="hc-fin-hero"><div class="hc-fin-total num">'+fmt(investmentsTotal(f))+'</div><div class="hc-fin-total-label">סה״כ בהשקעות — קצר, בינוני וארוך</div></div>';
    html += '<div class="hc-fin-split">';
    html += '<div class="hc-fin-split-item"><span class="l">טווח קצר</span><span class="v num">'+fmt(shortTotal(f))+'</span></div>';
    html += '<div class="hc-fin-split-item"><span class="l">טווח בינוני</span><span class="v num">'+fmt(mediumTotal(f))+'</span></div>';
    html += '<div class="hc-fin-split-item"><span class="l">טווח ארוך</span><span class="v num">'+fmt(longTotal(f))+'</span></div>';
    html += '</div>';
    html += '</div></a>';
    return html;
  }

  function uniquePeople(list){
    var seen = {}, out = [];
    list.forEach(function(d){
      if(!seen[d.person]){ seen[d.person] = true; out.push(d.person); }
    });
    return out;
  }

  function sumDebtAmount(list){ return window.__DASH__.content.debtSums(list).ils; }
  // The sum in shekels, and next to it debts written in dollars or euros (they are not converted).
  function debtSumText(list){
    var s = window.__DASH__.content.debtSums(list), more = [];
    if(s.usd) more.push('$' + s.usd.toLocaleString('en-US'));
    if(s.eur) more.push('€' + s.eur.toLocaleString('en-US'));
    return (s.ils || !more.length ? [fmt(s.ils)] : []).concat(more).join(' + ');
  }

  function homeDebtsCard(state){
    var owes = state.debts.filter(function(d){return d.direction==='owes';});
    var owed = state.debts.filter(function(d){return d.direction==='owed';});
    var owesTotal = sumDebtAmount(owes);
    var owedTotal = sumDebtAmount(owed);
    var html = '<a class="home-card" href="#debts"><div class="hc-head"><h2>חובות והלוואות</h2><span class="arrow">‹</span></div><div class="hc-body">';
    html += '<div class="hc-debt-row"><span>שחר חייב</span><span class="v num">'+fmt(owesTotal)+'</span></div>';
    html += '<div class="hc-debt-row"><span>חייבים לשחר</span><span class="v num">'+fmt(owedTotal)+'</span></div>';
    html += '</div></a>';
    return html;
  }

  function homeSportsCard(state){
    var html = '<a class="home-card" href="#sports"><div class="hc-head"><h2>ספורט ואימונים</h2><span class="arrow">‹</span></div><div class="hc-body">';
    html += homeSportsMiniHTML(state);
    html += '</div></a>';
    return html;
  }

  function homeLeisureCard(state){
    var lz = state.leisure || {books:[],movies:[],travel:[],learning:[],cooking:[]};
    var html = '<a class="home-card" href="#leisure"><div class="hc-head"><h2>פנאי</h2><span class="arrow">‹</span></div><div class="hc-body">';
    html += '<div class="hc-task-row"><span>ספרים לקריאה</span><span class="v" style="font-family:\'Heebo\',sans-serif;">'+(lz.books||[]).length+'</span></div>';
    html += '<div class="hc-task-row"><span>סרטים</span><span class="v" style="font-family:\'Heebo\',sans-serif;">'+(lz.movies||[]).length+'</span></div>';
    html += '<div class="hc-task-row"><span>רעיונות לטיולים</span><span class="v" style="font-family:\'Heebo\',sans-serif;">'+(lz.travel||[]).length+'</span></div>';
    html += '<div class="hc-task-row"><span>נושאים ללמידה</span><span class="v" style="font-family:\'Heebo\',sans-serif;">'+(lz.learning||[]).length+'</span></div>';
    html += '<div class="hc-task-row"><span>מתכונים לבישול</span><span class="v" style="font-family:\'Heebo\',sans-serif;">'+(lz.cooking||[]).length+'</span></div>';
    html += '</div></a>';
    return html;
  }

  var HICON = {
    tasks:'<path d="M4 12l5 5L20 6"/>',
    money:'<path d="M4 19V11M10 19V5M16 19v-6M21 19H3"/>',
    sport:'<path d="M6 9v6M18 9v6M3 11v2M21 11v2M6 12h12"/>',
    fly:'<path d="M21 4L3 11l6 3 3 6z"/>',
    leisure:'<path d="M4 5h7v14H4zM13 5h7v14h-7z"/>',
    plant:'<path d="M12 21v-9M12 12c0-5 3-8 8-8 0 5-3 8-8 8zM12 15c0-4-3-6-7-6 0 4 3 6 7 6z"/>',
    home:'<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
    key:'<path d="M12 14a4 4 0 1 1-1.2-2.8L20 4M16.5 6.8l2.7 2.7"/>',
    bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    chev:'<path d="M15 6l-6 6 6 6"/>',
    cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    star:'<path d="M3 19l6-11 4 6 2-3 6 8z"/>',
    people:'<circle cx="9" cy="8.5" r="3.5"/><path d="M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 5.5a3.2 3.2 0 010 6M18 14.8c2 .8 3 2.6 3 5.2"/>',
    book:'<path d="M12 6.500C10 5 7 4.500 4 5v14c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500v14"/>',
    grid:'<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    person:'<circle cx="12" cy="8" r="4"/><path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/>',
    doc:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'
  };
  function hIcon(name, size){
    var s = size || 18;
    return '<svg class="h-ic" width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+HICON[name]+'</svg>';
  }
  // Home page (23.12.2026): one named, coloured area per subject; nothing appears in two areas.
  /* One design for every page (Shahar, 23.12.2026): a coloured area per subject, white boxes inside, like the home page.
     What is big or rare is folded, "+ ..." opens an add form, and "עריכה" shows the drag handles and the ✕ marks.
     These maps are screen only and never saved. */
  var OPEN_FOLDS = {}, EDITING = {};
  function addFold(title, inner){ return '<details class="add-fold"><summary>+ '+title+'</summary>'+inner+'</details>'; }
  function editBtn(key){ return '<button type="button" class="edit-toggle" data-editkey="'+esc(key)+'">'+(EDITING[key] ? 'סיום עריכה' : 'עריכה')+'</button>'; }
  function foldAttr(key){ return ' data-fold="'+esc(key)+'"'; }
  function editCls(key){ return EDITING[key] ? ' editing' : ''; }
  var PAGE_TINT = {'#tasks':'a-tasks','#finance':'a-tasks','#debts':'a-tasks','#property':'a-tasks','#diet':'a-body','#sports':'a-body','#sorties':'a-fly','#plants':'a-body','#leisure':'a-att','#documents':'a-docs'};
  // Runs after a page is drawn: opens and closes the folded areas.
  function bindFolds(root){
    root.querySelectorAll('[data-fold]').forEach(function(el){
      var key = el.getAttribute('data-fold'), head = el.firstElementChild;
      if(!head) return;
      head.classList.add('fold-head'); head.setAttribute('role', 'button'); head.tabIndex = 0;
      var show = function(){ el.classList.toggle('open', !!OPEN_FOLDS[key]); head.setAttribute('aria-expanded', OPEN_FOLDS[key] ? 'true' : 'false'); };
      var flip = function(e){
        if(e.target !== head && e.target.closest('button,a,input,select,[contenteditable],.leisure-sec-drag,.drag-hint')) return;
        if(e.type === 'keydown'){ if(e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); }
        OPEN_FOLDS[key] = !OPEN_FOLDS[key]; show();
      };
      head.addEventListener('click', flip); head.addEventListener('keydown', flip);
      show();
    });
    root.querySelectorAll('.edit-toggle').forEach(function(b){
      b.addEventListener('click', function(){ var k = b.getAttribute('data-editkey'); EDITING[k] = !EDITING[k]; render(); });
    });
  }
  function hArea(cls, icon, title, href, more, body){
    var tag = href ? 'a' : 'div';
    return '<section class="h-area '+cls+'"><'+tag+' class="h-area-head"'+(href ? ' href="'+href+'"' : '')+(/^https:/.test(href) ? ' target="_blank" rel="noopener"' : '')+'><span class="h-area-ic">'+hIcon(icon,19)+'</span><h2>'+title+'</h2>'
      + (more ? '<span class="h-area-more num">'+more+' ‹</span>' : '')+'</'+tag+'>'+body+'</section>';
  }
  // The first `n` rows; the rest are folded under "עוד".
  function hMore(rows, n){
    return rows.slice(0, n).join('') + (rows.length > n ? '<details class="h-att-more"><summary>עוד '+(rows.length-n)+'</summary>'+rows.slice(n).join('')+'</details>' : '');
  }
  function hTile(href, label, value, lines, cls){
    return '<a class="h-tile'+(cls ? ' '+cls : '')+'" href="'+href+'"><span class="l">'+label+'</span><b class="num">'+value+'</b>'
      + lines.map(function(x){ return '<span class="u num">'+x+'</span>'; }).join('')+'</a>';
  }
  function hBar(label, n, goal){
    var pct = goal ? Math.min(100, Math.round(n/goal*100)) : 0;
    return '<span class="h-bar"><span>'+label+'</span><span class="h-bar-track"><i style="width:'+pct+'%"></i></span><b class="num" dir="ltr">'+n+(goal ? '/'+goal : '')+'</b></span>';
  }

  function homeHTML(state){
    var now = new Date();
    var dateStr = now.toLocaleDateString('he-IL', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
    var hour = now.getHours();
    var hello = hour < 12 ? 'בוקר טוב, שחר' : (hour < 18 ? 'צהריים טובים, שחר' : 'ערב טוב, שחר');
    var shortDate = now.toLocaleDateString('he-IL', {weekday:'long', day:'numeric', month:'numeric'});
    var html = '<header class="home-top"><span class="hello">'+hello+'</span><span class="home-date" title="'+esc(dateStr)+'">'+esc(shortDate)+'</span></header>';
    html += '<div class="h-areas h-home">';

    var C = window.__DASH__.content, iso = todayIsoDate();
    var ag = C.homeAgenda(state, iso, ('0'+hour).slice(-2)+':'+('0'+now.getMinutes()).slice(-2)) || {today:[], tomorrow:[], next:[], birthdays:[]};

    // 1. Today: the calendar by the hour, then the tasks that are urgent or due (today, tomorrow or late)
    var nowT = C.tasksNow(state.tasks, iso, 1);
    html += hArea('a-tasks', 'cal', 'היום', 'https://calendar.google.com/calendar/r/day', 'ליומן',
      (ag.staleSince ? '<p class="h-line">היומן כאן מעודכן ל-'+C.dueLabel(ag.staleSince, iso)+'</p>' : '')
      + (ag.today.length ? '<div class="h-box h-evs">'+ag.today.map(function(e){
          return '<div class="h-ev'+(e.over ? ' is-over' : '')+'"><b class="num">'+(e.time || 'כל היום')+'</b><span>'+esc(e.title)+(e.note ? '<small>'+esc(e.note)+'</small>' : '')+'</span></div>'; }).join('')+'</div>' : '')
      + '<div class="h-box">'+nowT.map(function(t){ var d = C.dueLabel(t.due, iso); return '<div class="h-task h-todo"><button type="button" data-action="homedone" data-task="'+t.id+'" aria-label="בוצע: '+esc(t.text)+'"><i aria-hidden="true"></i></button><a href="#tasks"><span>'+esc(t.text)+'</span>'+(d ? '<em class="num'+(t.due < iso ? ' is-late' : '')+'">'+d+'</em>' : '')+'</a></div>'; }).join('')
      + '<a class="h-task h-all" href="#tasks"><span>'+(nowT.length ? 'כל המשימות' : 'אין משימות להיום')+'</span><em class="num">'+tasksHere(state).length+' ‹</em></a></div>'
      + (ag.tomorrow.length ? '<p class="h-line"><b>מחר:</b> '+esc(ag.tomorrow.join(' · '))+'</p>' : ''));

    // 2. Only when something is close: a document, insurance, renewal or apartment date, plants to water
    var att = C.attentionItems(state, iso, pltApi().dueToday(pltApi().plantList(state), pltLog(state), iso).length);
    if(att.length){
      var attRow = function(x){
        return '<div class="h-att"><a href="'+x.href+'"><span>'+esc(x.title)+(x.note ? '<small>'+esc(x.note)+'</small>' : '')+'</span><em>'+C.inDays(x.days)+'</em></a>'
          + (x.key==='plants' ? '' : '<button type="button" class="att-done" data-action="attdone" data-key="'+esc(x.key)+'" data-date="'+x.date+'" aria-label="סמן כטופל">✓</button>')+'</div>'; };
      html += hArea('a-att', 'bell', 'כדאי לטפל', '', '', '<div class="h-box">'+hMore(att.map(attRow), 3)+'</div>');
    }

    // 3. What is ahead: the nearest trip as a card, the rest as lines
    var waitRow = function(x){
      return '<div class="h-task"><span>'+esc(x.title)+'<small>'+C.dueLabel(x.date, iso)+(x.open && x.open.length ? ' · לסגור: '+esc(x.open.join(', ')) : '')+'</small></span><em class="num">'+C.inDays(x.days)+'</em></div>'; };
    if(ag.trip || ag.next.length){
      var tr = ag.trip;
      html += hArea('a-wait', 'star', 'מה מחכה לי', '', '',
        (tr ? '<div class="h-trip"><svg viewBox="0 0 340 110" preserveAspectRatio="none" aria-hidden="true"><path d="M0 110L70 35l35 38 55-68 62 74 38-34 80 65z"/></svg>'
          + '<b class="num">'+(tr.days===1 ? 'מחר' : tr.days+'<small>ימים</small>')+'</b><span class="t">'+esc(tr.title)+'</span><span class="d num">'+C.dueLabel(tr.date, iso)+(tr.last !== tr.date ? ' עד '+C.dueLabel(tr.last, iso) : '')+'</span>'
          + (tr.done.length || tr.open.length ? '<span class="h-chips">'+tr.done.map(function(x){ return '<i>'+esc(x)+' ✓</i>'; }).join('')+tr.open.map(function(x){ return '<i class="o">לסגור '+esc(x)+'</i>'; }).join('')+'</span>' : '')+'</div>' : '')
        + (ag.next.length ? '<div class="h-box">'+hMore(ag.next.map(waitRow), 3)+'</div>' : ''));
    }

    // 4. People: the next birthdays
    if(ag.birthdays.length) html += hArea('a-ppl', 'people', 'אנשים', '', '', '<div class="h-box">'+hMore(ag.birthdays.map(function(b){
      return '<div class="h-task"><span>'+esc(b.title)+'</span><em class="num">'+C.inDays(b.days)+'</em></div>'; }), 3)+'</div>');

    // 5. The morning brief
    if(ag.brief) html += hArea('a-learn', 'book', 'ללמוד', '', '', '<a class="h-box h-task" href="'+esc(ag.brief.url)+'" target="_blank" rel="noopener"><span>'+esc(ag.brief.title)+'<small>הבריף של '+(ag.brief.date===iso ? 'הבוקר' : 'אתמול')+'</small></span><em>‹</em></a>');

    // 6. Body. A number that is not from now says how old it is instead of posing as today's.
    var dd = dietData(state), today = dietToday(), dweek = dietWeek(dd, dietSunday(today));
    var room = dietRoom(dd, dweek, today);
    var protLeft = Math.max(0, Math.round((dd.stats.protein||0) - ((room.day && room.day.p) || 0)));
    // Week = Sunday to today. Weekly goal (Shahar, 22.11.2026): workout A twice, workout B once, 2 runs.
    // Only A and B count; the Friday sea workout and any other type are not part of the goal.
    var wg = (state.sports && state.sports.weekGoal) || {A:2, B:1, runs:2};
    var aDone = 0, bDone = 0, runDone = 0;
    buildDailyMarks(state, new Date().getDay() + 1).forEach(function(d){
      d.workouts.forEach(function(w){ var L = dayLetter(w.dayName); if(L==='A') aDone++; else if(L==='B') bDone++; });
      runDone += d.runs.length;
    });
    var goalAll = wg.A + wg.B + wg.runs, doneAll = Math.min(aDone, wg.A) + Math.min(bDone, wg.B) + Math.min(runDone, wg.runs);
    var lw = dd.weights[dd.weights.length-1];
    var ateAgo = C.daysSince(dd.log.map(function(x){ return x.date; }), iso), wAgo = C.daysSince(dd.weights.map(function(x){ return x.date; }), iso);
    html += hArea('a-body', 'sport', 'גוף', '#sports', '', '<div class="h-three">'
      + (ateAgo === null || ateAgo > 1 ? hTile('#diet', 'תזונה', 'לרשום', [ateAgo === null ? 'עוד לא נרשם' : ateAgo+' ימים בלי רישום'], 'is-old')
        : hTile('#diet', 'תזונה', dietNum(room.left,0), ['קל׳ להיום', protLeft+' ג׳ חלבון']))
      + hTile('#sports', 'אימונים', doneAll >= goalAll ? '✓' : doneAll+' מתוך '+goalAll, [doneAll >= goalAll ? 'היעד הושלם' : 'השבוע'])
      + (wAgo === null || wAgo > 10 ? hTile('#diet', 'משקל', 'לשקול', lw ? [lw.kg.toFixed(1)+' לפני '+wAgo+' ימים'] : ['יעד '+dd.stats.goal], 'is-old')
        : hTile('#diet', 'משקל', lw.kg.toFixed(1), ['יעד '+dd.stats.goal])) + '</div>');

    // 7. Finance, an area of its own (Shahar, 24.12.2026): investments, the three ranges, debts
    var f = state.finance || {};
    // One tile for each side: the sum in shekels. Borrowed things are on the tasks page.
    var debtTile = function(label, dir){
      var list = state.debts.filter(function(d){ return d.direction===dir && C.isMoneyDebt(d); }), sum = debtSumText(list);
      return '<a class="h-debt" href="#debts"><span>'+label+'</span><b class="num">'+(sum !== fmt(0) || !list.length ? sum : list.length===1 ? 'חוב אחד' : list.length+' חובות')+'</b></a>'; };
    html += hArea('a-fin', 'money', 'פיננסים', '#finance', 'לדף',
      '<a class="h-box h-money" href="#finance"><span class="l">השקעות</span><b class="h-total num">'+fmt(investmentsTotal(f))+'</b><span class="h-ranges">'
      + [['קצר',shortTotal(f)],['בינוני',mediumTotal(f)],['ארוך',longTotal(f)]].map(function(r){ return '<span>'+r[0]+'<b class="num">'+fmt(r[1])+'</b></span>'; }).join('')
      + '</span></a><div class="h-debts">' + debtTile('חייבים לי', 'owed') + debtTile('אני חייב', 'owes') + '</div>');

    // 8. Sorties: a bar for each goal of the current period
    var st = srtStats(state, 0), g = st.goals || {};
    html += hArea('a-fly', 'fly', 'גיחות', '#sorties', 'תקופה '+esc(st.period.name),
      '<a class="h-box h-bars" href="#sorties">'+hBar('גיחות', st.flights||0, g.flights)+hBar('לילה', st.night||0, g.night)
      + hBar('מאמן', st.sim||0, g.sim)+hBar('ימי זכאות', st.credit||0, g.days)+'</a>');

    // 9. Everything else: plain buttons
    var prop = C.propertyInfo(state);
    html += '<nav class="h-area a-more" aria-label="עוד דפים">'
      + [['#plants','home','בית'], prop && ['#property','key',esc(prop.name)],['#leisure','leisure','פנאי'],['#documents','doc','מסמכים']].filter(Boolean).map(function(x){
          return '<a class="h-tile" href="'+x[0]+'">'+hIcon(x[1],22)+'<span class="l">'+x[2]+'</span></a>'; }).join('')+'</nav>';
    html += '</div>';
    html += '<footer class="foot">נבנה עבור שחר בורג · מתעדכן אוטומטית עם כל פעולה</footer>';
    return html;
  }

  /* ---------- CATEGORY ORDER ---------- */
  function getCategoryOrder(state){
    var present = {};
    state.tasks.forEach(function(t){ present[t.cat] = true; });
    var saved = (state.categoryOrder || []).filter(function(c){ return present[c]; });
    var seen = {};
    saved.forEach(function(c){ seen[c] = true; });
    state.tasks.forEach(function(t){
      if(!seen[t.cat]){ seen[t.cat] = true; saved.push(t.cat); }
    });
    return saved;
  }

  /* Reorders the tasks belonging to one category to match newOrderIds,
     leaving every other category's tasks in their existing relative
     positions untouched (drag-reorder within a category only). */
  function reorderCategoryTasks(cat, newOrderIds){
    var byId = {};
    STATE.tasks.forEach(function(t){ byId[t.id] = t; });
    var queue = newOrderIds.slice();
    STATE.tasks = STATE.tasks.map(function(t){
      if(t.cat === cat && newOrderIds.indexOf(t.id) >= 0){   // tasks shown under "עכשיו" are not in the list and stay put
        var id = queue.shift();
        return byId[id] || t;
      }
      return t;
    });
  }

  function addExercise(dayId, name, setsReps){
    var d = STATE.sports.days.find(function(x){return x.id===dayId;});
    if(!d) return;
    d.exercises.push({
      name: name,
      setsReps: setsReps || '',
      lastWeight: null,
      lastDate: null,
      yt: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name + ' tutorial')
    });
    scheduleSave();
  }

  /* Optional second weight + note per exercise, for when it is done on another machine or with dumbbells
     (e.g. 12.5 · "dumbbell on the preacher bench"). Stored on the exercise as altWeight (number) and altNote (text).
     Empty: nothing is shown; the "+ משקל נוסף" button appears only while the main weight is being edited. */
  function exAltHTML(dayId, exi, ex){
    var has = ex.altWeight!=null || !!ex.altNote;
    var attrs = ' data-day="'+dayId+'" data-ex="'+exi+'"';
    return '<button type="button" class="ex-alt-add"'+attrs+(has?' hidden':'')+'>+ משקל נוסף</button>'
      + '<span class="ex-alt"'+(has?'':' hidden')+'>'
      +   '<span class="inline-edit exw-v ex-alt-w" contenteditable="plaintext-only" inputmode="decimal" dir="ltr" spellcheck="false" data-inline="altw"'+attrs+' data-ph="ק״ג">'+(ex.altWeight!=null?ex.altWeight:'')+'</span>'+(ex.altWeight!=null?' ק״ג':'')
      +   '<span class="inline-edit ex-alt-note" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="altnote"'+attrs+' data-ph="איפה / איך">'+esc(ex.altNote||'')+'</span>'
      + '</span>';
  }

  function addWorkoutDay(name){
    if(!STATE.sports.days) STATE.sports.days = [];
    STATE.sports.days.push({id:'day_'+Date.now()+'_'+Math.floor(Math.random()*1000), name:name, lastDone:null, exercises:[]});
    scheduleSave();
  }

  // Removes a whole workout type. Its past workoutLog entries stay (they keep their own dayName),
  // so the 14-day graph doesn't lose history.
  function deleteWorkoutDay(dayId){
    STATE.sports.days = (STATE.sports.days||[]).filter(function(d){ return d.id!==dayId; });
    scheduleSave();
  }

  function deleteExercise(dayId, idx){
    var d = STATE.sports.days.find(function(x){return x.id===dayId;});
    if(!d) return;
    var gone = d.exercises.splice(idx, 1)[0];
    scheduleSave();
    if(gone) toast('נמחק: ' + shortText(gone.name), 'ביטול', function(){
      var d2 = STATE.sports.days.find(function(x){return x.id===dayId;});
      if(!d2) return;
      d2.exercises.splice(Math.min(idx, d2.exercises.length), 0, gone); scheduleSave();
    });
  }

  /* Keeps a day's "lastDone" label in sync with its most recent workoutLog
     entry, so fixing/adding/deleting a log entry also fixes what the day
     card shows — without this, editing the log alone could leave a stale
     "בוצע לאחרונה" date behind. */
  function refreshDayLastDone(dayId){
    var d = STATE.sports.days.find(function(x){return x.id===dayId;});
    if(!d) return;
    var entries = (STATE.sports.workoutLog||[]).filter(function(w){return w.dayId===dayId;});
    if(entries.length === 0){ d.lastDone = null; return; }
    var latest = null, latestTime = -Infinity;
    entries.forEach(function(w){
      var dt = parseHeDate(w.date);
      if(!dt) return;
      if(dt.getTime() > latestTime){ latestTime = dt.getTime(); latest = w; }
    });
    if(latest) d.lastDone = latest.date;
  }

  function addWorkoutLogEntry(dayId, dateStr){
    var d = STATE.sports.days.find(function(x){return x.id===dayId;});
    if(!d) return;
    if(!STATE.sports.workoutLog) STATE.sports.workoutLog = [];
    STATE.sports.workoutLog.push({id:'wl_'+Date.now()+'_'+Math.floor(Math.random()*1000), dayId:d.id, dayName:d.name, date:dateStr});
    refreshDayLastDone(d.id);
    scheduleSave();
  }

  function deleteWorkoutLogEntry(id){
    var entry = (STATE.sports.workoutLog||[]).find(function(w){return w.id===id;});
    if(entry) removeWithUndo(function(){ return STATE.sports.workoutLog; }, function(l){ STATE.sports.workoutLog = l; }, function(w){ return w.id===id; },
      'נמחק: ' + entry.dayName + ', ' + entry.date, function(){ refreshDayLastDone(entry.dayId); });
  }

  function updateWorkoutLogDate(id, dateStr){
    var w = (STATE.sports.workoutLog||[]).find(function(x){return x.id===id;});
    if(!w) return;
    w.date = dateStr;
    refreshDayLastDone(w.dayId);
    scheduleSave();
  }

  /* Drops workoutLog entries older than the graph's 14-day window — Shahar asked
     not to bother keeping older entries around. Deliberately does NOT touch
     d.lastDone: that field should still reflect the true last time a day was
     done even once its log entry has aged out of the 14-day window, so this is
     a plain filter on workoutLog only, never routed through refreshDayLastDone.
     Returns true if anything was actually removed, so the caller can skip an
     unnecessary save/publish when there was nothing to prune. */
  function pruneOldWorkoutLog(){
    var log = STATE.sports.workoutLog;
    if(!log || !log.length) return false;
    var cutoff = new Date(); cutoff.setHours(0,0,0,0);
    cutoff.setDate(cutoff.getDate() - 13); // keep today + 13 previous days = 14-day window
    var kept = log.filter(function(w){
      var dt = parseHeDate(w.date);
      return !dt || dt.getTime() >= cutoff.getTime();
    });
    if(kept.length === log.length) return false;
    STATE.sports.workoutLog = kept;
    return true;
  }

  /* ---------- TASKS PAGE ---------- */
  // One task line, used by the tasks page and the apartment page: done, text and date. A tap on the text opens the rest.
  var OPEN_TASKS = {};   // screen only, never saved
  function taskRowHTML(t, order, drag){
    var C = window.__DASH__.content, iso = todayIsoDate(), link = /^https?:\/\//i.test(t.note||''), open = !!OPEN_TASKS[t.id];
    return '<li data-task="'+t.id+'" class="tk'+(open?' open':'')+'"><div class="tk-line">'
          + (drag ? '<span class="task-drag-handle" aria-hidden="true">⠿</span>' : '')
          + '<input type="checkbox" data-action="done" data-task="'+t.id+'" aria-label="בוצע: '+esc(t.text)+'" />'
          + '<button type="button" class="tk-open" data-action="taskopen" aria-expanded="'+open+'"><span>'+esc(t.text)+(t.note && !link ? '<small>'+esc(t.note)+'</small>' : '')+'</span></button>'
          + (link ? '<a class="tk-link" href="'+esc(t.note)+'" target="_blank" rel="noopener">קישור</a>' : '')
          + (t.due ? '<em class="num'+(t.due < iso ? ' late' : '')+'">'+C.dueLabel(t.due, iso)+'</em>' : '')
          + '</div>'
          + (t.cal ? '<span class="cal-linked" data-calchip="'+t.id+'"><span data-caltext>טוען…</span></span>' : '')
          + '<div class="tk-more">'
          + '<label class="tk-f"><span>משימה</span><span class="txt inline-edit" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="tasktext" data-task="'+t.id+'" data-ph="טקסט המשימה">'+esc(t.text)+'</span></label>'
          + '<label class="tk-f"><span>תאריך</span><input type="date" data-action="due" data-task="'+t.id+'" value="'+esc(t.due||'')+'" /></label>'
          + '<label class="tk-f"><span>נושא</span><span class="cat-move"><select class="cat-select" data-action="movecat" data-task="'+t.id+'">'
          + order.map(function(c){return '<option value="'+esc(c)+'" '+(c===t.cat?'selected':'')+'>'+esc(c)+'</option>';}).join('')
          + '<option value="__new__">+ נושא חדש…</option></select></span></label>'
          + '<label class="tk-f"><span>הערה</span><input type="text" class="note-input" data-action="note" data-task="'+t.id+'" placeholder="הערה או קישור" value="'+esc(t.note||'')+'" /></label>'
          + '<div class="tk-btns"><button type="button" class="soft-btn" data-action="urgent" data-task="'+t.id+'">'+(t.urgent ? 'להוריד מ״עכשיו״' : 'להעלות ל״עכשיו״')+'</button>'
          + (t.cal ? '<button type="button" class="soft-btn" data-action="calunlink" data-task="'+t.id+'">לנתק מהיומן</button>' : '')
          + '</div></div></li>';
  }
  var OPEN_CATS = {};   // category groups opened in this visit (screen only, never saved)
  // The apartment's tasks live on its own page; here they show only when they are due now (Shahar, 23.12.2026).
  function tasksHere(state){
    var pr = window.__DASH__.content.propertyInfo(state);
    return state.tasks.filter(function(t){ return !pr || t.cat !== pr.taskCat; });
  }
  function tasksPageHTML(state){
    var propInfo = window.__DASH__.content.propertyInfo(state), propCat = propInfo && propInfo.taskCat;
    var order = getCategoryOrder(state);
    var byCat = {};
    order.forEach(function(c){ byCat[c] = []; });
    state.tasks.forEach(function(t){
      if(!byCat[t.cat]) byCat[t.cat] = [];
      byCat[t.cat].push(t);
    });
    var html = backLink();
    html += '<div class="page-head"><h1>משימות</h1></div>';
    html += '<div class="h-areas">';
    var now = window.__DASH__.content.tasksNow(state.tasks, todayIsoDate(), 7), inNow = {};
    now.forEach(function(t){ inNow[t.id] = true; });
    html += '<section class="h-area a-tasks p-wide"><div class="h-area-head"><span class="h-area-ic">'+hIcon('tasks',19)+'</span><h2>עכשיו</h2></div><div class="h-box">'
      + (now.length ? '<ul class="tasks task-list">'+now.map(function(t){ return taskRowHTML(t, order, false); }).join('')+'</ul>' : '<div class="h-task"><span>אין משהו דחוף</span></div>')+'</div>'
      + addFold('משימה חדשה', '<div class="add-task-row">'
          + '<input type="text" name="txt" placeholder="מה צריך לעשות" />'
          + '<input type="text" name="cat" placeholder="נושא" list="cat-datalist" />'
          + '<input type="date" name="due" aria-label="תאריך (לא חובה)" />'
          + '<button data-action="addtask">הוסף</button></div><datalist id="cat-datalist">'
          + order.map(function(c){return '<option value="'+esc(c)+'">';}).join('')+'</datalist>')+'</section>';
    var cats = order.map(function(cat){
      var list = byCat[cat].filter(function(t){ return !inNow[t.id]; });
      if(!list.length || cat===propCat) return '';
      return '<div class="task-cat-group'+(OPEN_CATS[cat]?' open':'')+'" data-cat="'+esc(cat)+'">'
        + '<div class="task-cat"><span class="drag-hint" aria-hidden="true">⠿</span><button type="button" class="cat-toggle" data-action="cattoggle" aria-expanded="'+(OPEN_CATS[cat]?'true':'false')+'"><span class="cat-name">'+esc(cat)+'</span><span class="cat-n num">'+list.length+'</span></button></div>'
        + '<ul class="tasks task-list">'+list.map(function(t){ return taskRowHTML(t, order, true); }).join('')+'</ul></div>';
    }).join('');
    if(cats) html += '<section class="h-area a-tasks'+editCls('tasks')+'"><div class="h-area-head"><h2>לפי נושא</h2></div><div class="h-box" id="tasks-cat-list">'+cats+'</div>'+editBtn('tasks')+'</section>';
    html += borrowedHTML(state)+'</div>';
    return html;
  }

  /* ---------- FINANCE PAGE (dark board, Geckoboard-style) ----------
     Numbers first, words last: KPI tiles and charts on top, the reasoning
     behind the investments in one section at the bottom. Details that are
     rarely needed (policy numbers, fees, sources) sit in <details>. */
  var FB = { cyan:'#26385E', teal:'#2E8C7A', yellow:'#9CC2FF', magenta:'#5B7BB5', blue:'#7E8FB0', orange:'#B5651D', grid:'#EEEEF3' };
  var FB_TICKER = { QQQ:FB.cyan, NVDA:FB.teal, IBIT:FB.yellow, AINT:FB.magenta, SPY:'#16161D', DTCR:FB.orange, TATECH:FB.blue };

  function fmtK(n){
    var neg = n < 0, a = Math.abs(n), s;
    if(a >= 1e6) s = (a/1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/,'') + 'M';
    else if(a >= 1e4) s = Math.round(a/1e3) + 'K';
    else if(a >= 1e3) s = (a/1e3).toFixed(1).replace(/\.0$/,'') + 'K';
    else s = String(Math.round(a));
    return '<span class="fb-money" dir="ltr">'+(neg?'−':'')+'₪'+s+'</span>';
  }
  function pctHTML(p, digits){
    if(p == null || isNaN(p)) return '<span class="fb-pct flat">—</span>';
    var cls = p > 0.004 ? 'up' : (p < -0.004 ? 'down' : 'flat');
    return '<span class="fb-pct '+cls+'" dir="ltr">'+(p>0?'+':(p<0?'−':''))+Math.abs(p).toFixed(digits==null?2:digits)+'%</span>';
  }
  function fbBadge(kind){
    return kind==='ok' ? '<span class="fb-badge ok" aria-label="תקין">✓</span>' : '<span class="fb-badge bad" aria-label="דורש תשומת לב">!</span>';
  }
  // A finance area. Always open.
  function fbTile(cls, title, body, extra){
    return '<section class="fb-tile '+(cls||'')+'">'+(title?'<h3 class="fb-title"><span>'+title+'</span>'+(extra||'')+'</h3><div class="fb-in">'+body+'</div>':body)+'</section>';
  }

  /* Line chart of % change since each series' first point. Pure SVG, works offline. */
  function fbLineChart(history, tickers){
    var W = 640, H = 230, L = 46, R = 12, T = 12, B = 26;
    var series = tickers.map(function(tk){
      var base = null, pts = [];
      history.forEach(function(h, i){
        var p = h.prices ? h.prices[tk] : null;
        if(p == null) return;
        if(base == null) base = p;
        pts.push({i:i, v:(p/base - 1)*100});
      });
      return {tk:tk, pts:pts};
    }).filter(function(s){ return s.pts.length > 1; });
    if(!series.length) return '<div class="fb-empty">אין עדיין היסטוריית מחירים</div>';
    var min = 0, max = 0;
    series.forEach(function(s){ s.pts.forEach(function(p){ if(p.v<min) min=p.v; if(p.v>max) max=p.v; }); });
    var step = Math.max(5, Math.ceil((max-min)/4/5)*5);
    min = Math.floor(min/step)*step; max = Math.ceil(max/step)*step; if(max===min) max = min+step;
    var n = history.length;
    var x = function(i){ return L + (W-L-R) * (n>1 ? i/(n-1) : 0); };
    var y = function(v){ return T + (H-T-B) * (1 - (v-min)/(max-min)); };
    var svg = '<svg class="fb-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="תשואה מצטברת לפי נייר">';
    for(var g = min; g <= max + 0.001; g += step){
      svg += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(g)+'" y2="'+y(g)+'" stroke="'+(g===0?'#C9D2E0':FB.grid)+'" />';
      svg += '<text x="'+(L-8)+'" y="'+(y(g)+4)+'" text-anchor="end" class="fb-axis">'+(g>0?'+':'')+g+'%</text>';
    }
    [0, Math.floor((n-1)/2), n-1].forEach(function(i){
      var d = String(history[i].date||'').split('.');
      svg += '<text x="'+x(i)+'" y="'+(H-6)+'" text-anchor="'+(i===0?'start':(i===n-1?'end':'middle'))+'" class="fb-axis">'+esc(d[0]+'.'+d[1])+'</text>';
    });
    series.forEach(function(s){
      var c = FB_TICKER[s.tk] || FB.blue;
      var dpath = s.pts.map(function(p, j){ return (j?'L':'M')+x(p.i).toFixed(1)+' '+y(p.v).toFixed(1); }).join(' ');
      svg += '<path d="'+dpath+'" fill="none" stroke="'+c+'" stroke-width="'+(s.tk==='SPY'?2:2.4)+'"'+(s.tk==='SPY'?' stroke-dasharray="5 4" opacity="0.85"':'')+' stroke-linejoin="round" stroke-linecap="round"/>';
      var last = s.pts[s.pts.length-1];
      svg += '<circle cx="'+x(last.i)+'" cy="'+y(last.v)+'" r="3.2" fill="'+c+'"/>';
    });
    svg += '</svg>';
    var legend = '<div class="fb-legend">' + series.map(function(s){
      var last = s.pts[s.pts.length-1].v;
      return '<span><i style="background:'+(FB_TICKER[s.tk]||FB.blue)+'"></i>'+esc(s.tk==='SPY'?'S&P 500':s.tk)+' <b dir="ltr">'+(last>=0?'+':'')+last.toFixed(1)+'%</b></span>';
    }).join('') + '</div>';
    return legend + '<div class="fb-chart-wrap">'+svg+'</div>';
  }

  function fbDonut(segs, centerTop, centerSub){
    var total = segs.reduce(function(a,s){ return a+s.v; }, 0) || 1;
    var r = 52, c = 2*Math.PI*r, off = 0;
    var svg = '<svg class="fb-donut" viewBox="0 0 140 140" aria-hidden="true"><g transform="rotate(-90 70 70)">';
    svg += '<circle cx="70" cy="70" r="'+r+'" fill="none" stroke="#EEF1F6" stroke-width="16"/>';
    segs.forEach(function(s){
      var len = c * s.v/total;
      svg += '<circle cx="70" cy="70" r="'+r+'" fill="none" stroke="'+s.color+'" stroke-width="16" stroke-dasharray="'+Math.max(0,len-1.5).toFixed(2)+' '+(c-len+1.5).toFixed(2)+'" stroke-dashoffset="'+(-off).toFixed(2)+'"/>';
      off += len;
    });
    svg += '</g></svg>';
    return '<div class="fb-donut-wrap">'+svg+'<div class="fb-donut-center"><div class="fb-donut-top">'+centerTop+'</div><div class="fb-donut-sub">'+centerSub+'</div></div></div>';
  }

  // Where the money is invested: a bar and the share of each part. The amounts are in the areas below it.
  function fbSplitBar(segs){
    var total = segs.reduce(function(a,s){ return a+s.v; }, 0) || 1;
    var pct = function(v){ var p = v/total*100; return p > 0 && p < 1 ? 'פחות מ-1%' : Math.round(p)+'%'; };
    return '<div class="fb-split">'+segs.map(function(s){
      return s.v>0 ? '<i style="width:'+(s.v/total*100).toFixed(2)+'%;background:'+s.color+'"></i>' : '';
    }).join('')+'</div>'
      + '<div class="fb-split-legend fb-inline">'+segs.map(function(s){
      return '<div><span><i style="background:'+s.color+'"></i>'+esc(s.label)+'</span><b class="num">'+pct(s.v)+'</b></div>';
    }).join('')+'</div>';
  }

  /* ---------- SPENDING (monthly analysis of bank + card statements, written by Claude) ----------
     finance.spending = { asOf, source,
       months:   [{ id:'2026-09', label:'ספט׳', total, byCat:{ 'סופר': 1800, ... } }]   (oldest → newest)
       insights: [{ title, text, saving }]      saving = ₪ per month
       trends:   [{ text, dir:'up'|'down'|'flat' }]
       cashflow: [{ label, income, out }]       optional: money in vs out per month (bank level)
       cashflowNote: '...' } */
  var SP_COLORS = [FB.cyan, FB.magenta, FB.yellow, FB.teal, FB.blue, FB.orange];
  // The monthly budget (finance.spending.budget) has 4 buckets. Which bucket each spending category belongs to,
  // and the buckets' names, are data: finance.spending.buckets (see content.js). SP_DATA = finance.spending being drawn.
  var SP_DATA = null, SP_BUCKET_NAMES = {};
  function spBucketOf(c){ return CT().bucketOf(c, SP_DATA); }
  function budgetBuckets(byCat, bud){
    var b = { food:0, fun:0, recurring:0, oneOff:0, other:0 };
    Object.keys(byCat||{}).forEach(function(c){ var k = spBucketOf(c); b[k || 'other'] += byCat[c] || 0; });
    return b;
  }
  var SP_KEYS = window.__DASH__.content.BUCKET_KEYS;
  function spMoney(n){ n = n || 0; return '<span class="fb-money" dir="ltr">'+(n<0?'−':'')+'₪'+Math.abs(Math.round(n)).toLocaleString('en-US')+'</span>'; }
  function spFixed(bud){ var fx = bud.fixed || {}; return (fx.rent||0) + (fx.bills||0) + (fx.ramla||0); }
  function spLeftHTML(left){
    return left < 0 ? 'חריגה <span class="fb-pct down" dir="ltr">₪'+Math.abs(Math.round(left)).toLocaleString('en-US')+'</span>'
                    : 'נשאר <span class="fb-pct up" dir="ltr">₪'+Math.round(left).toLocaleString('en-US')+'</span>';
  }
  // One bucket: a bar of what was spent, plus a striped part for charges that will surely come this month.
  function spBucketRow(k, spent, plan, committed, hint){
    committed = committed || 0;
    var used = spent + committed, over = used > plan;
    var w1 = plan ? Math.min(spent/plan, 1)*100 : (spent ? 100 : 0);
    var w2 = plan ? Math.max(0, Math.min(used/plan, 1)*100 - w1) : 0;
    return '<div class="fb-bud2"><div class="fb-bud2-top"><span class="fb-bud2-l">'+SP_BUCKET_NAMES[k]+(hint?'<small>'+hint+'</small>':'')+'</span>'
      + '<span class="fb-bud2-n">'+spMoney(used)+'<span class="fb-dim"> / '+spMoney(plan)+'</span></span></div>'
      + '<div class="fb-bar fb-bar2"><i style="width:'+w1.toFixed(1)+'%;background:'+(over?'var(--fb-down)':FB.cyan)+'"></i>'+(w2?'<i class="fb-committed" style="width:'+w2.toFixed(1)+'%"></i>':'')+'</div>'
      + '<div class="fb-bud2-left">'+spLeftHTML(plan - used)+'</div></div>';
  }
  // Tile 1 — the ideal month, top to bottom: income − fixed − the 4 buckets = left to invest.
  function spIdealHTML(bud){
    var rows = [['הכנסה נטו', bud.income||0], ['קבועות (דירה, חשבונות, רמלה)', -spFixed(bud)]];
    SP_KEYS.forEach(function(k){ rows.push([SP_BUCKET_NAMES[k], -(bud[k]||0)]); });
    var left = rows.reduce(function(a,r){ return a + r[1]; }, 0), goal = bud.invest || 0;
    return rows.map(function(r, i){ return '<div class="fb-ideal-row'+(i===0?' in':'')+'"><span>'+esc(r[0])+'</span>'+spMoney(r[1])+'</div>'; }).join('')
      + '<div class="fb-ideal-foot"><span>נשאר להשקעה</span><b>'+spMoney(left)+'</b></div>'
      + '<div class="fb-ideal-goal">יעד '+spMoney(goal)+' · '+(left >= goal ? '<span class="fb-pct up">עומד ביעד</span>' : 'חסר <span class="fb-pct down" dir="ltr">₪'+Math.round(goal-left).toLocaleString('en-US')+'</span>')+'</div>';
  }
  function spDaysLeft(m){
    var p = String(m.id||'').split('-'), now = new Date();
    if(p.length < 2 || now.getFullYear() !== +p[0] || now.getMonth()+1 !== +p[1]) return null;
    return new Date(+p[0], +p[1], 0).getDate() - now.getDate() + 1;
  }
  // Tile 2 — this month so far, ending with the bottom line: spent / still free to spend.
  function spCurrentHTML(cur, bud){
    var b = budgetBuckets(cur.byCat, bud), cm = cur.committed || {}, w = bud.weekly || {};
    var hints = { food: w.food ? ' · '+w.food+' בשבוע' : '', fun: w.fun ? ' · '+w.fun+' בשבוע' : '', recurring: cm.recurring ? ' · כולל חיובים שעוד יירדו' : '', oneOff: ' · קופה מצטברת' };
    var plan = 0, spent = 0, com = 0;
    var rows = SP_KEYS.map(function(k){ plan += bud[k]||0; spent += b[k]; com += cm[k]||0; return spBucketRow(k, b[k], bud[k]||0, cm[k], hints[k]); }).join('');
    var left = plan - spent - com, days = spDaysLeft(cur);
    return rows
      + ((days && left > 0) ? '<div class="fb-kpi-sub">'+days+' ימים עד סוף החודש · כ-'+spMoney(left/days*7)+' בשבוע</div>' : '')
      + (b.other ? '<div class="fb-kpi-sub">לא נספר (עבור אחרים): '+spMoney(b.other)+'</div>' : '');
  }
  // The header of the spending column, in the same style as "סך ההשקעות": spent this month, by kind, and against the budget.
  function spHeroHTML(cur, bud){
    var b = budgetBuckets(cur.byCat, bud), cm = cur.committed || {}, COL = ['#DCE6FF','#7F9BE0','#F0D79A','#9FD8C8'];
    var plan = 0, spent = 0, com = 0;
    SP_KEYS.forEach(function(k){ plan += bud[k]||0; spent += b[k]; com += cm[k]||0; });
    var left = plan - spent - com, d = /^\d{4}-\d{2}/.test(cur.id||'') ? new Date(cur.id.slice(0,7)+'-15T12:00:00') : null;
    var segs = SP_KEYS.slice().sort(function(x,y){ return b[y]-b[x]; }).map(function(k, i){ return {label:SP_BUCKET_NAMES[k], v:b[k], color:COL[i % COL.length]}; });
    return fbTile('fb-span12 fb-hero', '',
        '<div class="fb-hero-label">הוצאות ב'+esc(d ? d.toLocaleDateString('he-IL',{month:'long'}) : (cur.label||''))+'</div>'
      + '<div class="fb-big">'+spMoney(spent)+'</div>'
      + fbSplitBar(segs)
      + '<div class="fb-hero-foot"><span>'+(left<0 ? 'חריגה מהתקציב' : 'נשאר בתקציב')+'</span>'+spMoney(Math.abs(left))+'</div>');
  }
  // Tile 3 — average of the last 3 full months, per bucket, against the budget.
  function spAvgHTML(full, bud){
    if(!full.length) return '<div class="fb-empty">עוד אין חודש מלא שנותח</div>';
    var avg = { food:0, fun:0, recurring:0, oneOff:0 }, plan = 0, tot = 0;
    full.forEach(function(m){ var b = budgetBuckets(m.byCat, bud); SP_KEYS.forEach(function(k){ avg[k] += b[k]/full.length; }); });
    var rows = SP_KEYS.map(function(k){ plan += bud[k]||0; tot += avg[k]; return spBucketRow(k, avg[k], bud[k]||0, 0, ''); }).join('');
    return rows
      + '<div class="fb-now"><div><div class="fb-kpi-sub">ממוצע הוצאה</div><div class="fb-now-n">'+spMoney(tot)+'</div></div>'
      + '<div><div class="fb-kpi-sub">מול התקציב</div><div class="fb-now-n '+(tot>plan?'down':'up')+'">'+spMoney(plan - tot)+'</div></div></div>'
      + '<div class="fb-kpi-sub">לפי '+full.map(function(m){ return esc(m.label||m.id); }).join(', ')+(full.length<3?' (עוד אין 3 חודשים מלאים)':'')+'</div>';
  }
  // Tile 4 — charges that come once a year (finance.spending.yearly), in the budget tile's style:
  // each item's monthly share, and a bar of how much of its year has passed until the next renewal.
  function spYearlyHTML(sp){
    var r = CT().yearlyItems(sp, new Date());
    if(!r.items.length) return '';
    var rows = r.items.map(function(x){
      var soon = x.days != null && x.days <= 30;
      var w = x.days != null ? Math.max(0, Math.min(1, 1 - x.days/365))*100 : 0;
      var when = x.next ? 'חידוש '+(+x.next.slice(8,10))+'.'+(+x.next.slice(5,7))+' · '+(x.days===0 ? 'היום' : 'בעוד '+x.days+' ימים') : 'אין תאריך חידוש';
      return '<div class="fb-bud2"><div class="fb-bud2-top"><span class="fb-bud2-l">'+esc(x.name)+'</span>'
        + '<span class="fb-bud2-n">'+spMoney(x.monthly)+'<span class="fb-dim"> בחודש</span></span></div>'
        + '<div class="fb-bar fb-bar2"><i style="width:'+w.toFixed(1)+'%;background:'+FB.cyan+'"></i></div>'
        + '<div class="fb-bud2-left"><span'+(soon?' class="fb-yr-soon"':'')+'>'+when+'</span> · '+spMoney(x.amount)+' בשנה'+(x.note?' · '+esc(x.note):'')+'</div></div>';
    }).join('');
    return fbTile('fb-span6', 'הוצאות שנתיות', rows
      + '<div class="fb-now"><div><div class="fb-kpi-sub">בחודש</div><div class="fb-now-n">'+spMoney(r.monthTotal)+'</div></div>'
      + '<div><div class="fb-kpi-sub">בשנה</div><div class="fb-now-n">'+spMoney(r.yearTotal)+'</div></div></div>');
  }
  function spendingHTML(f){
    var sp = f.spending;
    var html = '<div class="fb-subhead fb-span12"><h2>הוצאות</h2>'+(sp&&sp.asOf?'<span class="fb-asof">עודכן '+esc(sp.asOf)+'</span>':'')+'</div>';
    if(!sp || !sp.months || !sp.months.length || !sp.budget){
      return html + fbTile('fb-span12', '', '<div class="fb-empty">עוד אין ניתוח. שלח ל-Claude את תדפיסי הבנק והאשראי של החודש.</div>') + (sp ? spYearlyHTML(sp) : '');
    }
    SP_DATA = sp; SP_BUCKET_NAMES = CT().bucketNames(sp);
    var bud = sp.budget, cur = sp.months[sp.months.length-1];
    var full = sp.months.filter(function(m){ return !m.partial; }).slice(-3);
    html = spHeroHTML(cur, bud);   // instead of the plain heading
    html += fbTile('fb-span6', 'חודש אידיאלי', spIdealHTML(bud));
    html += fbTile('fb-span6', esc(cur.label||cur.id)+' · עמידה בתקציב', spCurrentHTML(cur, bud), cur.asOf?'<span class="fb-title-note">נכון ל-'+esc(cur.asOf)+'</span>':'');
    html += fbTile('fb-span6', 'ממוצע 3 חודשים', spAvgHTML(full, bud));
    html += spYearlyHTML(sp);
    return html;
  }

  // Average purchase price per unit: the stored cost when there is one, otherwise worked back
  // from today's price and the return since purchase (price / (1 + gain)).
  function avgCostOf(cost, price, gainPct){
    if(cost!=null && isFinite(cost) && cost>0) return cost;
    if(price!=null && gainPct!=null && gainPct>-100) return price/(1+gainPct/100);
    return null;
  }
  function financePageHTML(state){
    var f = state.finance || {};
    var lt = f.longTerm || {}, sm = f.shortMedium || {}, re = f.realEstate, pl = f.plan;
    var bank = sm.bank || {securities:0, securitiesBreakdown:[]}, ib = sm.ibkr || {holdings:[]};
    var fx = ib.fxUsdIls || 0, cashIls = (ib.cashUsd||0) * fx;
    var shortV = shortTotal(f), medV = mediumTotal(f), longV = longTotal(f), invV = shortV + medV + longV;

    // securities (Israel + abroad) as one list
    var hold = (bank.securitiesBreakdown||[]).map(function(x){
      return {name:x.label, short:x.short, tk:null, v:x.value||0, costIls:x.costIls, gain:x.gainPct, day:dayChg(x), where:'ישראל',
              cur:'', price:x.price, avg:avgCostOf(null, x.price, x.gainPct)};
    }).concat((ib.holdings||[]).map(function(h){
      return {name:h.name, tk:h.ticker, v:h.valueIls||0, costIls:h.costIls, gain:h.gainPct, day:dayChg(h), where:'חו״ל',
              cur:'$', price:h.price, avg:avgCostOf(h.costBasis, h.price, h.gainPct)};
    }));
    var secV = hold.reduce(function(a,h){ return a+h.v; }, 0);
    var g = gainAgg(hold.map(function(h){ return {v:h.v, costIls:h.costIls, gainPct:h.gain, changePct:h.day}; }), 'v');

    // real estate
    var reMid = 0, reEquity = 0, reMonths = 0, reSpent = 0;
    if(re){
      reMid = ((re.currentEstLow||0) + (re.currentEstHigh||0)) / 2;
      reEquity = reMid - (re.mortgage||0);
      reMonths = reMonthsSincePurchase(re.purchaseDate);
      var oc = re.oneTimeCosts || {};
      reSpent = (oc.general||0) + (oc.contractor||0) + (oc.selfRenovation||0) + reMonths * Math.abs(re.monthlyNet||0);
    }
    var loanV = f.loan ? (f.loan.amount||0) : 0;
    var netWorth = invV + reEquity - loanV;

    // the long-range funds, from finance.longFunds (content.js); colours by position
    var FUND_COLORS = [FB.cyan, FB.teal, FB.magenta, FB.yellow, FB.blue, FB.orange];
    var funds = CT().longFunds(f).map(function(d, i){
      return {name:d.label, o:d.o, ret:CT().fundReturn(d.o), color:FUND_COLORS[i % FUND_COLORS.length], term:'ארוך'};
    });
    var fw = 0, fy = 0, fTot = 0;
    funds.forEach(function(x){ fTot += x.o.value||0; if(x.ret && x.ret.y1!=null){ fw += x.o.value; fy += x.o.value * x.ret.y1; } });
    var fundsY1 = fw ? fy/fw : null;

    var html = backLink();
    html += '<div class="fb">';
    html += '<div class="fb-head"><h1>פיננסים</h1></div>';
    // Always open and without prose: what there is, and what comes next (Shahar, 23.12.2026).
    // On a computer two columns: the money and its ranges on the right, spending and insurance on the left (24.12.2026).
    // On a phone one column, in the same order.
    html += '<div class="fb-cols"><div class="fb-grid">';

    // ===== Row 1: total (full width)
    html += fbTile('fb-span12 fb-hero', '',
        '<div class="fb-hero-label">סך ההשקעות</div>'
      + '<div class="fb-big">'+fmtK(invV)+'</div>'
      + fbSplitBar([{label:'טווח ארוך', v:longV, color:'#DCE6FF'},{label:'טווח בינוני', v:medV, color:'#7F9BE0'},{label:'טווח קצר', v:shortV, color:'#F0D79A'}])
      + '<div class="fb-hero-foot"><span>שווי נקי משוער (כולל נדל״ן, פחות הלוואות)</span>'+fmtK(netWorth)+'</div>');
    var ilV = (bank.securitiesBreakdown||[]).reduce(function(a,x){ return a+(x.value||0); }, 0);
    var dayIls = g.dailyIls;
    // ===== Row 2 (left): short range (money-market fund, Israeli bonds)
    var st = f.shortTerm || {}, stItems = st.items || [];
    var stV = stItems.reduce(function(a,x){ return a+(x.value||0); }, 0) || shortV;
    var stG = gainAgg(stItems.map(function(x){ return {v:x.value||0, costIls:x.costIls, gainPct:x.gainPct, changePct:dayChg(x)}; }), 'v');
    var stDayIls = stG.dailyIls;
    var stHasGain = stItems.some(function(x){ return x.gainPct!=null; });
    var rowHTML = holdRowFn(f, ib);
    var stRows = stItems.slice().sort(function(a,b){ return (b.value||0)-(a.value||0); }).map(function(x){
      return rowHTML({name:x.label||'', v:x.value||0, costIls:x.costIls, gain:x.gainPct, day:dayChg(x), cur:'', price:x.price, avg:avgCostOf(null, x.price, x.gainPct)}, stV);
    }).join('');
    html += fbTile('fb-span12', 'טווח קצר · כספית ואג״ח',
        '<div class="fb-sec-top"><div class="fb-sec-n"><span class="fb-money" dir="ltr">₪'+Math.round(shortV).toLocaleString('en-US')+'</span></div>'
      + '</div>' + (stItems.length ? twoStats(stHasGain ? stG.gain : null, stHasGain ? stG.gainPct : null, stDayIls, stG.dailyPct) : '')
      + (stRows ? '<div class="fb-hold">'+HOLD_HEAD+stRows+'</div>'
                : '<div class="fb-kpi-sub">אין פירוט ניירות</div>'),
        st.asOf ? '<span class="fb-title-note">נכון ל-'+esc(st.asOf)+'</span>' : '');
    // ===== Medium range = all securities at the bank, with every holding
    var hRows = hold.slice().sort(function(a,b){ return b.v-a.v; }).map(function(h){ return rowHTML(h, secV); }).join('');
    // stocks followed in the plan that are not held
    var held = hold.map(function(h){ return h.tk; });
    var others = planStocks(f).filter(function(x){ return held.indexOf(x.ticker) < 0; }).map(function(x){
      return rowHTML({name:x.ticker, tk:x.ticker, v:null, cur:'$', price:(f.watchPrices && f.watchPrices[x.ticker] || {}).price}, 0); }).join('');
    var checkedAt = sm.pricesUpdatedAt ? new Date(sm.pricesUpdatedAt).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
    html += fbTile('fb-span12', 'טווח בינוני · ניירות ערך',
        '<div class="fb-sec-top"><div class="fb-sec-n"><span class="fb-money" dir="ltr">₪'+Math.round(secV).toLocaleString('en-US')+'</span></div>'
      + '</div>' + twoStats(g.gain, g.gainPct, dayIls, g.dailyPct)
      + '<div class="fb-kpi-sub">בישראל '+fmtK(ilV)+' · בחו״ל '+fmtK(secV-ilV)+'</div>'
      + '<div class="fb-hold">'+HOLD_HEAD+hRows+'</div>'
      + (others ? '<h4 class="fb-hold-h">במעקב, לא בתיק</h4><div class="fb-hold">'+others+'</div>' : '')
      + ((sm.pricesMissing||[]).length ? '<div class="fb-rule fb-warn">המחיר לא התעדכן בבדיקה האחרונה: '+esc(sm.pricesMissing.map(function(n){ return String(n).replace(/^(קרן מחקה מדד|ETF מחקה מדד) /,'').replace(/ — .*$/,''); }).join(', '))+'. השווי שלהם לפי המחיר האחרון שנקלט.</div>' : ''),
      checkedAt ? '<span class="fb-title-note">נכון ל-'+esc(checkedAt.split(',')[0])+'</span>' : '');

    // ===== Long range: the funds in finance.longFunds
    var fMax = funds.reduce(function(a,x){ return Math.max(a, x.o.value||0); }, 0) || 1;
    var fRows = funds.map(function(x){
      var r = x.ret || {};
      return '<div class="fb-fund"><div class="fb-fund-top"><span><i style="background:'+x.color+'"></i>'+esc(x.name)+'</span>'+fmtK(x.o.value||0)+'</div>'
        + '<div class="fb-bar"><i style="width:'+((x.o.value||0)/fMax*100).toFixed(1)+'%;background:'+x.color+'"></i></div>'
        + '<div class="fb-fund-meta"><span>שנה '+pctHTML(r.y1,1)+'</span><span>3 שנים '+pctHTML(r.y3,1)+'</span></div>'
        + '</div>';
    }).join('');
    html += fbTile('fb-span12', 'טווח ארוך · קופות וחסכון',
        '<div class="fb-sec-top"><div class="fb-sec-n"><span class="fb-money" dir="ltr">₪'+Math.round(longV).toLocaleString('en-US')+'</span></div>'
      + '<div class="fb-sec-stats"><div><div class="fb-kpi-sub">בשנה האחרונה</div>'+pctHTML(fundsY1, 1)+'</div></div></div>' + fRows);
    html += financePlanHTML(f);

    // ===== Row 4: real estate, insurance, loan
    if(re){
      var lo = re.currentEstLow||0, hi = re.currentEstHigh||0, mort = re.mortgage||0;
      var scale = Math.max(hi, reMid) || 1;
      html += fbTile('fb-span12', 'נדל״ן · '+esc((re.address||'').split(',').slice(0,2).join(',').replace(/\s*\(.*$/,'')),
          '<div class="fb-re-top"><div><div class="fb-kpi-sub">הון עצמי משוער</div><div class="fb-mid">'+fmtK(reEquity)+'</div></div>'
        + '<div><div class="fb-kpi-sub">שווי היום</div><div class="fb-mid fb-dim"><span dir="ltr">'+fmtK(lo)+' – '+fmtK(hi)+'</span></div></div>'
        + '<div><div class="fb-kpi-sub">אחרי פינוי-בינוי</div><div class="fb-mid fb-dim"><span dir="ltr">'+fmtK(re.estLow||0)+' – '+fmtK(re.estHigh||0)+'</span></div></div></div>'
        + '<div class="fb-re-bar"><i class="m" style="width:'+(mort/scale*100).toFixed(1)+'%"></i><i class="e" style="width:'+(Math.max(0,reMid-mort)/scale*100).toFixed(1)+'%"></i></div>'
        + '<div class="fb-split-legend fb-inline"><div><span><i style="background:#5b5e94"></i>משכנתא</span>'+fmtK(mort)+'</div><div><span><i style="background:'+FB.teal+'"></i>הון עצמי</span>'+fmtK(reEquity)+'</div><div><span><i style="background:'+FB.yellow+'"></i>הושקע עד היום</span>'+fmtK(reSpent)+'</div></div>');
    }
    html += '</div><div class="fb-grid">' + spendingHTML(f);
    var ins = f.insurances;
    if(ins){
      var PAY = { salary:{l:'מהשכר', c:FB.cyan}, card:{l:'באשראי', c:FB.yellow}, parents:{l:'ההורים', c:FB.teal}, unknown:{l:'לא ידוע', c:'#8b8fc7'} };
      var pols = ins.policies || [], byPay = {}, insTot = 0;
      var payOf = function(p){ return PAY[p.payer] ? p.payer : 'unknown'; };
      pols.forEach(function(p){ var k = payOf(p); byPay[k] = (byPay[k]||0) + (p.monthlyEquivalent||0); insTot += p.monthlyEquivalent||0; });
      var segs = Object.keys(PAY).filter(function(k){ return byPay[k]; }).map(function(k){ return {label:PAY[k].l, v:byPay[k], color:PAY[k].c}; });
      var polRows = pols.slice().sort(function(a,b){ return (b.monthlyEquivalent||0)-(a.monthlyEquivalent||0); }).map(function(p){
        var k = payOf(p);
        return '<tr><td class="fb-h-name"><b style="font-family:Heebo,sans-serif">'+esc(p.title||'')+'</b><span>'+esc(String(p.company||'').replace(/ חברה לביטוח.*$/,''))+(p.payNote?' · '+esc(p.payNote):'')+'</span>'+(p.alert?'<div class="fb-h-alert">'+esc(p.alert)+'</div>':'')+'</td>'
          + '<td><span class="fb-pay" style="color:'+PAY[k].c+'">'+PAY[k].l+'</span></td><td class="fb-h-v">'+spMoney(p.monthlyEquivalent||0)+'</td></tr>';
      }).join('');
      html += fbTile('fb-span12', 'ביטוחים',
          '<div class="fb-ins-grid"><div>'+fbDonut(segs, spMoney(insTot - (byPay.parents||0)), 'עליך בחודש')
        + '<div class="fb-split-legend">'+segs.map(function(s){ return '<div><span><i style="background:'+s.color+'"></i>'+esc(s.label)+'</span>'+spMoney(s.v)+'</div>'; }).join('')+'</div></div>'
        + '<div class="fb-table-wrap"><table class="fb-table"><thead><tr><th>פוליסה</th><th>משלם</th><th>לחודש</th></tr></thead><tbody>'+polRows+'</tbody></table>' + '</div></div>',
        ins.asOf ? '<span class="fb-title-note">נכון ל-'+esc(ins.asOf)+'</span>' : '');
    }
    html += '</div></div>'; // fb-grid, fb-cols

    html += '</div>'; // .fb
    return html;
  }

  /* Manual edits: Shahar changes a quantity, a cost or a fund balance here, or adds a paper.
     Saved in finance.manualEdits; they win over the portfolio file until the finance agent copies
     them into the vault and clears them. Price, value and gain stay the app's job. */
  // The long-range funds come from finance.longFunds (content.js).
  function meLongObj(f, key){
    var d = CT().longFunds(f).filter(function(x){return x.id===key;})[0];
    return d ? d.o : null;
  }
  // Israeli rows keep units in two scales: some per 100 shares (value = units × price in agorot), some per share
  // (value = units × price / 100). Shahar types real shares; this converts to and from the row's own scale.
  function meScale(x){
    if(x && x.price>0 && x.units>0 && x.value>0){ return x.value/(x.units*x.price) > 0.1 ? 100 : 1; }
    return 1;
  }
  function meEntities(f){
    var sm = f.shortMedium||{}, out = [];
    ((sm.ibkr&&sm.ibkr.holdings)||[]).forEach(function(h){ if(h.ticker && h.shares>0) out.push({k:'h:'+h.ticker, label:h.ticker+' (חו״ל)', a:h.shares, b:h.costBasis, la:'כמות', lb:'עלות ממוצעת $'}); });
    ((sm.bank&&sm.bank.securitiesBreakdown)||[]).forEach(function(x){ if(x.sid) out.push({k:'b:'+x.sid, label:(x.label||x.sid)+' (ישראל)', a:x.units!=null?Math.round(x.units*meScale(x)*100)/100:null, sc:meScale(x), b:x.costIls, la:'יחידות', lb:'עלות כוללת ₪'}); });
    ((f.shortTerm&&f.shortTerm.items)||[]).forEach(function(x){ if(x.sid) out.push({k:'s:'+x.sid, label:(x.label||x.sid)+' (קצר)', a:x.units!=null?Math.round(x.units*meScale(x)*100)/100:null, sc:meScale(x), b:x.costIls, la:'יחידות', lb:'עלות כוללת ₪'}); });
    CT().longFunds(f).forEach(function(d){ var o = d.o; out.push({k:'l:'+d.id, label:d.label+' (ארוך)', a:o.value, b:o.managementFee, la:'יתרה ₪', lb:'דמי ניהול'}); });
    return out;
  }
  function financeEditHTML(f){
    var ents = meEntities(f), me = f.manualEdits || {};
    var opts = ents.map(function(e){ return '<option value="'+esc(e.k)+'">'+esc(e.label)+'</option>'; }).join('');
    var first = ents[0] || {};
    var body = '<div class="add-task-row me-row">'
      + '<select name="meent">'+opts+'</select>'
      + '<input type="text" name="mea" placeholder="'+esc(first.la||'')+'" value="'+esc(first.a==null?'':String(first.a))+'" />'
      + '<input type="text" name="meb" placeholder="'+esc(first.lb||'')+'" value="'+esc(first.b==null?'':String(first.b))+'" />'
      + '<button type="button" data-action="mesave">שמור</button></div>';
    var pend = [];
    [['holdings','h','חו״ל'],['bank','b','ישראל'],['shortTerm','s','קצר'],['longTerm','l','ארוך']].forEach(function(g){
      var o = me[g[0]] || {};
      Object.keys(o).forEach(function(k){
        var e = o[k] || {}, parts = [];
        var nm = {shares:'כמות', unitsShown:'יחידות', value:'יתרה', costUsd:'עלות $', costIls:'עלות ₪', managementFee:'דמי ניהול', name:'שם', label:'שם'};
        Object.keys(nm).forEach(function(fk){ if(e[fk]!=null && e[fk]!=='') parts.push(nm[fk]+': '+e[fk]); });
        if(e.units!=null && e.unitsShown==null) parts.push('יחידות: '+e.units);
        pend.push('<li><b>'+esc(k)+'</b> <span class="fb-dim">('+g[2]+')</span> '+esc(parts.join(' · '))
          + ' <button type="button" class="fb-act-del" data-action="mecancel" data-g="'+g[0]+'" data-k="'+esc(k)+'" title="ביטול העריכה">✕</button></li>');
      });
    });
    body += pend.length ? '<div class="fb-rule">נערך ידנית, ממתין לכספת'+(me.at?' (מ-'+esc(me.at)+')':'')+':</div><ul class="me-pend">'+pend.join('')+'</ul>'
                        : '<div class="fb-rule">אין עריכות שממתינות לכספת.</div>';
    body += '<div class="fb-rule">עורכים כמות, עלות או יתרה; מחיר, שווי ורווח מחושבים לבד. העריכה גוברת על קובץ התיק עד שהסוכן מעביר אותה לכספת. נייר חדש נכנס דרך קובץ התיק בכספת.</div>';
    return '<div class="fb-grid">'+fbTile('fb-span12', 'עריכה ידנית', body)+'</div>';
  }
  function meNum(v){ v = String(v==null?'':v).replace(/[,\s₪$]/g,''); if(v==='') return null; var n = Number(v); return isFinite(n) ? n : null; }
  function meToday(){ return new Date().toLocaleDateString('he-IL', {day:'numeric', month:'numeric', year:'numeric'}); }
  function meStore(){ if(!STATE.finance) STATE.finance = {}; if(!STATE.finance.manualEdits) STATE.finance.manualEdits = {}; STATE.finance.manualEdits.at = meToday(); return STATE.finance.manualEdits; }
  function meApply(){ if(window.__DASH__.applyManual) STATE = window.__DASH__.applyManual(STATE); scheduleSave(); }

  /* The plan's values are edited in place: a value Shahar changes is kept in finance.planEdits and shown over
     the file's value until the finance agent copies it into the vault and clears it. */
  function planEd(f){
    var pe = f.planEdits || {}, has = function(k){ return Object.prototype.hasOwnProperty.call(pe, k); };
    return { has:has, none:planNone, val:function(k, v){ return has(k) ? pe[k] : v; }, ed:function(key, v, dir){
      var val = has(key) ? pe[key] : v;
      return '<span class="inline-edit fb-ed'+(has(key)?' fb-edited':'')+'" contenteditable="plaintext-only" dir="'+(dir||'rtl')+'" spellcheck="false" data-inline="planedit" data-pk="'+esc(key)+'" data-ph="—">'+(planNone(val)?'':esc(String(val)))+'</span>';
    } };
  }
  function planNone(v){ return v==null || v==='' || v==='-'; }
  function planStocks(f){
    var pl = f.plan || {};
    return ((pl.investments && pl.investments.items) || []).filter(function(x){ return x && x.ticker; });
  }

  // Gain since purchase and today, always side by side
  function twoStats(gain, gainPct, day, dayPct){
    var box = function(label, n, p){ return '<div><span>'+label+'</span>'+pctHTML(p)+amtHTML(n)+'</div>'; };
    return '<div class="fb-two">'+box('סך הכול ב-₪', gain, gainPct)+box('היום', day, dayPct)+'</div>';
  }
  /* The portfolio: one line per paper with five numbers (today, total, price, money in it, share of the portfolio).
     A tap opens five equal cells: what it was bought at, the gain in money, and the sell, review and exit prices.
     A level the price has reached is red. */
  var OPEN_HOLD = {};   // screen only, never saved
  var HOLD_HEAD = '<div class="fb-hr fb-hold-head"><span></span><span>היום</span><span>סה״כ</span><span>מחיר</span><span>שווי</span><span>מהתיק</span></div>';
  function holdRowFn(f, ib){
    var P = planEd(f), stocks = planStocks(f), none = '<span class="fb-no">—</span>';
    var num = function(n, cur){
      if(n==null || isNaN(n)) return none;
      return '<span dir="ltr">'+(cur||'')+Number(n).toLocaleString('en-US',{maximumFractionDigits: n < 100 ? 2 : (n < 1000 ? 1 : 0)})+'</span>'; };
    return function(h, total){
      var x = h.tk ? stocks.find(function(y){ return y.ticker===h.tk; }) : null, k = 'i:'+h.tk+':';
      var lv = x ? {target:P.val(k+'sellTarget', x.sellTarget), review:P.val(k+'review', x.review), exit:P.val(k+'exit', x.exit)} : {};
      var mark = CT().priceMark(h.price, lv);
      var gain = h.v!=null ? CT().gainIls(h.v, h.costIls, h.gain) : null;   // in shekels, by the bank's cost; the percent in the row follows the price
      var cell = function(label, v, hit){ return '<div'+(hit ? ' class="hit"' : '')+'><small>'+label+'</small>'+v+'</div>'; };
      var level = function(n){ return x ? P.ed(k+n, x[n], 'ltr') : none; };
      var nm = h.tk || h.short || h.name.replace(/^(קרן מחקה מדד|ETF מחקה מדד) /,'').replace(/ — .*$/,''), id = h.tk || h.name;
      return '<details class="fb-hold-row" data-hold="'+esc(id)+'"'+(OPEN_HOLD[id] ? ' open' : '')+'><summary class="fb-hr"><b>'+esc(nm)+'</b>'
        + pctHTML(h.day!=null && Math.abs(h.day)<0.05 ? 0 : h.day,1) + pctHTML(h.gain,1) + num(h.price) + (h.v!=null ? fmtK(h.v) : none)
        + (total && h.v!=null ? '<span dir="ltr">'+(h.v/total*100).toFixed(0)+'%</span>' : none)+'</summary>'
        + '<div class="fb-hd">'
        + cell(h.cur==='$' ? 'קנייה ב-$' : 'קנייה', num(h.avg)) + cell('רווח ב-₪', gain!=null ? signedK(gain) : none)
        + cell('מכירה', level('sellTarget'), mark==='target') + cell('בדיקה', level('review'), mark==='review' || mark==='exit') + cell('יציאה', level('exit'), mark==='exit')
        + '</div></details>';
    };
  }

  /* What comes next: only actions that are really planned, each with its amount, and the monthly amounts. */
  function financePlanHTML(f){
    var pl = f.plan;
    if(!pl) return '';
    var P = planEd(f), has = P.has, none = P.none, ed = P.ed, stocks = planStocks(f);
    // an open action: what, and only the fields that have a value
    var act = function(name, side, key, fields){
      return '<div class="fb-next"><div class="fb-next-t"><b>'+esc(name)+'</b><span class="'+(/מכיר|sell/i.test(side)?'down':'up')+'">'+esc(side)+'</span></div><div class="fb-next-f">'
        + fields.filter(function(x){ return !none(x[2]) || has(key+x[0]); }).map(function(x){ return '<span><small>'+x[1]+'</small>'+ed(key+x[0], x[2], x[3])+'</span>'; }).join('')+'</div></div>';
    };
    var acts = (pl.actions || []).map(function(x, i){
      return act(x.item||x.ticker||'', x.side||'', 'a:'+(x.id || x.item || i)+':', [['amount','סכום',x.amount,'ltr'],['units','כמות',x.units,'ltr'],['limit','מחיר',x.limit],['maxPrice','מקסימום',x.maxPrice,'ltr'],['sellTarget','יעד',x.sellTarget,'ltr'],['exitReview','יציאה / בדיקה',x.exitReview,'ltr'],['until','מתי',x.until]]);
    }).concat(stocks.filter(function(x){ return !none(x.secondLimit) && x.secondShares!==0; }).map(function(x){
      return act(x.ticker, 'קנייה, חצי שני', 'i:'+x.ticker+':', [['secondShares','כמות',x.secondShares,'ltr'],['secondLimit','מחיר',x.secondLimit,'ltr'],['amount','סכום',x.amount,'ltr'],['maxPrice','מקסימום',x.maxPrice,'ltr'],['until','מתי',x.when]]);
    })).concat((pl.pendingOrders || []).map(function(x){
      return '<div class="fb-next"><div class="fb-next-t"><b>'+esc(x.item||'')+'</b><span>'+esc(x.side||'')+', מחכה לברוקר</span></div><div class="fb-next-f">'
        + (x.units!=null ? '<span><small>כמות</small>'+esc(String(x.units))+'</span>' : '')+(x.valueIls!=null ? '<span><small>שווי</small>'+fmtK(Number(x.valueIls)||0)+'</span>' : '')+'</div></div>';
    }));
    var month = [];
    if(pl.medium && pl.medium.monthly) month.push(['לניירות ערך', pl.medium.monthly]);
    var sh = pl.short || pl.shortChannel;
    if(sh && sh.monthly) month.push(['לטווח הקצר', sh.monthly]);

    return fbTile('fb-span12 fb-plan2', 'פעולות קדימה',
        (acts.length ? acts.join('') : '<div class="fb-next fb-none">אין פעולה מתוכננת</div>')
      + (month.length ? '<h4>כל חודש</h4><div class="fb-month">'+month.map(function(m){ return '<div><span>'+m[0]+'</span><b>'+spMoney(m[1])+'</b></div>'; }).join('')+'</div>' : ''),
      pl.asOf ? '<span class="fb-title-note">עודכן '+esc(pl.asOf)+'</span>' : '');
  }

  /* ---------- DEBTS PAGE ---------- */
  // Debts (23.12.2026): one line per debt, name and amount. A tap opens the details, editing and closing the debt.
  var OPEN_DEBTS = {};   // screen only, never saved
  function debtItemHTML(d){
    var ce = ' contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-debt="'+d.id+'"';
    var isMoney = window.__DASH__.content.isMoneyDebt(d);
    var field = function(label, kind, val, ph){
      return '<div class="debt-f"><span>'+label+'</span><span class="inline-edit'+(val?'':' is-empty')+'"'+ce+' data-inline="'+kind+'" data-ph="'+ph+'">'+esc(val||'')+'</span></div>'; };
    return '<details class="debt-row" data-debtrow="'+d.id+'"'+(OPEN_DEBTS[d.id]?' open':'')+'><summary><span>'+esc(isMoney ? d.person : d.item)
      + (isMoney ? '' : '<small>'+esc(d.person)+'</small>')+'</span>'+(isMoney ? '<b class="num">'+esc(d.item)+'</b>' : '')+'</summary>'
      + '<div class="debt-body">'+field('שם','debtperson',d.person,'שם')+field(isMoney ? 'כמה' : 'מה','debtitem',d.item,isMoney ? '500 ₪' : 'ספר')+field('הערה','debtnote',d.note,'הערה…')
      + '<button type="button" class="debt-close" data-action="deldebt" data-debt="'+d.id+'">'+(isMoney ? 'הוסדר' : 'הוחזר')+', להוריד מהרשימה</button></div></details>';
  }

  function debtAddHTML(cls, title, owed, owes, itemPh){
    return '<details class="'+cls+' add-fold"><summary>'+title+'</summary><div class="add-task-row debt-add-row">'
          + '<select name="debtdir" aria-label="מי חייב">'+(itemPh==='ספר' ? '<option value="owes">'+owes+'</option><option value="owed">'+owed+'</option>' : '<option value="owed">'+owed+'</option><option value="owes">'+owes+'</option>')+'</select>'
          + '<input type="text" name="debtperson" placeholder="שם" />'
          + '<input type="text" name="debtitem" placeholder="'+itemPh+'" />'
          + '<input type="text" name="debtnote" placeholder="הערה (לא חובה)" />'
          + '<button type="button" data-action="adddebt">הוסף</button></div></details>';
  }
  // Borrowed things, on the tasks page: what to give back and what to get back.
  function borrowedHTML(state){
    var C = window.__DASH__.content, things = (state.debts||[]).filter(function(d){ return !C.isMoneyDebt(d); });
    var group = function(dir, title){
      var list = things.filter(function(d){ return d.direction===dir; });
      return list.length ? '<h3>'+title+'</h3><div class="h-box">'+list.map(debtItemHTML).join('')+'</div>' : ''; };
    return '<section class="h-area a-tasks borrowed"><div class="h-area-head"><h2>דברים שהושאלו</h2></div>'
      + group('owes', 'להחזיר') + group('owed', 'לקבל בחזרה') + debtAddHTML('', '+ דבר שהושאל', 'לקבל בחזרה', 'להחזיר', 'ספר')+'</section>';
  }

  function debtsPageHTML(state){
    var C = window.__DASH__.content;
    var group = function(dir, cls, title){
      var list = state.debts.filter(function(d){ return d.direction===dir && C.isMoneyDebt(d); }), sum = debtSumText(list);
      return '<section class="h-area '+cls+'"><div class="h-area-head"><h2>'+title+'</h2>'+(sum !== fmt(0) ? '<b class="debt-sum num">'+sum+'</b>' : '')+'</div><div class="h-box">'
        + (list.length ? list.map(debtItemHTML).join('') : '<div class="h-task"><span>אין כרגע</span></div>')+'</div></section>';
    };
    var html = '<div class="page-head"><h1>חובות</h1></div><div class="h-areas debts">'
      + group('owed', 'a-body', 'חייבים לי') + group('owes', 'a-tasks', 'אני חייב');
    html += debtAddHTML('h-area a-docs', '+ חוב חדש', 'חייבים לי', 'אני חייב', '500 ₪') + '</div>';
    return html;
  }

  /* ---------- LEISURE PAGE ----------
     notePlaceholder: the label of the second field (a book's author, a note), or null when there is none. */
  function leisureListHTML(sectionKey, title, addPlaceholder, notePlaceholder, items, emptyMsg, hasTamarMarker){
    var key = 'lz:'+sectionKey;
    var html = '<div class="panel leisure-section-group'+editCls(key)+'" data-section="'+sectionKey+'"'+foldAttr(key)+'>'
              + '<div class="panel-head"><span class="leisure-sec-drag" aria-hidden="true">⠿</span><h2>'+esc(title)+'</h2><span class="badge">'+items.length+'</span></div>';
    html += '<div class="panel-body">';
    if(items.length===0){
      html += '<div class="hc-empty" style="padding:14px 20px;">'+esc(emptyMsg)+'</div>';
    } else {
      html += '<ul class="tasks'+(sectionKey==='cooking'?' grid-list':'')+'" id="leisure-list-'+sectionKey+'">';
      items.forEach(function(it){
        var noteHTML = '';
        if(notePlaceholder){
          var ph = notePlaceholder;
          noteHTML = '<span class="leisure-note inline-edit inline-note'+(it.note?'':' is-empty')+'" contenteditable="plaintext-only" dir="rtl" spellcheck="false"'
                   + ' data-inline="leisurenote" data-section="'+sectionKey+'" data-item="'+it.id+'" data-ph="'+esc(ph)+'">'+esc(it.note||'')+'</span>';
        }
        var tamarBtnHTML = hasTamarMarker
          ? '<button class="tamar-btn '+(it.tamarLikes?'on':'')+'" data-action="toggletamar" data-section="'+sectionKey+'" data-item="'+it.id+'" title="גם תמר אוהבת את זה">'+(it.tamarLikes?'●':'○')+'</button>'
          : '';
        html += '<li data-task="'+it.id+'">'
              + '<span class="task-drag-handle" aria-hidden="true">⠿</span>'
              + '<span class="leisure-item-main" data-mainwrap="'+it.id+'">'
              +   '<span class="txt inline-edit" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="leisuretext" data-section="'+sectionKey+'" data-item="'+it.id+'" data-ph="טקסט">'+esc(it.text)+'</span>'
              +   noteHTML
              + '</span>'
              + tamarBtnHTML
              + '<button class="del-t-btn" data-action="delleisure" data-section="'+sectionKey+'" data-item="'+it.id+'" title="מחק">✕</button>'
              + '</li>';
      });
      html += '</ul>';
    }
    html += '</div><div class="panel-foot">'
          + addFold(esc(addPlaceholder.replace('…','')), '<div class="add-task-panel"><div class="add-task-row">'
          + '<input type="text" name="txt" placeholder="'+esc(addPlaceholder.replace('…',''))+'" />'
          + (notePlaceholder ? '<input type="text" name="note" placeholder="'+esc(notePlaceholder)+'" />' : '')
          + '<button data-action="addleisure" data-section="'+sectionKey+'" data-hasnote="'+(notePlaceholder?'1':'0')+'">הוסף</button></div></div>')
          + (items.length ? editBtn(key) : '')+'</div></div>';
    return html;
  }

  var LEISURE_SECTIONS = ['books','movies','travel','learning','cooking'];

  function getLeisureSectionOrder(state){
    var stored = state.leisureSectionOrder;
    if(!stored || !stored.length) return LEISURE_SECTIONS.slice();
    var order = stored.filter(function(k){ return LEISURE_SECTIONS.indexOf(k) !== -1; });
    LEISURE_SECTIONS.forEach(function(k){ if(order.indexOf(k)===-1) order.push(k); });
    return order;
  }

  function leisurePageHTML(state){
    var lz = state.leisure || {books:[],movies:[],travel:[],learning:[],cooking:[]};
    var html = backLink();
    html += '<div class="page-head"><h1>פנאי</h1></div>';
    var sectionDefs = {
      books: leisureListHTML('books', 'ספרים לקריאה', 'ספר חדש…', 'שם המחבר/ת', lz.books||[], 'אין ספרים ברשימה כרגע'),
      movies: leisureListHTML('movies', 'סרטים שמעניינים', 'סרט חדש…', null, lz.movies||[], 'אין סרטים ברשימה כרגע'),
      travel: leisureListHTML('travel', 'רעיונות לטיולים', 'רעיון טיול חדש…', null, lz.travel||[], 'אין רעיונות טיול ברשימה כרגע'),
      learning: leisureListHTML('learning', 'נושאים ללמידה', 'נושא חדש…', 'הערות (לא חובה)', lz.learning||[], 'אין נושאים ברשימה כרגע'),
      cooking: leisureListHTML('cooking', 'בישול', 'מתכון חדש…', 'הערה (לא חובה)', lz.cooking||[], 'אין מתכונים ברשימה כרגע', true)
    };
    html += '<div id="leisure-sections">';
    getLeisureSectionOrder(state).forEach(function(key){ html += sectionDefs[key]; });
    html += '</div>';
    return html;
  }

  /* ---------- SPORTS PAGE ---------- */
  function sportsPageHTML(state){
    var s = state.sports;
    var html = backLink();
    html += '<div class="page-head"><h1>כושר</h1></div>';
    html += workoutSummaryHTML(state);
    s.days.forEach(function(d){
      var key = 'day:'+d.id, ed = !!EDITING[key];
      html += '<div class="panel day-panel'+editCls(key)+'"'+foldAttr(key)+'><div class="panel-head"><span class="day-dot" style="background:'+dayColor(d.id, s)+';"></span><h2>'
            + (ed ? '<span class="inline-edit" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="dayname" data-day="'+d.id+'" data-ph="שם האימון">'+esc(d.name)+'</span>' : esc(d.name))+'</h2>'
            + '<span class="badge num">'+(d.lastDone||'')+'</span></div>'
            + '<button class="log-btn keep" data-action="logday" data-day="'+d.id+'">✓ סיימתי היום</button>'
            + '<div class="panel-body"><table class="ex"><tbody id="ex-body-'+d.id+'">';
      d.exercises.forEach(function(ex, exi){
        var key = d.id+'|'+exi;
        html += '<tr data-exi="'+exi+'">';
        html += '<td class="exmove"><button type="button" class="ex-drag-handle" title="גרור לשינוי סדר">⠿</button></td>';
        html += '<td class="exname" data-excell="'+key+'">'
              + '<span class="inline-edit" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="exname" data-day="'+d.id+'" data-ex="'+exi+'" data-ph="שם התרגיל">'+esc(ex.name)+'</span>'
              + '<span class="sr inline-edit inline-note'+(ex.setsReps?'':' is-empty')+'" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="exsr" data-day="'+d.id+'" data-ex="'+exi+'" data-ph="סטים/חזרות">'+esc(ex.setsReps||'')+'</span>'
              + '<button type="button" class="del-ex-btn" data-action="delex" data-day="'+d.id+'" data-ex="'+exi+'" title="מחק תרגיל">✕</button></td>';
        html += '<td class="exw" data-wcell="'+key+'">';
        if(ex.noWeight){
          html += '<span class="exw-none" tabindex="0" style="color:var(--text-muted);font-family:\'Rubik\',sans-serif;">ללא משקל</span>';
        } else {
          // Click the number to edit it (no separate button).
          html += '<span class="inline-edit exw-v" contenteditable="plaintext-only" inputmode="decimal" dir="ltr" spellcheck="false" data-inline="exw" data-day="'+d.id+'" data-ex="'+exi+'" data-ph="לא נרשם">'+(ex.lastWeight!=null?ex.lastWeight:'')+'</span>'+(ex.lastWeight!=null?' ק״ג':'')
                + '<span class="lastdate">'+(ex.lastDate?ex.lastDate:'')+'</span>';
        }
        html += exAltHTML(d.id, exi, ex);
        html += '</td>';
        html += '<td class="exyt"><a class="yt-link" href="'+ex.yt+'" target="_blank" rel="noopener">▶</a></td>';
        html += '</tr>';
      });
      html += '</tbody></table></div><div class="panel-foot">'
            + addFold('תרגיל חדש', '<div class="add-ex-panel"><div class="add-ex-row">'
            + '<input type="text" class="add-ex-name-input" placeholder="שם התרגיל" />'
            + '<input type="text" class="add-ex-sr-input" placeholder="סטים, למשל 4x10" />'
            + '<button type="button" data-action="addex" data-day="'+d.id+'">הוסף</button></div></div>')
            + (ed ? '<button type="button" class="soft-btn" data-action="delday" data-day="'+d.id+'">מחיקת האימון</button>' : '')
            + editBtn(key)+'</div></div>';
    });
    html += '<div class="panel panel-add">'+addFold('סוג אימון חדש', '<div class="add-ex-panel add-day-panel"><div class="add-ex-row">'
          + '<input type="text" class="add-ex-name-input add-day-name-input" placeholder="למשל: אימון בים" />'
          + '<button type="button" data-action="addday">הוסף</button></div></div>')+'</div>';
    html += workoutLogPanelHTML(state);
    html += runsPanelHTML(state);
    return html;
  }

  /* ---------- SPORTS: WORKOUT SUMMARY + RUNS ---------- */
  var DAY_COLORS = {upperA:'var(--cat-blue)', lowerB:'var(--cat-olive)', upperC:'var(--cat-violet)'};
  var DAY_PALETTE = ['var(--cat-blue)','var(--cat-olive)','var(--cat-violet)','var(--cat-teal)','var(--critical)','var(--warn)'];
  // Fixed colors for the original 3 days; any day added later gets a palette color by its position.
  function dayColor(dayId, sports){
    if(DAY_COLORS[dayId]) return DAY_COLORS[dayId];
    var days = ((sports || STATE.sports || {}).days) || [];
    var idx = days.findIndex(function(d){ return d.id===dayId; });
    return idx === -1 ? 'var(--accent)' : DAY_PALETTE[idx % DAY_PALETTE.length];
  }
  var RUN_COLOR = 'var(--cat-orange)';

  function dayLetter(name){
    var m = String(name||'').trim().match(/([A-Za-z])$/);
    return m ? m[1].toUpperCase() : String(name||'?').charAt(0).toUpperCase();
  }

  // Builds one entry per day for the last `numDays` days (oldest first, today last),
  // with the workout(s)/run(s) logged on that specific calendar day attached — this
  // is what lets the summary show, per day, whether a workout happened and which one.
  function buildDailyMarks(state, numDays){
    var s = state.sports;
    var out = [];
    var today = new Date(); today.setHours(0,0,0,0);
    for(var i=numDays-1;i>=0;i--){
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);   // calendar days: a clock change makes a day of 23 or 25 hours
      out.push({
        key: d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(),
        label: d.getDate()+'.'+(d.getMonth()+1),
        isToday: i===0,
        workouts: [],
        runs: []
      });
    }
    var byKey = {};
    out.forEach(function(o){ byKey[o.key] = o; });
    (s.workoutLog||[]).forEach(function(w){
      var dt = parseHeDate(w.date);
      if(!dt) return;
      var key = dt.getFullYear()+'-'+(dt.getMonth()+1)+'-'+dt.getDate();
      if(byKey[key]) byKey[key].workouts.push(w);
    });
    (s.runs||[]).forEach(function(r){
      var dt = parseHeDate(r.date);
      if(!dt) return;
      var key = dt.getFullYear()+'-'+(dt.getMonth()+1)+'-'+dt.getDate();
      if(byKey[key]) byKey[key].runs.push(r);
    });
    return out;
  }

  function workoutGraphSVG(days, opts){
    opts = opts || {};
    var compact = !!opts.compact;
    var n = days.length;
    var W = compact ? 320 : 680;
    var H = compact ? 60 : 130;
    var padX = compact ? 8 : 20;
    var baseY = H - (compact ? 12 : 28);
    var peakY = compact ? 12 : 26;
    var runY = compact ? 30 : 62;
    var stepX = n > 1 ? (W - padX*2) / (n-1) : 0;
    function xFor(i){ return padX + i*stepX; }
    function heightFor(day){
      if(day.workouts.length) return peakY;
      if(day.runs.length) return runY;
      return baseY;
    }
    var pts = days.map(function(d,i){ return xFor(i)+','+heightFor(d); }).join(' ');
    var svg = '<svg viewBox="0 0 '+W+' '+H+'" class="workout-graph-svg" preserveAspectRatio="xMidYMid meet">';
    svg += '<line x1="'+padX+'" y1="'+baseY+'" x2="'+(W-padX)+'" y2="'+baseY+'" style="stroke:var(--border);stroke-width:1;" />';
    svg += '<polyline points="'+pts+'" style="fill:none;stroke:var(--accent);stroke-width:'+(compact?1.5:2)+';stroke-linejoin:round;stroke-linecap:round;opacity:.5;" />';
    days.forEach(function(d,i){
      var x = xFor(i);
      if(d.isToday){
        svg += '<line x1="'+x+'" y1="2" x2="'+x+'" y2="'+(H-2)+'" style="stroke:var(--accent);stroke-width:1;stroke-dasharray:2,3;opacity:.35;" />';
      }
      if(d.runs.length && !d.workouts.length){
        svg += '<circle cx="'+x+'" cy="'+runY+'" r="'+(compact?4:6)+'" style="fill:'+RUN_COLOR+';"><title>ריצה · '+esc(d.label)+'</title></circle>';
      } else if(d.runs.length && d.workouts.length){
        svg += '<circle cx="'+x+'" cy="'+(peakY - (compact?8:16))+'" r="'+(compact?3:5)+'" style="fill:'+RUN_COLOR+';"><title>ריצה · '+esc(d.label)+'</title></circle>';
      }
      if(d.workouts.length){
        var w = d.workouts[d.workouts.length-1];
        var color = dayColor(w.dayId);
        var letter = dayLetter(w.dayName);
        var r = compact ? 7 : 12;
        svg += '<circle cx="'+x+'" cy="'+peakY+'" r="'+r+'" style="fill:'+color+';"><title>'+esc(w.dayName)+' · '+esc(d.label)+'</title></circle>';
        // Show the day letter (A/B/C) inside the peak dot even in the compact
        // (home-page mini) graph — Shahar said the mini version was "completely
        // empty, no text" and asked to see which workout it was, not just a dot.
        var letterFontSize = compact ? 8.5 : 12;
        var letterDy = compact ? 3 : 4.5;
        svg += '<text x="'+x+'" y="'+(peakY+letterDy)+'" text-anchor="middle" font-family="Heebo,sans-serif" font-size="'+letterFontSize+'" font-weight="700" style="fill:#fff;">'+esc(letter)+'</text>';
      } else if(!d.runs.length){
        svg += '<circle cx="'+x+'" cy="'+baseY+'" r="'+(compact?2:3)+'" style="fill:var(--border);" />';
      }
    });
    svg += '</svg>';
    return svg;
  }

  function workoutGraphLabelsHTML(days){
    return '<div class="workout-graph-labels">' + days.map(function(d){
      return '<span class="wgl'+(d.isToday?' today':'')+'">'+esc(d.label)+'</span>';
    }).join('') + '</div>';
  }

  function workoutGraphLegendHTML(state){
    var items = state.sports.days.map(function(d){ return {label:d.name, color: dayColor(d.id, state.sports)}; });
    items.push({label:'ריצה', color: RUN_COLOR});
    return '<div class="workout-graph-legend">' + items.map(function(it){
      return '<span class="wgl-item"><span class="dot" style="background:'+it.color+';"></span>'+esc(it.label)+'</span>';
    }).join('') + '</div>';
  }

  function homeSportsMiniHTML(state){
    var days = buildDailyMarks(state, 14);
    var activeDays = days.filter(function(d){ return d.workouts.length || d.runs.length; }).length;
    if(activeDays === 0){
      return '<div class="hc-empty">אין אימונים רשומים ב-14 הימים האחרונים</div>';
    }
    var html = '<div class="workout-graph-wrap compact">' + workoutGraphSVG(days, {compact:true});
    html += workoutGraphLabelsHTML(days).replace('class="workout-graph-labels"', 'class="workout-graph-labels compact-labels"');
    html += '</div>';
    return html;
  }

  function workoutSummaryHTML(state){
    var days = buildDailyMarks(state, 14);
    var activeDays = days.filter(function(d){ return d.workouts.length || d.runs.length; }).length;
    var html = '<div class="panel"><div class="panel-head"><h2>14 הימים האחרונים</h2><span class="badge">'+activeDays+' ימים פעילים</span></div>';
    html += '<div class="panel-body workout-graph-wrap">';
    if(activeDays === 0){
      html += '<div class="hc-empty">עוד אין אימונים בשבועיים האחרונים</div>';
    } else {
      html += workoutGraphSVG(days, {compact:false});
      html += workoutGraphLabelsHTML(days);
      html += workoutGraphLegendHTML(state);
    }
    html += '</div></div>';
    return html;
  }

  function fmtPace(minutes, km){
    if(!km) return '—';
    var paceMin = minutes / km;
    var mm = Math.floor(paceMin);
    var ss = Math.round((paceMin - mm) * 60);
    if(ss === 60){ mm += 1; ss = 0; }
    return mm + ':' + (ss<10?'0':'') + ss + ' דק׳/ק״מ';
  }

  function heDay(iso){ var p = iso.split('-'); return parseInt(p[2],10)+'.'+parseInt(p[1],10)+'.'+p[0]; }
  function todayIsoDate(){
    var now = new Date();
    var mm = (now.getMonth()+1); var dd = now.getDate();
    return now.getFullYear()+'-'+(mm<10?'0':'')+mm+'-'+(dd<10?'0':'')+dd;
  }

  function workoutLogPanelHTML(state){
    var log = (state.sports.workoutLog||[]).slice().sort(function(a,b){
      var da = parseHeDate(a.date), db = parseHeDate(b.date);
      return (db?db.getTime():0) - (da?da.getTime():0);
    });
    var html = '<div class="panel'+editCls('wlog')+'"'+foldAttr('wlog')+'><div class="panel-head"><h2>יומן אימונים</h2><span class="badge">'+log.length+'</span></div>';
    html += '<div class="panel-body">';
    if(log.length === 0){
      html += '<div class="hc-empty" style="padding:14px 18px;">עוד אין אימונים ביומן</div>';
    } else {
      log.forEach(function(w){
        html += '<div class="run-row">';
        html += '<div class="run-row-head"><span class="run-date">'+esc(w.dayName)+'</span>'
              + '<span class="run-meta" data-wldatecell="'+w.id+'">'+esc(w.date)+'</span>'
              + '<button type="button" class="edit-w-btn" data-action="editwl" data-wl="'+w.id+'" title="ערוך תאריך">✎</button>'
              + '<button type="button" class="run-del" data-action="delwl" data-wl="'+w.id+'" title="מחק רשומה">✕</button></div>';
        html += '</div>';
      });
    }
    html += '</div><div class="panel-foot">'+addFold('רישום אימון', '<div class="runs-form"><div class="runs-form-row">'
          + '<select name="wlday">'
          + state.sports.days.map(function(d){return '<option value="'+d.id+'">'+esc(d.name)+'</option>';}).join('')
          + '</select>'
          + '<input type="date" name="wldate" value="'+todayIsoDate()+'" />'
          + '<button type="button" data-action="addwl">הוסף</button>'
          + '</div></div>')+editBtn('wlog')+'</div></div>';
    return html;
  }

  function runsPanelHTML(state){
    var runs = (state.sports.runs||[]).slice().sort(function(a,b){
      var da = parseHeDate(a.date), db = parseHeDate(b.date);
      return (db?db.getTime():0) - (da?da.getTime():0);
    });
    var maxKm = Math.max.apply(null, runs.map(function(r){return r.km;}).concat([1]));
    var html = '<div class="panel'+editCls('runs')+'"'+foldAttr('runs')+'><div class="panel-head"><h2>ריצות</h2><span class="badge">'+runs.length+'</span></div>';
    html += '<div class="panel-body">';
    if(runs.length === 0){
      html += '<div class="hc-empty" style="padding:14px 18px;">עוד אין ריצות</div>';
    } else {
      runs.forEach(function(r){
        var pct = maxKm ? (r.km / maxKm * 100) : 0;
        html += '<div class="run-row">';
        html += '<div class="run-row-head"><span class="run-date">'+esc(r.date)+'</span><span class="run-meta">'+r.km+' ק״מ · '+r.minutes+' דק׳ · '+fmtPace(r.minutes, r.km)+'</span>'
              + '<button type="button" class="run-del" data-action="delrun" data-run="'+r.id+'" title="מחק ריצה">✕</button></div>';
        html += '<div class="bar-track"><div class="bar-fill" style="width:'+pct+'%;background:'+RUN_COLOR+';"></div></div>';
        html += '</div>';
      });
    }
    html += '</div><div class="panel-foot">'+addFold('ריצה חדשה', '<div class="runs-form"><div class="runs-form-row">'
          + '<input type="date" name="rundate" value="'+todayIsoDate()+'" />'
          + '<input type="number" step="0.1" min="0" name="runkm" placeholder="ק״מ" />'
          + '<input type="number" step="1" min="0" name="runmin" placeholder="דקות" />'
          + '<button type="button" data-action="addrun">הוסף</button>'
          + '</div></div>')+editBtn('runs')+'</div></div>';
    return html;
  }

  /* ---------- SORTIES PAGE (גיחות) ----------
     Squadron training days: date, crew, and the sorties in each (day / night / simulator) with
     free-text qualifications. Data: STATE.sorties (see sorties.js); totals from window.__DASH__.sortieStats. */
  var SRT_KIND = {day:{l:'יום', c:'var(--warn)'}, night:{l:'לילה', c:'var(--cat-violet)'}, sim:{l:'מאמן', c:'var(--cat-teal)'}};
  var SRT_CREW = [['copilot','טייס משנה'],['captain','קברניט'],['mm1','מ״מ 1'],['mm2','מ״מ 2']];
  var SRT_STANDBY = {short:'כוננות קצרה', long:'כוננות 120'};
  // One type per date (Shahar, 15.12.2026): אימונים / מאמן (1 credit day, 2 with a night landing after midnight)
  // or כוננות קצרה / כוננות 120 (2 days, a following standby day adds 1). Training vs sim is only a label.
  var SRT_DAYTYPE = {train:'אימונים', sim:'מאמן', short:'כוננות קצרה', long:'כוננות 120'};
  var SRT_DAYTYPE_ORDER = ['train','sim','short','long'];
  function srtDayType(carrier, withFl){
    if(SRT_STANDBY[carrier.standby]) return carrier.standby;
    if(carrier.dayKind==='train' || carrier.dayKind==='sim') return carrier.dayKind;
    var fl = []; withFl.forEach(function(d){ fl = fl.concat(d.flights||[]); });
    return fl.length && fl.every(function(f){ return f && f.kind==='sim'; }) ? 'sim' : 'train';
  }
  // Data lives in STATE.army.sorties (צבא); older copies in STATE.sorties until boot.js moves them.
  function srtRoot(state){ return (state.army && state.army.sorties) || state.sorties; }
  function srtData(state){
    var s = srtRoot(state) || {};
    if(!s.days) s.days = [];
    return s;
  }
  function srtEnsure(){
    var s = srtRoot(STATE);
    if(!s){ s = STATE.sorties = {days:[]}; }
    if(!s.days) s.days = [];
    return s;
  }
  function srtFind(id){ return srtEnsure().days.find(function(d){ return d.id===id; }); }
  function srtDate(iso){ if(!iso) return ''; var p = String(iso).split('-'); return p.length===3 ? parseInt(p[2],10)+'.'+parseInt(p[1],10)+'.'+p[0].slice(2) : String(iso); }
  function srtAgo(n){ return n==null ? '' : n===0 ? 'היום' : n===1 ? 'אתמול' : 'לפני '+n+' ימים'; }
  var SRT_UI = {back:0}; // which period the page shows: 0 current, 1 previous (this device only)
  function srtDayCount(days){ var o = {}; days.forEach(function(d){ o[d.date||d.id] = 1; }); return Object.keys(o).length; }
  function srtStats(state, back){ return window.__DASH__.sortieStats(srtData(state), null, back||0); }
  function srtTile(label, n, goal, sub){
    var cls = goal==null ? '' : (n>=goal ? ' dz-ok' : ' dz-warn');
    return '<div class="stat-tile"><div class="n'+cls+'">'+n+(goal!=null?' / '+goal:'')+'</div><div class="l">'+label+'</div>'+(sub?'<div class="l2">'+sub+'</div>':'')+'</div>';
  }

  function sortiesPageHTML(state){
    var s = srtData(state), st = srtStats(state, SRT_UI.back), g = st.goals;
    var names = [srtStats(state, 0).period.name, srtStats(state, 1).period.name];
    var html = backLink();
    html += '<div class="page-head"><h1>גיחות</h1></div>';
    html += '<div class="panel"><div class="panel-head"><h2>'+'תקופה '+esc(st.period.name)+'</h2>'
          + '<div class="srt-switch">'
          + '<button type="button" class="'+(SRT_UI.back===0?'on':'')+'" data-action="srtper" data-back="0">'+esc(names[0])+'</button>'
          + '<button type="button" class="'+(SRT_UI.back===1?'on':'')+'" data-action="srtper" data-back="1">'+esc(names[1])+'</button>'
          + '</div></div><div class="panel-body h-bars">'+hBar('גיחות', st.flights, g.flights)+hBar('לילה', st.night, g.night)+hBar('מאמן', st.sim, g.sim)+hBar('ימי זכאות', st.credit, g.days)+'</div><div class="stat-tiles">'
      + srtTile('גיחה אחרונה', st.lastFlight ? srtDate(st.lastFlight) : '—', null, srtAgo(st.sinceFlight))
      + srtTile('לילה אחרון', st.lastNight ? srtDate(st.lastNight) : '—', null, srtAgo(st.sinceNight))
      + '</div></div>';
    var days = s.days.filter(function(d){
      var inP = window.__DASH__.dayPeriodName(d) === st.period.name;
      return inP || (!SRT_UI.back && !/^\d{4}-\d{2}-\d{2}$/.test(String(d.date||'')));
    }).sort(function(a,b){ return String(b.date||'') < String(a.date||'') ? -1 : String(b.date||'') > String(a.date||'') ? 1 : 0; });
    var shares = window.__DASH__.creditShares(s.days, st.period.name);
    html += '<div class="panel"><div class="panel-head"><h2>ימי אימון וכוננות</h2><span class="badge">'+srtDayCount(days)+'</span></div>';
    html += addFold('יום חדש', '<div class="runs-form"><div class="runs-form-row"><input type="date" name="srtdate" value="'+todayIsoDate()+'" />'
          + '<button type="button" data-action="srtaddday">יום אימון</button>'
          + '<button type="button" data-action="srtaddday" data-standby="short">יום כוננות</button></div></div>');
    html += '<div class="panel-body">';
    if(!days.length) html += '<div class="hc-empty" style="padding:14px 18px;">אין ימים בתקופה '+esc(st.period.name)+'</div>';
    // One parent card per date (Shahar, 15.12.2026): the date, its standby and its credit days on top,
    // and inside it a small box for each crew / group of sorties logged that day.
    var groups = [], byDate = {};
    days.forEach(function(d){
      var key = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date||'')) ? d.date : 'x_'+d.id;
      if(!byDate[key]){ byDate[key] = {date:d.date, list:[]}; groups.push(byDate[key]); }
      byDate[key].list.push(d);
    });
    groups.forEach(function(g, gi){
      // The last six days are on the page, the rest wait under one line.
      if(gi === 6 && groups.length > 8) html += '<div class="srt-older"'+foldAttr('srt:older')+'><div class="srt-sum"><span>עוד '+(groups.length-6)+' ימים</span></div>';
      var withFl = g.list.filter(function(d){ return (d.flights||[]).length; });
      var sbEntry = g.list.find(function(d){ return SRT_STANDBY[d.standby]; });
      var carrier = sbEntry || withFl[0] || g.list[0];
      var dtype = srtDayType(carrier, withFl);
      var credit = g.list.reduce(function(a, d){ return a + (shares[d.id]||0); }, 0);
      var per = g.list.find(function(d){ return d.period; });
      var cnt = {day:0, night:0, sim:0};
      withFl.forEach(function(d){ d.flights.forEach(function(f){ cnt[SRT_KIND[f.kind] ? f.kind : 'day']++; }); });
      var sum = ['day','night','sim'].filter(function(k){ return cnt[k]; }).map(function(k){ return cnt[k]+' '+SRT_KIND[k].l; }).join(' · ');
      html += '<div class="srt-day"'+foldAttr('srt:'+(g.date||g.list[0].id))+'><div class="srt-sum"><b class="num">'+esc(srtDate(g.date))+'</b><span>'+SRT_DAYTYPE[dtype]+(sum ? '<small>'+sum+'</small>' : '')+'</span></div>';
      html += '<div class="srt-head"><span class="srt-date inline-edit" contenteditable="plaintext-only" dir="ltr" spellcheck="false" data-inline="srtdate" data-srt="'+carrier.id+'" data-group="'+esc(g.date||'')+'" data-ph="תאריך">'+esc(srtDate(g.date))+'</span>'
            + (per ? '<span class="srt-out">נספר בתקופה '+esc(per.period)+'</span>' : '')
            + '<button type="button" class="srt-standby on srt-t-'+dtype+'" data-action="srtstandby" data-srt="'+carrier.id+'" data-type="'+dtype+'" title="סוג היום: אימונים / מאמן / כוננות קצרה (בטייסת) / כוננות 120 (בבית). לחיצה מחליפה">'+SRT_DAYTYPE[dtype]+'</button>'
            + (credit ? '<span class="srt-credit">'+(credit===1?'יום זכאות אחד':credit+' ימי זכאות')+'</span>' : '')
            + '<button type="button" class="del-ex-btn" data-action="srtdeldate" data-group="'+esc(g.date||'')+'" data-srt="'+g.list[0].id+'" title="מחק את כל היום">✕</button></div>';
      if(!withFl.length) html += '<div class="srt-none">'+(sbEntry ? 'יום כוננות, בלי גיחות' : 'אין גיחות ביום הזה')+'</div>';
      var boxes = withFl.length ? withFl : (sbEntry ? [] : [g.list[0]]);
      boxes.forEach(function(d){
        html += '<div class="srt-box">';
        if(withFl.length > 1 || (d.flights||[]).length) html += '<button type="button" class="del-ex-btn srt-box-del" data-action="srtdelday" data-srt="'+d.id+'" title="מחק את הגיחות של הצוות הזה">✕</button>';
        html += '<div class="srt-crew">';
        SRT_CREW.forEach(function(c){
          var v = d[c[0]] || '';
          html += '<div class="srt-crew-f"><span class="srt-lbl">'+c[1]+'</span><span class="inline-edit'+(v?'':' srt-empty')+'" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="srtcrew" data-srt="'+d.id+'" data-f="'+c[0]+'" data-ph="—">'+esc(v)+'</span></div>';
        });
        html += '</div><div class="srt-flights">';
        (d.flights||[]).forEach(function(f, i){
          var k = SRT_KIND[f.kind] ? f.kind : 'day';
          html += '<div class="srt-flight"><button type="button" class="srt-kind" style="background:'+SRT_KIND[k].c+';" data-action="srtkind" data-srt="'+d.id+'" data-fl="'+i+'" title="החלף סוג">'+SRT_KIND[k].l+'</button>'
                + (k==='night' ? '<span class="inline-edit srt-landing'+(f.landing?'':' srt-empty')+'" contenteditable="plaintext-only" dir="ltr" spellcheck="false" data-inline="srtlanding" data-srt="'+d.id+'" data-fl="'+i+'" data-ph="נחיתה" title="שעת נחיתה, למשל 00:40">'+esc(f.landing||'')+'</span>' : '')
                + '<span class="inline-edit srt-quals" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="srtquals" data-srt="'+d.id+'" data-fl="'+i+'" data-ph="כשירויות">'+esc(f.quals||'')+'</span>'
                + '<button type="button" class="del-ex-btn" data-action="srtdelfl" data-srt="'+d.id+'" data-fl="'+i+'" title="מחק גיחה">✕</button></div>';
        });
        html += '</div>';
        html += '<div class="srt-note-row"><span class="inline-edit inline-note srt-note'+(d.note?'':' is-empty')+'" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="srtnote" data-srt="'+d.id+'" data-ph="הערה">'+esc(d.note||'')+'</span></div>';
        html += '<div class="srt-add">'
              + '<button type="button" data-action="srtaddfl" data-srt="'+d.id+'" data-kind="day">+ יום</button>'
              + '<button type="button" data-action="srtaddfl" data-srt="'+d.id+'" data-kind="night">+ לילה</button>'
              + '<button type="button" data-action="srtaddfl" data-srt="'+d.id+'" data-kind="sim">+ מאמן</button></div>';
        html += '</div>';
      });
      if(sbEntry && !withFl.length && sbEntry.note) html += '<div class="srt-note-row"><span class="inline-edit inline-note srt-note" contenteditable="plaintext-only" dir="rtl" spellcheck="false" data-inline="srtnote" data-srt="'+sbEntry.id+'" data-ph="הערה">'+esc(sbEntry.note)+'</span></div>';
      if(withFl.length || sbEntry) html += '<div class="srt-add"><button type="button" data-action="srtaddcrew" data-group="'+esc(g.date||'')+'">+ צוות / גיחות נוספות ביום הזה</button></div>';
      html += '</div>';
    });
    if(groups.length > 8) html += '</div>';
    html += '</div></div>';
    return html;
  }

  function homeSortiesCard(state){
    var st = srtStats(state, 0), g = st.goals;
    var html = '<a class="home-card" href="#sorties"><div class="hc-head"><h2>גיחות · '+esc(st.period.name)+'</h2><span class="arrow">‹</span></div><div class="hc-body">';
    html += '<div class="hc-task-row"><span>גיחות</span><span class="v num">'+st.flights+' / '+g.flights+'</span></div>';
    html += '<div class="hc-task-row"><span>מתוכן לילה</span><span class="v num">'+st.night+' / '+g.night+'</span></div>';
    html += '<div class="hc-task-row"><span>מאמן</span><span class="v num">'+st.sim+' / '+g.sim+'</span></div>';
    html += '<div class="hc-task-row"><span>ימי זכאות</span><span class="v num">'+st.credit+' / '+g.days+'</span></div>';
    if(st.lastFlight) html += '<div class="hc-task-row"><span>גיחה אחרונה</span><span class="v num">'+srtDate(st.lastFlight)+'<span class="hc-sub"> · '+srtAgo(st.sinceFlight)+'</span></span></div>';
    html += '</div></a>';
    return html;
  }

  function bindSorties(){
    // Keep only the current and previous period: older days are removed once, on any screen.
    var sroot = srtRoot(STATE);
    if(sroot && sroot.days){
      var kept = window.__DASH__.prunePast(sroot.days);
      if(kept.length !== sroot.days.length){ sroot.days = kept; scheduleSave(); return; }
    }
    document.querySelectorAll('[data-action="srtper"]').forEach(function(btn){
      btn.addEventListener('click', function(){ SRT_UI.back = parseInt(btn.getAttribute('data-back'),10) || 0; render(); });
    });
    document.querySelectorAll('[data-action="srtaddday"]').forEach(function(add){ add.addEventListener('click', function(){
      var inp = document.querySelector('input[name="srtdate"]');
      var iso = inp && inp.value ? inp.value : todayIsoDate();
      if(iso < window.__DASH__.keepFrom()){ alert('אפשר להוסיף רק ימים מהתקופה הנוכחית או מהקודמת.'); return; }
      SRT_UI.back = iso < srtStats(STATE, 0).period.start ? 1 : 0;
      var nd = {id:'srt_'+Date.now()+'_'+Math.floor(Math.random()*1000), date:iso, copilot:'', captain:'', mm1:'', mm2:'', flights:[]};
      if(this.getAttribute('data-standby')) nd.standby = this.getAttribute('data-standby');
      OPEN_FOLDS['srt:'+iso] = true; OPEN_FOLDS['srt:older'] = true;
      var d0 = this.closest('.add-fold'); if(d0) d0.open = false;
      // The day is already there and empty: open it instead of adding a second one.
      if(!nd.standby && srtEnsure().days.some(function(x){ return x.date === iso; })){ render(); toast('היום הזה כבר ברשימה'); return; }
      srtEnsure().days.push(nd);
      scheduleSave();
    }); });
    document.querySelectorAll('[data-action="srtdeldate"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var grp = btn.getAttribute('data-group'), root = srtEnsure();
        if(!confirm('למחוק את כל היום '+srtDate(grp)+', כולל הגיחות והכוננות?')) return;
        var one = btn.getAttribute('data-srt');
        root.days = root.days.filter(function(x){ return grp ? x.date !== grp : x.id !== one; });
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="srtaddcrew"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var grp = btn.getAttribute('data-group'); if(!grp) return;
        srtEnsure().days.push({id:'srt_'+Date.now()+'_'+Math.floor(Math.random()*1000), date:grp, copilot:'', captain:'', mm1:'', mm2:'', flights:[{kind:'day', quals:''}]});
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="srtdelday"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var d = srtFind(btn.getAttribute('data-srt'));
        if(!d || !confirm('למחוק את הגיחות של הצוות הזה ב-'+srtDate(d.date)+'?')) return;
        var root = srtEnsure();
        root.days = root.days.filter(function(x){ return x !== d; });
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="srtaddfl"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var d = srtFind(btn.getAttribute('data-srt')); if(!d) return;
        if(!d.flights) d.flights = [];
        d.flights.push({kind:btn.getAttribute('data-kind'), quals:''});
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="srtkind"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var d = srtFind(btn.getAttribute('data-srt')); if(!d) return;
        var f = (d.flights||[])[parseInt(btn.getAttribute('data-fl'),10)]; if(!f) return;
        var order = ['day','night','sim'];
        f.kind = order[(order.indexOf(f.kind)+1) % order.length];
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="srtstandby"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var d = srtFind(btn.getAttribute('data-srt')); if(!d) return;
        var cur = btn.getAttribute('data-type') || 'train';
        var next = SRT_DAYTYPE_ORDER[(SRT_DAYTYPE_ORDER.indexOf(cur)+1) % SRT_DAYTYPE_ORDER.length];
        if(SRT_STANDBY[next]){ d.standby = next; delete d.dayKind; }
        else { delete d.standby; d.dayKind = next; }
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="srtdelfl"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var d = srtFind(btn.getAttribute('data-srt')); if(!d) return;
        var at = parseInt(btn.getAttribute('data-fl'),10), gone = d.flights.splice(at, 1)[0];
        scheduleSave();
        if(gone) toast('הגיחה נמחקה', 'ביטול', function(){
          var d2 = srtFind(d.id); if(!d2) return;
          d2.flights = d2.flights || []; d2.flights.splice(Math.min(at, d2.flights.length), 0, gone); scheduleSave();
        });
      });
    });
  }

  /* ---------- APARTMENT PAGE ----------
     Everything is data: state.property (see content.js), finance.realEstate, the tasks of its category, its documents. */
  function propertyPageHTML(state){
    var C = window.__DASH__.content, pr = C.propertyInfo(state), iso = todayIsoDate();
    if(!pr) return documentsPageHTML(state);
    var re = (state.finance && state.finance.realEstate) || {}, order = getCategoryOrder(state);
    var money = function(n){ return n==null ? '—' : '<span dir="ltr">'+(n<0?'−':'')+Math.abs(Math.round(n)).toLocaleString('en-US')+'</span>'; };
    var dmy = function(d){ return Number(d.slice(8))+'.'+Number(d.slice(5,7))+'.'+d.slice(0,4); };
    var html = backLink() + '<div class="page-head"><h1>'+esc(pr.name)+'</h1></div><div class="h-areas p-areas">';
    html += hArea('a-body', 'money', 'כסף', '#finance', 'לפיננסים', '<div class="h-three">'
      + hTile('#finance', 'שכירות', money(re.monthlyRent), ['₪ לחודש']) + hTile('#finance', 'משכנתא', money(re.monthlyMortgage), ['₪ לחודש'])
      + hTile('#finance', 'הפרש', money(re.monthlyNet), ['₪ לחודש'])+'</div>');
    if(pr.dates.length) html += '<section class="h-area a-fly"><div class="h-area-head"><span class="h-area-ic">'+hIcon('bell',19)+'</span><h2>תאריכים</h2></div><div class="h-box">'
      + pr.dates.map(function(d){ return '<div class="h-task"><span>'+esc(d.name)+(d.note?'<small>'+esc(d.note)+'</small>':'')+'</span><em class="num">'+(d.date ? dmy(d.date) : 'חסר תאריך')+'</em></div>'; }).join('')+'</div></section>';
    html += '<section class="h-area a-tasks p-wide"><div class="h-area-head"><span class="h-area-ic">'+hIcon('tasks',19)+'</span><h2>משימות</h2><span class="h-area-more num">'+pr.tasks.length+'</span></div><div class="h-box">'
      + (pr.tasks.length ? '<ul class="tasks task-list">'+pr.tasks.map(function(t){ return taskRowHTML(t, order, false); }).join('')+'</ul>' : '<div class="h-task"><span>אין משימות פתוחות</span></div>')+'</div>'
      + (pr.taskCat ? '<details class="add-fold"><summary>+ משימה חדשה</summary><div class="add-task-row"><input type="text" name="txt" placeholder="מה צריך לעשות" /><input type="hidden" name="cat" value="'+esc(pr.taskCat)+'" /><input type="date" name="due" aria-label="תאריך (לא חובה)" /><button data-action="addtask">הוסף</button></div></details>' : '')+'</section>';
    if(pr.docs.length) html += '<section class="h-area a-docs p-wide"><div class="h-area-head"><span class="h-area-ic">'+hIcon('doc',19)+'</span><h2>מסמכים</h2></div><div class="h-box doc-list">'+pr.docs.map(function(d){ return docRowHTML(d, iso); }).join('')+'</div></section>';
    return html+'</div>';
  }

  /* ---------- DOCUMENTS PAGE (מסמכים) ----------
     Links to files in Shahar's private Drive. The list is data (state.documents, see content.js), never code. */
  function docRowHTML(d, iso){
    var C = window.__DASH__.content, sub = [];
    if(d.expires){
      var n = C.daysUntil(d.expires, iso);
      sub.push((n < 0 ? 'פג ב-' : 'בתוקף עד ')+Number(d.expires.slice(8))+'.'+Number(d.expires.slice(5,7))+'.'+d.expires.slice(0,4));
    }
    if(d.note) sub.push(esc(d.note));
    return '<a class="h-row" href="'+esc(d.url)+'" target="_blank" rel="noopener noreferrer">'+hIcon('doc',22)
      + '<span class="h-row-t"><span class="t">'+esc(d.name)+'</span>'+(sub.length ? '<span class="s">'+sub.join(' · ')+'</span>' : '')+'</span>'+hIcon('chev',18)+'</a>';
  }
  function documentsPageHTML(state){
    var groups = window.__DASH__.content.documentGroups(state);
    var html = backLink() + '<div class="page-head"><h1>מסמכים</h1></div>';
    if(!groups.length) html += '<div class="panel"><div class="hc-empty" style="padding:14px 18px;">עוד אין מסמכים</div></div>';
    groups.forEach(function(g){
      html += '<div class="panel"><div class="panel-head"><h2>'+esc(g.name)+'</h2></div><div class="doc-list">';
      g.items.forEach(function(d){
        html += docRowHTML(d, todayIsoDate());
      });
      html += '</div></div>';
    });
    return html;
  }

  /* ---------- PLANTS PAGE (צמחים) ----------
     Each plant: photo, recommended weekday(s) for watering, and "when did I last water it".
     Everything is data (leisure.plants, leisure.plantPhotos, leisure.plantWater; see plants.js): plants are
     added or removed with a dashboard-inbox file, never by editing this code. */
  function pltApi(){ return window.__DASH__.plants; }
  function pltLog(state){ return (state.leisure && state.leisure.plantWater) || {}; }
  function pltSetLog(log){ if(!STATE.leisure) STATE.leisure = {}; STATE.leisure.plantWater = log; }
  function pltDate(iso){ var p = String(iso).split('-'); return parseInt(p[2],10)+'.'+parseInt(p[1],10); }
  function pltAgo(n){ return n===0 ? 'היום' : n===1 ? 'אתמול' : 'לפני '+n+' ימים'; }
  function pltOrder(list){ return list.slice().sort(function(a,b){ return 'swm'.indexOf(a.g) - 'swm'.indexOf(b.g); }); }

  function plantCardHTML(p, log, today, state){
    var A = pltApi(), st = A.plantStatus(p, log, today), grp = A.PLANT_GROUPS[p.g];
    var days = p.days.map(function(d){ return '<span class="plt-day'+(st.today?' on':'')+'">'+A.WEEKDAYS[d]+'</span>'; }).join('');
    var html = '<div class="plt-card'+(st.due?' due':'')+'" style="--plt:'+grp.color+'">';
    var photo = A.plantPhoto(state, p);
    html += photo ? '<img class="plt-img" src="'+esc(photo)+'" alt="" loading="lazy">' : '<div class="plt-img plt-noimg">🪴</div>';
    html += '<div class="plt-body"><div class="plt-name">'+esc(p.name)+'</div>';
    html += '<div class="plt-meta"><span class="plt-freq">💧 '+esc(p.freq)+'</span>'+days+'</div>';
    html += '<div class="plt-note">'+esc(p.note)+'</div>';
    var dates = A.plantDates(log, p.id);
    html += '<div class="plt-btns">'
          + (st.wateredToday ? '<span class="plt-done">✓ הושקה היום</span>'
                             : '<button type="button" class="plt-water" data-action="pltwater" data-plant="'+p.id+'">השקיתי</button>')
          // The last watering is always shown (Shahar, 27.11.2026), no button to open it.
          + (st.wateredToday ? '' : '<span class="plt-last">'+(dates.length ? pltAgo(st.since)+', '+pltDate(dates[0]) : 'עוד לא נרשמה השקיה')+'</span>')
          + (dates.length ? '<button type="button" class="plt-undo" data-action="pltundo" data-plant="'+p.id+'" data-date="'+dates[0]+'">מחק השקיה</button>' : '')
          + '</div>';
    html += '</div></div>';
    return html;
  }

  function plantsPageHTML(state){
    var A = pltApi(), log = pltLog(state), today = todayIsoDate();
    var wd = new Date().getDay();
    var plants = A.plantList(state), due = A.dueToday(plants, log, today);
    var html = backLink();
    html += '<div class="page-head"><h1>בית</h1></div>';
    html += '<div class="panel plt-today"><div class="panel-head"><h2>להשקות היום</h2><span class="badge">'+due.length+'</span></div><div class="panel-body plt-today-body">';
    if(!due.length) html += '<div class="hc-empty">אין צמחים להשקות היום 🌿</div>';
    else {
      html += '<div class="plt-today-list">'+due.map(function(p){ return '<span class="plt-chip" style="--plt:'+A.PLANT_GROUPS[p.g].color+'">'+esc(p.name)+'</span>'; }).join('')+'</div>';
      html += '<button type="button" class="plt-water plt-all" data-action="pltall">השקיתי את כולם</button>';
    }
    html += '</div></div>';
    if(!plants.length) html += '<div class="panel"><div class="hc-empty" style="padding:14px 18px;">עוד אין צמחים בנתונים. Claude מוסיף ומוריד צמחים דרך קובץ עדכון (dashboard-inbox), בלי שינוי בקוד.</div></div>';
    [['home','צמחים בתוך הבית'],['balcony','צמחים במרפסת']].forEach(function(sec){
      if(!plants.some(function(p){ return p.where===sec[0]; })) return;
      var list = pltOrder(plants.filter(function(p){ return p.where===sec[0]; }));
      html += '<div class="panel'+editCls('plt:'+sec[0])+'"'+foldAttr('plt:'+sec[0])+'><div class="panel-head"><h2>'+sec[1]+'</h2><span class="badge">'+list.length+'</span></div>';
      if(sec[0]==='home'){
        html += '<div class="plt-grid">'; list.forEach(function(p){ html += plantCardHTML(p, log, today, state); }); html += '</div>';
      } else {
        // Balcony: one row per watering interval, shortest first (Shahar, 27.11.2026).
        A.PLANT_ROWS.forEach(function(r){
          var rl = list.filter(function(p){ return p.row===r.id; });
          if(!rl.length) return;
          html += '<div class="plt-row-head" style="--plt:'+r.color+'">'+esc(r.label)+'</div><div class="plt-grid">';
          rl.forEach(function(p){ html += plantCardHTML(p, log, today, state); });
          html += '</div>';
        });
      }
      html += '<div class="panel-foot">'+editBtn('plt:'+sec[0])+'</div></div>';
    });
    return html;
  }

  function bindPlants(){
    if(!document.querySelector('.plt-grid')) return;
    var A = pltApi(), today = todayIsoDate();
    // Only the last watering is kept, so undo brings back the date that was there before.
    var water = function(ids, text){
      var was = {}, log = pltLog(STATE);
      ids.forEach(function(id){ was[id] = log[id]; log = A.recordWatering(log, id, today); });
      pltSetLog(log); scheduleSave();
      toast(text, 'ביטול', function(){
        var l = Object.assign({}, pltLog(STATE));
        ids.forEach(function(id){ if(was[id]) l[id] = was[id]; else delete l[id]; });
        pltSetLog(l); scheduleSave();
      });
    };
    document.querySelectorAll('[data-action="pltwater"]').forEach(function(btn){
      btn.addEventListener('click', function(){ water([btn.getAttribute('data-plant')], 'נרשמה השקיה'); });
    });
    document.querySelectorAll('[data-action="pltundo"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        if(!confirm('למחוק את ההשקיה מ-'+pltDate(btn.getAttribute('data-date'))+'?')) return;
        pltSetLog(A.removeWatering(pltLog(STATE), btn.getAttribute('data-plant'), btn.getAttribute('data-date'))); scheduleSave();
      });
    });
    var all = document.querySelector('[data-action="pltall"]');
    if(all) all.addEventListener('click', function(){
      var ids = A.dueToday(A.plantList(STATE), pltLog(STATE), today).map(function(p){ return p.id; });
      water(ids, ids.length === 1 ? 'נרשמה השקיה' : 'נרשמה השקיה ל-' + ids.length + ' צמחים');
    });
  }

  /* ---------- DIET PAGE (תזונה) ----------
     Daily food log, weekly calorie budget, daily protein, weekly weight.
     Synced to Drive (אישי/MEMORY.md), like every other page:
       diet.stats   {kcal, protein, goal, pace}              daily targets and goal weight
       diet.log     [{id, date:'YYYY-MM-DD', text, kcal, protein, src, as?, g?:{k,p}, c?:{k,p}, sum?}]
       diet.foods   [{id, text, kcal, protein}]              one-tap fixed foods
       diet.meals   [{id, cat, text, kcal, protein, note?}]  meal options (incl. the Saturday meal prep)
       diet.weights [{id:'w_<sunday>', date:'<sunday>', kg}]
     The week runs Sunday to Saturday. Calories and protein have a fixed daily target; the week total is a summary.
     AI estimates: Gemini (Interactions API) and Claude (Messages API) are called straight from the
     browser. The keys live in the user's own Drive (אישי/dashboard-ai-keys.json, synced by boot.js)
     and are cached in localStorage 'dietAI'; never in the public repo. */
  var DIET_WEEKDAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
  var DIET_DN = ['א','ב','ג','ד','ה','ו','ש'];
  var DIET_KEEP_DAYS = 56; // older entries are folded into one summary line per day
  var DIET_AI_NAMES = {gemini:'Gemini'};
  var DIET_DEFAULT_MODEL = 'gemini-3.1-flash-lite';
  var DIET_UI = {sel:null, weekOff:0, draft:'', pending:null, seq:0, timer:null, refocus:false, settings:false, bound:false};

  function dietISO(d){ return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2); }
  function dietParse(iso){ var p = String(iso).split('-'); return new Date(+p[0], +p[1]-1, +p[2]); }
  function dietAddDays(iso, n){ var d = dietParse(iso); d.setDate(d.getDate()+n); return dietISO(d); }
  function dietToday(){ return dietISO(new Date()); }
  function dietSunday(iso){ var d = dietParse(iso); d.setDate(d.getDate()-d.getDay()); return dietISO(d); }
  function dietShort(iso){ var d = dietParse(iso); return d.getDate()+'.'+(d.getMonth()+1); }
  function dietNum(n, digits){
    if(n==null || isNaN(n)) return '—';
    return Number(n).toLocaleString('en-US', {maximumFractionDigits: digits==null?1:digits});
  }
  function dietSum(items, key){ return items.reduce(function(a, x){ return a+(+x[key]||0); }, 0); }

  function dietData(state){
    var d = state.diet || {}, st = d.stats || {};
    return {
      stats: {kcal: st.kcal||1800, protein: st.protein||135, goal: st.goal||72, pace: st.pace||0.8},
      log: d.log || [], foods: d.foods || [], meals: d.meals || [], mealTimes: d.mealTimes || [],
      weights: (d.weights || []).slice().sort(function(a, b){ return a.date < b.date ? -1 : 1; })
    };
  }
  function dietDay(dd, iso){ return dd.log.filter(function(x){ return x.date === iso; }); }
  function dietWeek(dd, sunday){
    var days = [];
    for(var i=0;i<7;i++){
      var iso = dietAddDays(sunday, i), items = dietDay(dd, iso);
      days.push({iso: iso, items: items, k: dietSum(items, 'kcal'), p: Math.round(dietSum(items, 'protein'))});
    }
    return days;
  }
  // Calories still open for `iso`: a fixed daily target (Shahar, 10.11.2026: 1,800 every day,
  // no carry-over between days). The week total is shown separately as a summary.
  function dietRoom(dd, days, iso){
    var idx = Math.max(0, days.findIndex(function(d){ return d.iso === iso; }));
    return {perDay: dd.stats.kcal, left: dd.stats.kcal - days[idx].k, day: days[idx]};
  }

  /* --- page --- */
  function dietPageHTML(state){
    var dd = dietData(state), today = dietToday();
    // A new day starts on today, also when the app stayed open since yesterday: food must not land on the wrong day.
    if(DIET_UI.today !== today){ DIET_UI.today = today; DIET_UI.sel = null; DIET_UI.weekOff = 0; }
    var sunday = dietAddDays(dietSunday(today), DIET_UI.weekOff*7), saturday = dietAddDays(sunday, 6);
    if(!DIET_UI.sel || DIET_UI.sel < sunday || DIET_UI.sel > saturday) DIET_UI.sel = DIET_UI.weekOff===0 ? today : sunday;
    var ae = document.activeElement;
    DIET_UI.refocus = !!(ae && ae.id === 'dz-q');
    var days = dietWeek(dd, sunday);
    var html = backLink();
    html += '<div class="page-head"><h1>תזונה</h1></div>';
    html += dietHeroHTML(dd, days, sunday);
    html += dietLogHTML(dd);
    html += dietMenuHTML(dd);
    html += dietWeightHTML(dd);
    html += dietSettingsHTML(dd);
    return html;
  }

  function dietHeroHTML(dd, days, sunday){
    var today = dietToday(), P = dd.stats.protein, W = dd.stats.kcal*7;
    var inWeek = today >= sunday && today <= days[6].iso;
    var room = dietRoom(dd, days, DIET_UI.sel), fd = room.day;
    var used = days.reduce(function(a, d){ return a+d.k; }, 0);
    var dayLabel = fd.iso===today ? 'היום' : 'ב'+DIET_WEEKDAYS[dietParse(fd.iso).getDay()];
    var html = '<section class="panel dz-panel">';
    html += '<div class="dz-weeknav"><button class="dz-nav" data-dz="week" data-v="-1" aria-label="שבוע קודם">›</button>'
         +  '<span>'+(DIET_UI.weekOff===0?'השבוע':'שבוע')+' · <bdi dir="ltr">'+dietShort(sunday)+'–'+dietShort(days[6].iso)+'</bdi></span>'
         +  '<button class="dz-nav" data-dz="week" data-v="1" aria-label="שבוע הבא"'+(DIET_UI.weekOff>=0?' disabled':'')+'>‹</button></div>';
    html += '<div class="dz-hero">';
    html += '<div class="dz-meter"><span class="l">חלבון '+dayLabel+'</span>'
         +  '<span class="v"><bdi dir="ltr">'+fd.p+' <small>/ '+P+'</small></bdi> <small>ג׳</small></span>'
         +  '<div class="dz-bar"><span style="width:'+Math.min(100, fd.p/P*100)+'%;background:var(--accent)"></span></div>'
         +  '<span class="s">'+(fd.p < P ? 'חסרים <b class="num">'+(P-fd.p)+'</b> ג׳' : '<b class="dz-ok">הגעת ליעד ✓</b>')+'</span></div>';
    var sub;
    if(inWeek || DIET_UI.sel >= today) sub = room.left >= 0
        ? dayLabel+' אפשר עוד <b class="num">'+dietNum(room.left,0)+'</b> מתוך '+dietNum(room.perDay,0)
        : dayLabel+' <b class="num dz-warn">חריגה של '+dietNum(-room.left,0)+'</b> מעל '+dietNum(room.perDay,0);
    else sub = used <= W ? 'נשארו '+dietNum(W-used,0)+' מהתקציב' : '<b class="dz-warn">חריגה של '+dietNum(used-W,0)+'</b>';
    html += '<div class="dz-meter"><span class="l">קלוריות השבוע</span>'
         +  '<span class="v"><bdi dir="ltr">'+dietNum(used,0)+' <small>/ '+dietNum(W,0)+'</small></bdi></span>'
         +  '<div class="dz-bar"><span style="width:'+Math.min(100, used/W*100)+'%;background:'+(used>W?'var(--warn)':'var(--ok)')+'"></span></div>'
         +  '<span class="s">'+sub+'</span></div>';
    html += '</div>';
    var max = Math.max(2600, Math.max.apply(null, days.map(function(d){ return d.k; })) + 100);
    html += '<div class="dz-days">' + days.map(function(d, i){
      return '<button class="dz-day'+(d.iso===DIET_UI.sel?' sel':'')+'" data-dz="day" data-v="'+d.iso+'" aria-label="'+DIET_WEEKDAYS[i]+' '+dietShort(d.iso)+': '+d.k+' קלוריות, '+d.p+' ג׳ חלבון">'
        + '<span class="dz-col"><i style="bottom:'+(dd.stats.kcal/max*100)+'%"></i>'
        + (d.k ? '<span class="'+(d.k>dd.stats.kcal?'over':'')+'" style="height:'+(d.k/max*100)+'%"></span>' : '') + '</span>'
        + '<span class="dn">'+DIET_DN[i]+'</span><span class="pr'+(d.p>=P?' hit':'')+(d.iso>today?' fut':'')+'"></span></button>';
    }).join('') + '</div>';
    html += '<div class="dz-legend"><span><em class="k"></em>קלוריות ביום</span><span><em class="line"></em>'+dietNum(dd.stats.kcal,0)+'</span><span><em class="p"></em>הגעתי ל-'+P+' ג׳ חלבון</span></div>';
    html += '</section>';
    return html;
  }

  function dietPills(k, p){
    return '<span class="dz-pill k"><b>'+dietNum(k,0)+'</b></span><span class="dz-pill p"><b>'+Math.round(p||0)+'</b> ג׳</span>';
  }

  function dietLogHTML(dd){
    var iso = DIET_UI.sel, items = dietDay(dd, iso), today = dietToday();
    var title = iso===today ? 'היום' : (iso===dietAddDays(today,-1) ? 'אתמול' : 'יום '+DIET_WEEKDAYS[dietParse(iso).getDay()]);
    var html = '<section class="panel dz-panel">';
    html += '<div class="dz-head"><h2>'+title+' · '+dietShort(iso)+'</h2><span class="dz-sub">'+dietNum(dietSum(items,'kcal'),0)+' קל׳ · '+Math.round(dietSum(items,'protein'))+' ג׳ חלבון</span></div>';
    html += '<div class="dz-add"><input type="text" id="dz-q" dir="rtl" autocomplete="off" enterkeyhint="done" placeholder="מה אכלת?" aria-label="מה אכלת" value="'+esc(DIET_UI.draft)+'">'
         +  '<button class="dz-btn" data-dz="check">בדוק</button><button class="dz-btn ghost" data-dz="manual" title="הזנה בלי בדיקה">ידני</button>'
         +  '<label class="dz-btn ghost dz-cam" title="צילום מנה" aria-label="צילום מנה">📷<input type="file" id="dz-photo" accept="image/*" capture="environment"></label></div>';
    if(dd.foods.length){
      html += '<div class="dz-chips">' + dd.foods.map(function(f){
        return '<button class="dz-chip" data-dz="food" data-v="'+esc(f.id)+'">'+esc(f.text)+'</button>';
      }).join('') + '</div>';
    }
    html += '<div id="dz-confirm">'+dietConfirmHTML()+'</div>';
    html += '<ul class="dz-log">';
    if(!items.length) html += '<li class="dz-empty">עוד לא הוזן כלום ליום הזה.</li>';
    items.forEach(function(x){
      html += '<li><span class="t">'+(x.ok?'<span class="dz-okmark" title="נבדק">✓</span>':'')+esc(x.text)+(x.as?'<small>'+esc(x.as)+'</small>':'')+'</span>'
           +  '<span class="dz-pill k"><b class="inline-edit dz-ed" contenteditable="plaintext-only" inputmode="numeric" dir="ltr" spellcheck="false" data-inline="dzk" data-v="'+esc(x.id)+'">'+Math.round(x.kcal||0)+'</b></span>'
           +  '<span class="dz-pill p"><b class="inline-edit dz-ed" contenteditable="plaintext-only" inputmode="numeric" dir="ltr" spellcheck="false" data-inline="dzp" data-v="'+esc(x.id)+'">'+Math.round(x.protein||0)+'</b> ג׳</span>'
           +  '<button class="dz-x" data-dz="del" data-v="'+esc(x.id)+'" aria-label="מחק '+esc(x.text)+'">✕</button></li>';
    });
    html += '</ul></section>';
    return html;
  }

  function dietMenuHTML(dd){
    var cats = CT().mealTimes({mealTimes: dd.mealTimes, meals: dd.meals}); // diet.mealTimes (content.js)
    var html = '<section class="panel dz-panel"'+foldAttr('dz:menu')+'><div class="dz-head"><h2>מה אוכלים</h2></div>';
    cats.forEach(function(cat){
      var ms = dd.meals.filter(function(m){ return (m.cat||'צהריים') === cat; });
      if(!ms.length) return;
      html += '<div class="dz-group"><h3>'+esc(cat)+(cat==='צהריים'?' · מה-meal prep':'')+'</h3>';
      ms.forEach(function(m){
        html += '<div class="dz-meal"><span class="t">'+esc(m.text)+(m.note?'<small>'+esc(m.note)+'</small>':'')+'</span>'+dietPills(m.kcal, m.protein)
             +  '<button class="dz-plus" data-dz="meal" data-v="'+esc(m.id)+'" aria-label="הוסף '+esc(m.text)+'">+</button></div>';
      });
      html += '</div>';
    });
    html += '</section>';
    return html;
  }

  function dietWeightHTML(dd){
    var ws = dd.weights, st = dd.stats, thisSun = dietSunday(dietToday());
    var cur = ws.find(function(w){ return w.date === thisSun; });
    var html = '<section class="panel dz-panel"><div class="dz-head"><h2>משקל</h2></div>';
    if(ws.length){
      var last = ws[ws.length-1], prev = ws.length>1 ? ws[ws.length-2] : null, ch = prev ? last.kg-prev.kg : null;
      html += dietWeightChart(ws, st.goal, st.pace);
      html += '<div class="dz-wstats">'
           +  '<div><span class="l">אחרון · '+dietShort(last.date)+'</span><span class="v">'+last.kg.toFixed(1)+'</span></div>'
           +  '<div><span class="l">שינוי מהשקילה הקודמת</span><span class="v '+(ch==null?'':(ch<=0?'dz-ok':'dz-warn'))+'">'+(ch==null?'—':(ch>0?'+':'')+ch.toFixed(1))+'</span></div>'
           +  '<div><span class="l">נשאר ליעד</span><span class="v">'+Math.max(0, last.kg-st.goal).toFixed(1)+'</span></div>'
           +  '<div><span class="l">ירידה מההתחלה</span><span class="v">'+(ws[0].kg-last.kg).toFixed(1)+'</span></div></div>';
    }
    html += '<div class="dz-wrow"><input type="number" id="dz-w" step="0.1" inputmode="decimal" placeholder="ק״ג" aria-label="משקל השבוע" value="'+(cur?cur.kg:'')+'">'
         +  '<button class="dz-btn ghost" data-dz="wsave">'+(cur?'עדכן':'שמור')+' את השבוע ('+dietShort(thisSun)+')</button></div>';
    if(ws.length > 1){
      html += '<details class="dz-wlist"><summary>כל השקילות</summary><ul class="dz-mini">' + ws.slice().reverse().map(function(w){
        return '<li><span>'+dietShort(w.date)+'</span><span class="num inline-edit" contenteditable="plaintext-only" inputmode="decimal" dir="ltr" spellcheck="false" data-inline="dzw" data-v="'+esc(w.id)+'">'+w.kg.toFixed(1)+'</span><button class="dz-x" data-dz="delw" data-v="'+esc(w.id)+'" aria-label="מחק שקילה">✕</button></li>';
      }).join('') + '</ul></details>';
    }
    html += '</section>';
    return html;
  }

  function dietWeightChart(ws, goal, pace){
    var start = ws[0], W = 320, H = 134, L = 30, R = 12, T = 16, B = 22;
    var idx = function(iso){ return Math.round((dietParse(iso) - dietParse(start.date)) / (7*864e5)); };
    var goalIdx = Math.max(1, Math.ceil((start.kg - goal) / (pace||0.8)));
    var lastIdx = idx(ws[ws.length-1].date);
    var n = Math.max(goalIdx, lastIdx+1, 4);
    var vals = ws.map(function(w){ return w.kg; }).concat([goal]);
    var lo = Math.floor(Math.min.apply(null, vals) - 0.5), hi = Math.ceil(Math.max.apply(null, vals) + 0.5);
    var x = function(i){ return L + i/n*(W-L-R); }, y = function(v){ return T + (hi-v)/(hi-lo)*(H-T-B); };
    var s = '<svg class="dz-wchart" dir="ltr" viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="משקל שבועי מול הקו ליעד">';
    [goal, start.kg].forEach(function(v){
      s += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" class="grid"/><text x="2" y="'+(y(v)+4)+'">'+v+'</text>';
    });
    s += '<line x1="'+x(0)+'" y1="'+y(start.kg)+'" x2="'+x(goalIdx)+'" y2="'+y(goal)+'" class="goal"/>';
    s += '<polyline class="wline" points="'+ws.map(function(w){ return x(idx(w.date))+','+y(w.kg); }).join(' ')+'"/>';
    ws.forEach(function(w, i){
      var last = i === ws.length-1;
      s += '<circle cx="'+x(idx(w.date))+'" cy="'+y(w.kg)+'" r="'+(last?5:3.5)+'" class="pt"/>';
      if(last) s += '<text x="'+x(idx(w.date))+'" y="'+(y(w.kg)-9)+'" text-anchor="middle" class="lbl">'+w.kg.toFixed(1)+'</text>';
    });
    s += '<text x="'+x(0)+'" y="'+(H-4)+'" text-anchor="start">'+dietShort(start.date)+'</text>';
    s += '<text x="'+x(goalIdx)+'" y="'+(H-4)+'" text-anchor="end">יעד '+dietShort(dietAddDays(start.date, goalIdx*7))+'</text>';
    return s + '</svg>';
  }

  function dietSettingsHTML(dd){
    var c = dietAIConf(), st = dd.stats;
    var h = '<details class="panel dz-panel dz-settings" id="dz-settings"'+(DIET_UI.settings?' open':'')+'><summary>הגדרות</summary><div class="dz-set">';
    h += '<h3>יעדים</h3><div class="dz-form">'
      +  '<label>קלוריות ליום<input id="dz-tk" type="number" inputmode="numeric" value="'+st.kcal+'"></label>'
      +  '<label>חלבון ליום (ג׳)<input id="dz-tp" type="number" inputmode="numeric" value="'+st.protein+'"></label>'
      +  '<label>משקל יעד<input id="dz-tg" type="number" step="0.1" inputmode="decimal" value="'+st.goal+'"></label>'
      +  '<button class="dz-btn ghost" data-dz="savetargets">שמור</button></div>'
      +  '<div class="dz-sub">תקציב שבועי: '+dietNum(st.kcal*7,0)+' קל׳</div>';
    h += '<h3>מפתחות AI</h3><div class="dz-sub">נשמרים בקובץ dashboard-ai-keys.json בתיקייה אישי בדרייב שלך (לא ב-GitHub), ומגיעים לבד לכל מכשיר שמחובר לחשבון. Gemini חינמי דרך Google AI Studio. המודל המהיר ביותר: gemini-3.1-flash-lite.</div>';
    h += '<div class="dz-form">'
      +  '<label>מפתח Gemini · <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">יצירת מפתח</a><input id="dz-kg" type="password" autocomplete="off" dir="ltr" value="'+esc(c.gemini)+'"></label>'
      +  '<label>מודל<input id="dz-mg" dir="ltr" autocomplete="off" value="'+esc(c.gModel)+'"></label></div>';
    h += '<div class="dz-row"><button class="dz-btn ghost" data-dz="savekeys">שמור מפתחות</button><span class="dz-sub" id="dz-keymsg"></span></div>';
    h += '<h3>מאכלים קבועים</h3><ul class="dz-mini">' + dd.foods.map(function(f){
      return '<li><span>'+esc(f.text)+'</span>'+dietPills(f.kcal, f.protein)+'<button class="dz-x" data-dz="delfood" data-v="'+esc(f.id)+'" aria-label="מחק '+esc(f.text)+'">✕</button></li>';
    }).join('') + '</ul><div class="dz-sub">מוסיפים מאכל קבוע מכל בדיקה, בכפתור ★.</div>';
    h += '<h3>ארוחות</h3><ul class="dz-mini">' + dd.meals.map(function(m){
      return '<li><span>'+esc((m.cat||'')+' · '+m.text)+'</span>'+dietPills(m.kcal, m.protein)+'<button class="dz-x" data-dz="delmeal" data-v="'+esc(m.id)+'" aria-label="מחק '+esc(m.text)+'">✕</button></li>';
    }).join('') + '</ul>';
    h += '<div class="dz-form">'
      +  '<label class="wide">ארוחה חדשה<input id="dz-nt" autocomplete="off" placeholder="למשל: עוף + בטטה + ירקות"></label>'
      +  '<label>מתי<select id="dz-nc">'+CT().mealTimes({mealTimes: dd.mealTimes, meals: dd.meals}).map(function(c){ return '<option>'+esc(c)+'</option>'; }).join('')+'</select></label>'
      +  '<label>קלוריות<input id="dz-nk" type="number" inputmode="numeric"></label>'
      +  '<label>חלבון<input id="dz-np" type="number" inputmode="numeric"></label>'
      +  '<button class="dz-btn ghost" data-dz="addmeal">הוסף</button></div>';
    h += '</div></details>';
    return h;
  }

  function homeDietCard(state){
    var dd = dietData(state), today = dietToday(), days = dietWeek(dd, dietSunday(today));
    var room = dietRoom(dd, days, today), used = days.reduce(function(a, d){ return a+d.k; }, 0);
    var lw = dd.weights[dd.weights.length-1];
    var html = '<a class="home-card" href="#diet"><div class="hc-head"><h2>תזונה</h2><span class="arrow">‹</span></div><div class="hc-body">';
    html += '<div class="hc-task-row"><span>חלבון היום</span><span class="v num">'+room.day.p+' / '+dd.stats.protein+' ג׳</span></div>';
    html += '<div class="hc-task-row"><span>קלוריות השבוע</span><span class="v num">'+dietNum(used,0)+' / '+dietNum(dd.stats.kcal*7,0)+'</span></div>';
    html += '<div class="hc-task-row"><span>אפשר עוד היום</span><span class="v num">'+dietNum(room.left,0)+' קל׳</span></div>';
    if(lw) html += '<div class="hc-task-row"><span>משקל ← יעד</span><span class="v num">'+lw.kg.toFixed(1)+' ← '+dd.stats.goal+' ק״ג</span></div>';
    html += '</div></a>';
    return html;
  }

  /* --- the check box under the input (AI estimate, question, photo request, confirm) --- */
  function dietConfirmHTML(){
    var P = DIET_UI.pending;
    if(!P) return '';
    var img = P.img ? '<img class="dz-thumb" src="'+P.img+'" alt="">' : '';
    var cancel = '<button class="dz-btn ghost" data-dz="cancel">ביטול</button>';
    if(P.state === 'checking'){
      return '<div class="dz-confirm"><div class="dz-row">'+img+'<span class="dz-checking">בודק עם '+P.who.map(function(w){ return DIET_AI_NAMES[w]; }).join(' ו-')+'…</span></div></div>';
    }
    if(P.state === 'ask'){
      return '<div class="dz-confirm"><div class="dz-row">'+img+'<div class="dz-ask"><span class="dz-who">'+DIET_AI_NAMES[P.who]+' שואל</span> '+esc(P.q)+'</div></div>'
        + '<div class="dz-chips">'+P.opts.map(function(o, i){ return '<button class="dz-chip" data-dz="ans" data-v="'+i+'">'+esc(o)+'</button>'; }).join('')+'</div>'
        + '<div class="dz-row"><button class="dz-btn ghost" data-dz="guess">הערך בלי לענות</button>'+cancel+'</div></div>';
    }
    if(P.state === 'photo'){
      return '<div class="dz-confirm"><div class="dz-ask"><span class="dz-who">'+DIET_AI_NAMES[P.who]+'</span> '+esc(P.q)+'</div>'
        + '<div class="dz-row"><label class="dz-btn dz-cam">📷 צלם<input type="file" id="dz-photo2" accept="image/*" capture="environment"></label>'
        + '<button class="dz-btn ghost" data-dz="guess">הערך בכל זאת</button>'+cancel+'</div></div>';
    }
    var h = '<div class="dz-confirm"><div class="dz-row">'+img+'<input id="dz-cn" class="dz-cn" autocomplete="off" aria-label="שם המנה" value="'+esc(P.n||'')+'"></div>';
    if(P.g) h += '<div class="dz-sub">Gemini'+(P.secs?' · '+P.secs.toFixed(1)+' שנ׳':'')+(P.g.as?' · '+esc(P.g.as):'')+'</div>';
    if(P.note) h += '<div class="dz-sub">'+esc(P.note)+'</div>';
    h += '<div class="dz-row"><label class="dz-lbl">קלוריות<input id="dz-ck" type="number" inputmode="numeric" value="'+(P.k==null?'':P.k)+'"></label>'
      +  '<label class="dz-lbl">חלבון (ג׳)<input id="dz-cp" type="number" inputmode="numeric" value="'+(P.p==null?'':P.p)+'"></label>'
      +  '<label class="dz-okchk"><input type="checkbox" id="dz-ok"'+((P.ok || P.state === 'manual') ? ' checked' : '')+'> בדקתי / יודע בוודאות</label></div>';
    h += '<div class="dz-impact" id="dz-impact"></div>';
    h += '<div class="dz-row"><button class="dz-btn" data-dz="add">הוסף ליום</button><button class="dz-btn ghost" data-dz="fav" title="מוסיף ליום וגם שומר כמאכל קבוע">★ הוסף ושמור כקבוע</button><button class="dz-btn ghost" data-dz="cancel">רק בדקתי</button></div></div>';
    return h;
  }
  function dietPaintConfirm(){
    var el = document.getElementById('dz-confirm');
    if(!el) return;
    el.innerHTML = dietConfirmHTML();
    dietImpact();
  }
  function dietImpact(){
    var el = document.getElementById('dz-impact');
    if(!el) return;
    var k = parseFloat((document.getElementById('dz-ck')||{}).value)||0, p = parseFloat((document.getElementById('dz-cp')||{}).value)||0;
    var dd = dietData(STATE), iso = DIET_UI.sel || dietToday();
    var room = dietRoom(dd, dietWeek(dd, dietSunday(iso)), iso);
    var after = room.left - k, pl = Math.round(dd.stats.protein - room.day.p - p);
    el.innerHTML = 'אם תוסיף: ' + (after >= 0
        ? 'נשארות עוד <b>'+dietNum(after,0)+'</b> קל׳ ליום'
        : '<b class="dz-warn">חריגה של '+dietNum(-after,0)+' קל׳</b> מעל '+dietNum(room.perDay,0)+' של היום')
      + ' · ' + (pl > 0 ? 'חסרים <b>'+pl+'</b> ג׳ חלבון' : '<b class="dz-ok">יעד החלבון הושג</b>');
  }

  /* --- AI --- */
  function dietAIConf(){
    var c = {};
    try{ c = JSON.parse(localStorage.getItem('dietAI')) || {}; }catch(e){}
    // Old defaults move to the fastest free model (Nov 2026). A model typed in settings is kept.
    var gm = (!c.gModel || c.gModel === 'gemini-2.5-flash' || c.gModel === 'gemini-3.8-flash') ? DIET_DEFAULT_MODEL : c.gModel;
    return {gemini: c.gemini||'', gModel: gm};
  }
  function dietPrompt(text, img, answer, noAsk){
    var foods = dietData(STATE).foods.map(function(f){ return f.text+': '+f.kcal+' קל׳, '+f.protein+' ג׳ חלבון'; }).join('; ');
    return [
      'אתה עוזר תזונה. משתמש בישראל (גבר, 27, כ-80 ק״ג, בדיאטה) רושם מה אכל. העריך את הקלוריות והחלבון של מה שמתואר'+(img?' ומה שרואים בתמונה':'')+'.',
      'תיאור: «'+(text || (img ? 'אין תיאור, רק תמונה' : ''))+'»',
      answer ? 'תשובת המשתמש לשאלת ההבהרה: «'+answer+'»' : '',
      foods ? 'לעיון, ערכים שהמשתמש כבר אישר למאכלים שלו: '+foods+'.' : '',
      'השתמש בערכים של מוצרים ומנות נפוצים בישראל. אם יש כמה פריטים, סכם הכל למנה אחת.',
      noAsk
        ? 'חובה להחזיר status "ok" עם ההערכה הטובה ביותר.'
        : 'החזר status "ask" רק אם חסר פרט (בעיקר כמות) שמשנה את ההערכה ביותר מ-25%, עם שאלה קצרה ו-2 עד 4 תשובות קצרות שמכסות את הטווח. החזר status "photo" רק אם בלי לראות את המנה אי אפשר להעריך בכלל. אחרת status "ok".',
      'החזר JSON בלבד, בלי שום טקסט נוסף: {"status":"ok|ask|photo","name":"שם קצר בעברית","kcal":0,"protein":0,"assumptions":"הכמויות שהנחת, קצר, בעברית","question":"","options":[]}'
    ].filter(Boolean).join('\n');
  }
  function dietParseAI(txt){
    var m = String(txt||'').match(/\{[\s\S]*\}/);
    if(!m) throw new Error('תשובה לא צפויה');
    var j = JSON.parse(m[0]);
    return {
      status: ['ok','ask','photo'].indexOf(j.status) >= 0 ? j.status : 'ok',
      name: String(j.name||'').trim(),
      kcal: j.kcal==null || isNaN(+j.kcal) ? null : Math.round(+j.kcal),
      protein: j.protein==null || isNaN(+j.protein) ? null : Math.round(+j.protein),
      as: String(j.assumptions||'').trim(),
      question: String(j.question||'').trim(),
      options: Array.isArray(j.options) ? j.options.map(String).filter(Boolean).slice(0,4) : []
    };
  }
  function dietFetch(url, opts){
    var ctl = new AbortController(), t = setTimeout(function(){ ctl.abort(); }, 30000);
    opts.signal = ctl.signal;
    return fetch(url, opts).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(j){
        if(!r.ok) throw new Error((j.error && j.error.message) || ('HTTP '+r.status));
        return j;
      });
    }).finally(function(){ clearTimeout(t); });
  }
  // Gemini generateContent (stable REST API). Thinking is turned down to the minimum: for a calorie
  // estimate it only adds seconds. If a model rejects the thinking setting, the call is retried without it.
  var DIET_SCHEMA = {type: 'OBJECT', properties: {
    status: {type: 'STRING', enum: ['ok','ask','photo']}, name: {type: 'STRING'}, kcal: {type: 'INTEGER'}, protein: {type: 'INTEGER'},
    assumptions: {type: 'STRING'}, question: {type: 'STRING'}, options: {type: 'ARRAY', items: {type: 'STRING'}}
  }, required: ['status','name','kcal','protein','assumptions']};
  var DIET_FALLBACK_MODEL = 'gemini-3.8-flash';
  function dietGeminiCall(conf, model, prompt, img, thinking){
    var parts = [];
    if(img) parts.push({inline_data: {mime_type: 'image/jpeg', data: img.split(',')[1]}});
    parts.push({text: prompt});
    var gen = {responseMimeType: 'application/json', responseSchema: DIET_SCHEMA, temperature: 0.2, maxOutputTokens: 1024};
    if(thinking) gen.thinkingConfig = /gemini-2\./.test(model) ? {thinkingBudget: 0} : {thinkingLevel: 'minimal'};
    return dietFetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-goog-api-key': conf.gemini},
      body: JSON.stringify({contents: [{role: 'user', parts: parts}], generationConfig: gen})
    }).then(function(j){
      var c = (j.candidates || [])[0], txt = '';
      ((c && c.content && c.content.parts) || []).forEach(function(p){ if(!p.thought && p.text) txt += p.text; });
      if(!txt) throw new Error(c && c.finishReason ? 'לא התקבלה תשובה ('+c.finishReason+')' : 'לא התקבלה תשובה');
      return dietParseAI(txt);
    });
  }
  function dietGemini(conf, prompt, img){
    return dietGeminiCall(conf, conf.gModel, prompt, img, true).catch(function(e){
      var m = String((e && e.message) || '');
      if(/thinking/i.test(m)) return dietGeminiCall(conf, conf.gModel, prompt, img, false);
      if(conf.gModel !== DIET_FALLBACK_MODEL && /not found|not supported|404/i.test(m)) return dietGeminiCall(conf, DIET_FALLBACK_MODEL, prompt, img, true);
      if(/quota|exhausted|429|rate/i.test(m)) throw new Error('הגעת למכסה החינמית לדקה. נסה שוב בעוד רגע');
      throw e;
    });
  }
  // Values the user already confirmed (fixed foods, or the same text logged before): no AI call needed.
  function dietNorm(t){ return String(t||'').toLowerCase().replace(/[״"׳']/g,'').replace(/\s+/g,' ').trim(); }
  function dietKnown(text){
    var t = dietNorm(text);
    if(t.length < 2) return null;
    var dd = dietData(STATE);
    var f = dd.foods.find(function(x){ return dietNorm(x.text) === t; });
    if(f) return {n: f.text, k: f.kcal, p: f.protein, note: 'מאכל קבוע: הערכים שלך, בלי בדיקה'};
    var l = dd.log.slice().reverse().find(function(x){ return !x.sum && dietNorm(x.text) === t; });
    if(l) return {n: l.text, k: l.kcal, p: l.protein, ok: !!l.ok, note: 'כמו שהזנת ב-'+dietShort(l.date)+', בלי בדיקה'};
    return null;
  }
  // Runs Gemini. A newer run makes older answers stale via `seq`.
  function dietRun(text, img, answer, noAsk){
    clearTimeout(DIET_UI.timer);
    var my = ++DIET_UI.seq, conf = dietAIConf();
    var base = {text: text, img: img||null};
    var manual = function(note){ DIET_UI.pending = Object.assign({}, base, {state: 'done', n: text, k: null, p: null, note: note}); dietPaintConfirm(); };
    if(!img && !answer && !noAsk){
      var kn = dietKnown(text);
      if(kn){ DIET_UI.pending = Object.assign({}, base, {state: 'done', n: kn.n, k: kn.k, p: kn.p, ok: kn.ok, note: kn.note, known: true}); return dietPaintConfirm(); }
    }
    if(!conf.gemini) return manual('אין מפתח Gemini. אפשר להזין את המספרים ידנית, או להגדיר מפתח בהגדרות למטה.');
    if(navigator.onLine === false) return manual('אין רשת. אפשר להזין את המספרים ידנית.');
    DIET_UI.pending = Object.assign({}, base, {state: 'checking', who: ['gemini']});
    dietPaintConfirm();
    var t0 = Date.now();
    dietGemini(conf, dietPrompt(text, img, answer, noAsk || !!answer), img).then(function(r){
      if(my !== DIET_UI.seq) return;
      if(!noAsk && !answer){
        if(r.status === 'ask' && r.question && r.options.length >= 2){ DIET_UI.pending = Object.assign({}, base, {state: 'ask', who: 'gemini', q: r.question, opts: r.options}); return dietPaintConfirm(); }
        if(!img && r.status === 'photo'){ DIET_UI.pending = Object.assign({}, base, {state: 'photo', who: 'gemini', q: r.question || 'קשה להעריך בלי לראות. אפשר לצלם את המנה?'}); return dietPaintConfirm(); }
      }
      if(r.kcal == null){ if(!noAsk && !answer) return dietRun(text, img, answer, true); return manual('לא התקבלה הערכה. אפשר להזין ידנית.'); }
      DIET_UI.pending = Object.assign({}, base, {state: 'done', n: r.name || text || 'מנה', k: r.kcal, p: r.protein||0, g: {k: r.kcal, p: r.protein||0, as: r.as}, secs: (Date.now()-t0)/1000});
      dietPaintConfirm();
    }, function(e){
      if(my !== DIET_UI.seq) return;
      manual('הבדיקה נכשלה ('+((e && e.name === 'AbortError') ? 'Gemini לא ענה בזמן' : ((e && e.message) || 'שגיאה'))+'). אפשר להזין ידנית.');
    });
  }
  function dietImg(file, cb){
    var r = new FileReader();
    r.onload = function(){
      var im = new Image();
      im.onload = function(){
        var s = Math.min(1, 1024/Math.max(im.width, im.height));
        var cv = document.createElement('canvas');
        cv.width = Math.round(im.width*s); cv.height = Math.round(im.height*s);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        cb(cv.toDataURL('image/jpeg', 0.8));
      };
      im.onerror = function(){ cb(null); };
      im.src = r.result;
    };
    r.readAsDataURL(file);
  }

  /* --- changes --- */
  function dietEnsure(){ if(!STATE.diet) STATE.diet = {}; return STATE.diet; }
  function dietAdd(item){
    var d = dietEnsure();
    item.id = 'dl_'+Date.now()+'_'+Math.floor(Math.random()*1000);
    item.date = DIET_UI.sel || dietToday();
    d.log = (d.log||[]).concat([item]);
    scheduleSave();
    return item.id;
  }
  function dietCommit(fav){
    var P = DIET_UI.pending;
    if(!P) return;
    var ck = document.getElementById('dz-ck'), cp = document.getElementById('dz-cp');
    var k = parseFloat(ck && ck.value), p = parseFloat(cp && cp.value);
    if(isNaN(k)){ badField(ck); return; }
    if(isNaN(p)) p = 0;
    var name = ((document.getElementById('dz-cn')||{}).value||'').trim() || P.text || 'מנה';
    var item = {text: name, kcal: Math.round(k), protein: Math.round(p), src: P.g ? 'ai' : (P.known ? 'known' : 'manual')};
    if(P.g && P.g.as) item.as = P.g.as;
    if(P.g) item.g = {k: P.g.k, p: P.g.p};
    var okEl = document.getElementById('dz-ok');
    if(okEl && okEl.checked) item.ok = true;
    if(fav){
      var d = dietEnsure();
      // The same name again updates the fixed food instead of adding a second one.
      var same = (d.foods||[]).find(function(x){ return dietNorm(x.text) === dietNorm(name); });
      if(same){ same.kcal = item.kcal; same.protein = item.protein; }
      else d.foods = (d.foods||[]).concat([{id: 'df_'+Date.now(), text: name, kcal: item.kcal, protein: item.protein}]);
    }
    DIET_UI.pending = null; DIET_UI.draft = ''; DIET_UI.seq++;
    dietAdd(item);
  }
  function dietRemove(coll, id, label){
    var x = (dietEnsure()[coll]||[]).find(function(y){ return y.id === id; }) || {};
    removeWithUndo(function(){ return dietEnsure()[coll]; }, function(l){ dietEnsure()[coll] = l; }, function(y){ return y.id === id; }, x.text ? label + ': ' + shortText(x.text) : label);
  }
  function dietVal(id){ var el = document.getElementById(id); return el ? el.value.trim() : ''; }

  function dietOnClick(e){
    var sm = e.target.closest('#dz-settings > summary');
    if(sm){ DIET_UI.settings = !sm.parentNode.open; return; }
    var b = e.target.closest('[data-dz]');
    if(!b) return;
    var a = b.getAttribute('data-dz'), v = b.getAttribute('data-v'), P = DIET_UI.pending, d, dd = dietData(STATE);
    if(a === 'day'){ DIET_UI.sel = v; render(); }
    else if(a === 'check'){ var qv = dietVal('dz-q'); if(qv || (P && P.img)) dietRun(qv, P && P.img); }
    else if(a === 'manual'){
      var mv = dietVal('dz-q');
      DIET_UI.seq++; clearTimeout(DIET_UI.timer);
      DIET_UI.pending = {state: 'manual', text: mv, img: null, n: mv, k: null, p: null, ok: true};
      dietPaintConfirm();
      var mk = document.getElementById(mv ? 'dz-ck' : 'dz-cn'); if(mk) mk.focus();
    }
    else if(a === 'week'){
      var o = DIET_UI.weekOff + (+v);
      if(o > 0) return;
      DIET_UI.weekOff = o; DIET_UI.sel = null; render();
    }
    else if(a === 'food' || a === 'meal'){
      var src = (a === 'food' ? dd.foods : dd.meals).find(function(x){ return x.id === v; });
      if(src){
        var nid = dietAdd({text: src.text, kcal: src.kcal, protein: src.protein, src: a});
        toast('נוסף: ' + shortText(src.text), 'ביטול', function(){ d = dietEnsure(); d.log = (d.log||[]).filter(function(x){ return x.id !== nid; }); scheduleSave(); });
      }
    }
    else if(a === 'del') dietRemove('log', v, 'נמחק');
    else if(a === 'ans'){ if(P && P.opts) dietRun(P.text, P.img, P.opts[+v]); }
    else if(a === 'guess'){ if(P) dietRun(P.text, P.img, null, true); }
    else if(a === 'cancel'){ DIET_UI.seq++; DIET_UI.pending = null; dietPaintConfirm(); }
    else if(a === 'add' || a === 'fav'){ dietCommit(a === 'fav'); }
    else if(a === 'wsave'){
      var w = parseFloat(dietVal('dz-w'));
      if(isNaN(w) || w < 30 || w > 250){ badField(document.getElementById('dz-w'), 'משקל בק״ג, למשל 77.5'); return; }
      var lastW = dd.weights[dd.weights.length-1];
      if(lastW && Math.abs(w - lastW.kg) > 8 && !confirm(w + ' ק״ג? בשקילה הקודמת היה ' + lastW.kg.toFixed(1) + '.')) return;
      var sun = dietSunday(dietToday()), id = 'w_'+sun;
      d = dietEnsure();
      var ws = (d.weights||[]).filter(function(x){ return x.id !== id; });
      ws.push({id: id, date: sun, kg: Math.round(w*10)/10});
      ws.sort(function(x, y){ return x.date < y.date ? -1 : 1; });
      d.weights = ws; scheduleSave(); toast('המשקל נשמר');
    }
    else if(a === 'delw') dietRemove('weights', v, 'השקילה נמחקה');
    else if(a === 'savetargets'){
      var tk = parseFloat(dietVal('dz-tk')), tp = parseFloat(dietVal('dz-tp')), tg = parseFloat(dietVal('dz-tg'));
      d = dietEnsure();
      var st = Object.assign({}, d.stats||{});
      if(!isNaN(tk) && tk > 0) st.kcal = tk;
      if(!isNaN(tp) && tp > 0) st.protein = tp;
      if(!isNaN(tg) && tg > 0) st.goal = tg;
      d.stats = st; scheduleSave(); toast('היעדים נשמרו');
    }
    else if(a === 'savekeys'){
      var msg = document.getElementById('dz-keymsg');
      try{
        localStorage.setItem('dietAI', JSON.stringify({gemini: dietVal('dz-kg'), gModel: dietVal('dz-mg') || DIET_DEFAULT_MODEL, updatedAt: Date.now()}));
      }catch(err){ if(msg) msg.textContent = 'הדפדפן לא מאפשר לשמור כאן'; return; }
      if(msg) msg.textContent = 'שומר בדרייב…';
      var done = function(ok){ if(msg) msg.textContent = ok ? 'נשמר בדרייב, יגיע לכל המכשירים שלך' : 'נשמר כאן, יעלה לדרייב בסנכרון הבא'; };
      Promise.resolve(window.__DASH__.saveSecrets ? window.__DASH__.saveSecrets() : false).then(done, function(){ done(false); });
    }
    else if(a === 'delfood') dietRemove('foods', v, 'נמחק');
    else if(a === 'delmeal') dietRemove('meals', v, 'נמחק');
    else if(a === 'addmeal'){
      var t = dietVal('dz-nt'), nk = parseFloat(dietVal('dz-nk')), np = parseFloat(dietVal('dz-np'));
      if(!t || isNaN(nk)){ badField(document.getElementById(t ? 'dz-nk' : 'dz-nt')); return; }
      ['dz-nt','dz-nk','dz-np'].forEach(function(id){ document.getElementById(id).value = ''; });
      d = dietEnsure();
      d.meals = (d.meals||[]).concat([{id: 'dm_'+Date.now(), cat: dietVal('dz-nc') || 'צהריים', text: t, kcal: Math.round(nk), protein: isNaN(np) ? 0 : Math.round(np)}]);
      scheduleSave();
    }
  }
  function dietOnInput(e){
    var t = e.target;
    if(t.id === 'dz-q'){
      DIET_UI.draft = t.value;
      clearTimeout(DIET_UI.timer);
      var v = t.value.trim(), img = DIET_UI.pending && DIET_UI.pending.img;
      if(!v){
        if(DIET_UI.pending && !img){ DIET_UI.seq++; DIET_UI.pending = null; dietPaintConfirm(); }
        return;
      }
      // No AI call while typing (it was slow and burned the free quota): only an instant match
      // against values already confirmed. The check itself runs on Enter / «בדוק».
      var kn = !img && dietKnown(v);
      if(kn){ DIET_UI.seq++; DIET_UI.pending = {state: 'done', text: v, img: null, n: kn.n, k: kn.k, p: kn.p, ok: kn.ok, note: kn.note, known: true}; dietPaintConfirm(); }
      else if(DIET_UI.pending && DIET_UI.pending.known){ DIET_UI.pending = null; dietPaintConfirm(); }
    }
    else if(/^dz-c[knp]$/.test(t.id)){
      // Kept with the check itself, so a redraw in the middle does not lose the numbers.
      var P = DIET_UI.pending;
      if(P){ if(t.id === 'dz-cn') P.n = t.value; else P[t.id === 'dz-ck' ? 'k' : 'p'] = t.value === '' ? null : parseFloat(t.value); }
      dietImpact();
    }
  }
  function dietOnKey(e){
    if(e.key !== 'Enter' || !e.target || e.target.id !== 'dz-q') return;
    e.preventDefault();
    var v = e.target.value.trim();
    if(v) dietRun(v, DIET_UI.pending && DIET_UI.pending.img);
  }
  function dietOnChange(e){
    var t = e.target;
    if(t.id !== 'dz-photo' && t.id !== 'dz-photo2') return;
    var f = t.files && t.files[0];
    t.value = '';
    if(!f) return;
    var text = (DIET_UI.draft||'').trim() || (DIET_UI.pending && DIET_UI.pending.text) || '';
    dietImg(f, function(data){ if(data) dietRun(text, data); });
  }

  function bindDiet(){
    if(!DIET_UI.bound){
      DIET_UI.bound = true;
      document.addEventListener('click', dietOnClick);
      document.addEventListener('input', dietOnInput);
      document.addEventListener('keydown', dietOnKey);
      document.addEventListener('change', dietOnChange);
    }
    var q = document.getElementById('dz-q');
    if(!q) return;
    dietImpact();
    if(DIET_UI.refocus){
      q.focus();
      var n = q.value.length;
      try{ q.setSelectionRange(n, n); }catch(e){}
      DIET_UI.refocus = false;
    }
  }

  /* --- one-time setup (09.11.2026: the principles page became a tracker) and log pruning --- */
  function ensureDietDefaults(){
    if(!STATE.sports || !(STATE.sports.days||[]).length) return false; // data not loaded yet
    var changed = false, d = STATE.diet || {};
    if(d.v !== 2){
      var st = d.stats || {};
      STATE.diet = {
        v: 2,
        stats: {kcal: st.kcal||1800, protein: st.protein||135, goal: st.goal||72, pace: st.pace||0.8},
        log: d.log || [],
        weights: (d.weights && d.weights.length) ? d.weights : [{id: 'w_2026-11-01', date: '2026-11-01', kg: st.weight||80}],
        foods: [
          {id: 'df_1', text: 'סקופ חלבון', kcal: 120, protein: 24},
          {id: 'df_2', text: 'גביע קוטג׳ 5%', kcal: 245, protein: 26},
          {id: 'df_3', text: 'יוגורט חלבון', kcal: 150, protein: 20},
          {id: 'df_4', text: 'קופסת טונה במים', kcal: 120, protein: 26},
          {id: 'df_5', text: 'ביצה', kcal: 75, protein: 6},
          {id: 'df_6', text: 'פרי', kcal: 90, protein: 1},
          {id: 'df_7', text: 'פריכייה', kcal: 35, protein: 1}
        ],
        meals: [
          {id: 'dm_1', cat: 'בוקר', text: 'יוגורט חלבון + פירות + חמאת בוטנים', kcal: 330, protein: 26, note: 'יוגורט 200 ג׳, חופן פירות, כפית חמאת בוטנים או צ׳יה'},
          {id: 'dm_2', cat: 'בוקר', text: 'טונה + חצי קוטג׳ + 3 פריכיות', kcal: 330, protein: 40},
          {id: 'dm_3', cat: 'צהריים', text: 'עוף + תפוח אדמה + ירקות אפויים', kcal: 700, protein: 50, note: '200 ג׳ חזה עוף נא · 300 ג׳ תפו״א · 300 ג׳ ירקות · כפית שמן'},
          {id: 'dm_4', cat: 'צהריים', text: 'בקר טחון + אורז + ירקות', kcal: 720, protein: 48, note: '200 ג׳ בקר 5% נא · 180 ג׳ אורז מבושל · 300 ג׳ ירקות'},
          {id: 'dm_5', cat: 'צהריים', text: 'סלמון + תפוח אדמה + ירקות', kcal: 680, protein: 35, note: '150 ג׳ סלמון · 200 ג׳ תפו״א · 300 ג׳ ירקות'},
          {id: 'dm_6', cat: 'צהריים', text: 'עוף + פסטה + ירקות', kcal: 700, protein: 50, note: '200 ג׳ חזה עוף נא · 160 ג׳ פסטה מבושלת'},
          {id: 'dm_7', cat: 'צהריים', text: 'שישי: חלבון + ירקות, בלי פחמימה', kcal: 400, protein: 45},
          {id: 'dm_8', cat: 'ערב', text: 'חביתה + 2 פרוסות + סלט', kcal: 380, protein: 22},
          {id: 'dm_9', cat: 'ערב', text: 'טוסט פסטו וגבינה', kcal: 300, protein: 20, note: 'כף שטוחה פסטו · 40 ג׳ צהובה 9%'},
          {id: 'dm_10', cat: 'ערב', text: 'סלט גדול + טונה', kcal: 280, protein: 30}
        ],
        principles: [], rules: [], prep: [], menu: []
      };
      changed = true;
    }
    if(dietPruneLog()) changed = true;
    return changed;
  }
  function dietPruneLog(){
    var d = STATE.diet, log = (d && d.log) || [], cut = dietAddDays(dietToday(), -DIET_KEEP_DAYS);
    var old = log.filter(function(x){ return x.date < cut && !x.sum; });
    if(!old.length) return false;
    var keep = log.filter(function(x){ return !(x.date < cut && !x.sum); });
    var by = {};
    old.forEach(function(x){ (by[x.date] = by[x.date] || []).push(x); });
    Object.keys(by).forEach(function(dt){
      var k = dietSum(by[dt], 'kcal'), p = dietSum(by[dt], 'protein');
      var ex = keep.find(function(y){ return y.id === 'ds_'+dt; });
      if(ex){ ex.kcal += k; ex.protein += p; }
      else keep.push({id: 'ds_'+dt, date: dt, text: 'סיכום יום', kcal: k, protein: p, sum: true});
    });
    d.log = keep;
    return true;
  }

  /* ---------- ROUTER ---------- */
  var routes = {
    '': homeHTML,
    '#': homeHTML,
    '#home': homeHTML,
    '#tasks': tasksPageHTML,
    '#finance': financePageHTML,
    '#debts': debtsPageHTML,
    '#sports': sportsPageHTML,
    '#leisure': leisurePageHTML,
    '#diet': dietPageHTML,
    '#sorties': sortiesPageHTML,
    '#plants': plantsPageHTML,
    '#documents': documentsPageHTML,
    '#property': propertyPageHTML
  };

  function currentRoute(){
    // Prefer the live URL hash (normal in-page navigation). If it's empty —
    // which happens right after the platform reloads this view to a freshly
    // published version — fall back to a route remembered in this browser
    // tab only (sessionStorage), so an in-progress edit isn't bounced back
    // to the home page. This is deliberately NOT read from the shared
    // published STATE: opening the dashboard link fresh (a new tab/session,
    // or anyone else opening it) should always land on the home page.
    if(window.location.hash) return window.location.hash;
    try{
      return sessionStorage.getItem('lastRoute') || '';
    }catch(e){
      return '';
    }
  }

  /* ---------- DRAG-TO-REORDER (Google Keep style press-and-drag) ----------
     Generic helper: press/hold on a handle element and drag vertically to
     reorder its item among its siblings inside containerEl. Works for mouse,
     touch and pen via Pointer Events. The DOM is reordered live (direct
     insertBefore swaps, no transform animation) purely for feedback; nothing
     is written to STATE until pointerup, when onDrop(finalItems) is called
     so the caller can commit the new order and scheduleSave() once. */
  function initDragReorder(containerEl, itemSelector, handleSelector, onDrop){
    if(!containerEl) return;
    containerEl.querySelectorAll(handleSelector).forEach(function(handle){
      var item = handle.closest(itemSelector);
      if(!item) return;
      handle.addEventListener('pointerdown', function(e){
        if(e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        var dragging = item;
        dragging.classList.add('dragging');
        var startOrder = null;
        // Listeners live on document (not on the handle, and no
        // setPointerCapture) because the handle's own DOM position moves
        // during the drag as items get reordered — a captured/moving
        // element can make the browser fire a premature pointercancel and
        // cut the drag short after a single swap.

        function items(){ return Array.prototype.slice.call(containerEl.querySelectorAll(itemSelector)); }

        var isGrid = containerEl.classList && containerEl.classList.contains('grid-list');
        function onMove(ev){
          if(isGrid){
            var hit = document.elementFromPoint(ev.clientX, ev.clientY);
            var target = hit && hit.closest ? hit.closest(itemSelector) : null;
            if(!target || target===dragging || target.parentNode!==containerEl) return;
            var all = items();
            if(all.indexOf(dragging) < all.indexOf(target)){ containerEl.insertBefore(dragging, target.nextSibling); }
            else { containerEl.insertBefore(dragging, target); }
            return;
          }
          var y = ev.clientY;
          var list = items();
          var idx = list.indexOf(dragging);
          if(idx === -1) return;
          var prev = list[idx-1];
          if(prev){
            var pr = prev.getBoundingClientRect();
            if(y < pr.top + pr.height/2){ containerEl.insertBefore(dragging, prev); return; }
          }
          var next = list[idx+1];
          if(next){
            var nr = next.getBoundingClientRect();
            if(y > nr.top + nr.height/2){ containerEl.insertBefore(dragging, next.nextSibling); }
          }
        }
        function onUp(){
          dragging.classList.remove('dragging');
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          document.removeEventListener('pointercancel', onUp);
          // Only save when the order actually changed — an accidental touch
          // on a handle no longer triggers a needless save/republish.
          var finalItems = items();
          var changed = finalItems.some(function(el, i){ return el !== startOrder[i]; });
          if(changed) onDrop(finalItems);
        }
        startOrder = items();
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onUp);
      });
    });
  }

  /* Redrawing replaces the whole page, so three things are protected (23.12.2026):
     1. A field that saves when you leave it must not redraw under the finger: the tap that left it would be lost.
        The redraw waits until the tap is over and no other field is being edited.
     2. What was typed in an open form and not added yet comes back after the redraw (a sync redraws at any time).
     3. The scroll position stays. */
  var IN_BLUR = false, TAP_AT = 0, RENDER_WANTED = false, DRAWN = null, REFOCUS = null;
  document.addEventListener('mousedown', function(){ TAP_AT = Date.now(); }, true);
  document.addEventListener('mouseup', function(){ setTimeout(function(){ TAP_AT = 0; }, 60); }, true);
  function editingNow(){
    var a = document.activeElement;
    return !!(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && a.type !== 'checkbox' && document.getElementById('app').contains(a));
  }
  function render(){
    if(!IN_BLUR){ renderNow(); return; }
    if(!RENDER_WANTED){ RENDER_WANTED = true; setTimeout(renderWhenFree, 0); }
  }
  function renderWhenFree(){
    if(!RENDER_WANTED) return;
    if((TAP_AT && Date.now() - TAP_AT < 1500) || editingNow()){ setTimeout(renderWhenFree, 80); return; }
    renderNow();
  }
  function onLeave(fn){ IN_BLUR = true; try{ fn(); } finally { IN_BLUR = false; } }
  function foldKey(d){
    var box = d.closest('[data-fold],[data-section]'), sm = d.querySelector('summary');
    return (box ? box.getAttribute('data-fold') || box.getAttribute('data-section') : '') + '|' + d.className + '|' + (sm ? sm.textContent.replace(/\d+/g, '') : '');
  }
  function formFields(d){ return Array.prototype.slice.call(d.querySelectorAll('input:not([type=hidden]):not([type=file]),select')); }
  var KEEP_FIELDS = '#dz-w,#dz-tk,#dz-tp,#dz-tg,#dz-nt,#dz-nc,#dz-nk,#dz-np,#dz-kg,#dz-mg';
  function keepDrafts(app){
    var out = {folds:{}, ids:{}};
    app.querySelectorAll('details[open]').forEach(function(d){
      if(d.hasAttribute('data-hold') || d.hasAttribute('data-debtrow') || d.id) return;
      out.folds[foldKey(d)] = d.classList.contains('add-fold') ? formFields(d).map(function(x){ return x.value; }) : [];
    });
    app.querySelectorAll(KEEP_FIELDS).forEach(function(x){
      var was = x.tagName === 'SELECT' ? null : x.defaultValue;
      if(x.value !== was) out.ids[x.id] = x.value;
    });
    return out;
  }
  function restoreDrafts(app, kept){
    app.querySelectorAll('details').forEach(function(d){
      var k = foldKey(d), vals = kept.folds[k];
      if(!vals) return;
      d.open = true;
      if(d.classList.contains('add-fold')) formFields(d).forEach(function(x, i){ if(vals[i] != null) x.value = vals[i]; });
      if(REFOCUS === k){ var first = d.querySelector('input[type=text],input[type=number]'); if(first) first.focus({preventScroll:true}); }
    });
    Object.keys(kept.ids).forEach(function(id){ var x = document.getElementById(id); if(x) x.value = kept.ids[id]; });
  }
  // After "הוסף": the form stays open and empty, ready for the next one. Selects and the subject keep their value.
  function formDone(el){
    var d = el.closest('.add-fold');
    if(!d) return;
    formFields(d).forEach(function(x){ if(x.tagName !== 'SELECT' && x.name !== 'cat') x.value = x.type === 'date' ? x.defaultValue : ''; });
    REFOCUS = foldKey(d);
  }
  // A missing or wrong field is marked and gets the cursor, instead of a button that does nothing.
  function badField(el, msg){
    if(!el) return;
    el.classList.add('field-bad'); el.focus();
    el.addEventListener('input', function(){ el.classList.remove('field-bad'); }, {once:true});
    if(msg) toast(msg);
  }

  /* One line at the bottom after an action: what happened, and "ביטול" (or a link) for a few seconds. */
  var toastTimer = null;
  function toast(text, label, fn){
    var el = document.getElementById('undo-toast');
    if(!el){ el = document.createElement('div'); el.id = 'undo-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = '<span></span>' + (label ? '<button type="button"></button>' : '');
    el.firstChild.textContent = text;
    var close = function(){ clearTimeout(toastTimer); el.classList.remove('on'); };
    if(label){ el.lastChild.textContent = label; el.lastChild.addEventListener('click', function(){ close(); fn(); }); }
    el.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(close, label ? 7000 : 3500);
  }
  function shortText(t){ t = String(t||''); return t.length > 28 ? t.slice(0, 27) + '…' : t; }
  // Removes items from a list with a way back. `get` returns the live list and `set` replaces it: a sync may have
  // brought a newer copy meanwhile, so undo puts back only what was removed, in its old place.
  function removeWithUndo(get, set, test, text, after){
    var list = get() || [], gone = [];
    list.forEach(function(x, i){ if(test(x)) gone.push([i, x]); });
    if(!gone.length) return;
    set(list.filter(function(x){ return !test(x); }));
    if(after) after();
    scheduleSave();
    toast(text, 'ביטול', function(){
      var now = (get() || []).slice();
      gone.forEach(function(g){ if(!now.some(function(x){ return x.id === g[1].id; })) now.splice(Math.min(g[0], now.length), 0, g[1]); });
      set(now);
      if(after) after();
      scheduleSave();
    });
  }
  function taskDone(id){
    var t = STATE.tasks.find(function(x){ return x.id === id; });
    if(t) removeWithUndo(function(){ return STATE.tasks; }, function(l){ STATE.tasks = l; }, function(x){ return x.id === id; }, 'בוצע: ' + shortText(t.text));
  }
  // Something was added to a list that lives on another page: say where it went.
  function wentTo(text, hash){ toast(text, 'לשם', function(){ window.location.hash = hash; }); }

  function renderNow(){
    RENDER_WANTED = false;
    var hash = currentRoute();
    var fn = routes[hash] || homeHTML;
    var appEl = document.getElementById('app');
    document.documentElement.classList.toggle('fin-dark', fn === financePageHTML);
    setNavOpen(false);
    var kept = DRAWN === hash ? keepDrafts(appEl) : null, scrollY = window.scrollY;
    appEl.innerHTML = appBarHTML(hash) + '<main class="page '+(PAGE_TINT[hash]||'')+'" data-page="'+(fn === homeHTML ? 'home' : hash.slice(1))+'">' + fn(STATE) + '</main>';
    bindFolds(appEl);
    bind();
    bindNav();
    bindCalWatches();
    if(kept){ restoreDrafts(appEl, kept); if(window.scrollY !== scrollY) window.scrollTo(0, scrollY); }
    REFOCUS = null; DRAWN = hash;
  }

  /* Click-to-edit: every [data-inline] element is a contenteditable span
     that looks like plain text. Click it to edit in place; Enter or
     clicking away saves, Esc reverts. Empty text is rejected for required
     fields (task/item/exercise names) and reverts to the previous value. */
  function bindInlineEdit(el, allowEmpty, onCommit){
    var original = el.textContent;
    el.addEventListener('focus', function(){
      original = el.textContent;
      el.classList.remove('is-empty');
    });
    el.addEventListener('keydown', function(e){
      if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); el.blur(); }
      else if(e.key==='Escape'){ e.preventDefault(); el.textContent = original; el.blur(); }
    });
    el.addEventListener('paste', function(e){
      // Fallback for browsers without plaintext-only: keep pasted content as plain text.
      if(!e.clipboardData) return;
      e.preventDefault();
      var txt = e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g,' ');
      document.execCommand('insertText', false, txt);
    });
    el.addEventListener('blur', function(){
      var v = el.textContent.replace(/\s+/g,' ').trim();
      if(v === original.replace(/\s+/g,' ').trim()){
        el.textContent = original;
        if(!v && el.classList.contains('inline-note')) el.classList.add('is-empty');
        return;
      }
      if(!v && !allowEmpty){ el.textContent = original; return; }
      onLeave(function(){ onCommit(v); });
    });
  }

  function bindAllInlineEdits(){
    document.querySelectorAll('[data-inline]').forEach(function(el){
      var kind = el.getAttribute('data-inline');
      if(kind === 'planedit'){
        // Finance plan values (actions and the 5 stocks): kept in finance.planEdits until the agent copies them to the vault.
        bindInlineEdit(el, true, function(v){
          if(/^i:.*:(sellTarget|review|exit)$/.test(el.getAttribute('data-pk')) && v && v !== '-' && !(meNum(v) > 0)){ render(); toast('מחיר הוא מספר, למשל 190'); return; }
          if(!STATE.finance) STATE.finance = {};
          var pe = STATE.finance.planEdits || (STATE.finance.planEdits = {});
          pe[el.getAttribute('data-pk')] = v; pe.at = new Date().toISOString().slice(0,10);
          scheduleSave();
        });
      } else if(kind === 'tasktext'){
        bindInlineEdit(el, false, function(v){
          var t = STATE.tasks.find(function(x){return x.id===el.getAttribute('data-task');});
          if(!t) return;
          t.text = v; scheduleSave();
        });
      } else if(kind === 'dzk' || kind === 'dzp' || kind === 'dzw' || kind === 'exw'){
        // Numbers edited in place: food calories/protein, weekly weight, exercise weight.
        bindInlineEdit(el, false, function(v){
          var n = parseFloat(String(v).replace(',', '.'));
          if(isNaN(n) || n < 0){ render(); return; }
          if(kind === 'exw'){
            var sd = STATE.sports.days.find(function(x){return x.id===el.getAttribute('data-day');});
            var sx = sd && sd.exercises[parseInt(el.getAttribute('data-ex'),10)];
            if(!sx) return;
            sx.lastWeight = n;
            sx.lastDate = new Date().toLocaleDateString('he-IL', {day:'numeric', month:'numeric', year:'numeric'});
          } else if(kind === 'dzw'){
            var wt = ((STATE.diet||{}).weights||[]).find(function(x){ return x.id === el.getAttribute('data-v'); });
            if(!wt || n < 30 || n > 250){ render(); return; }
            wt.kg = Math.round(n*10)/10;
          } else {
            var it = ((STATE.diet||{}).log||[]).find(function(x){ return x.id === el.getAttribute('data-v'); });
            if(!it) return;
            if(kind === 'dzk') it.kcal = Math.round(n); else it.protein = Math.round(n);
            it.ok = true;
          }
          scheduleSave();
        });
      } else if(kind === 'altw' || kind === 'altnote'){
        // Second weight / its note. Clearing the text removes it; when both are empty the row disappears.
        bindInlineEdit(el, true, function(v){
          var ad = STATE.sports.days.find(function(x){return x.id===el.getAttribute('data-day');});
          var ax = ad && ad.exercises[parseInt(el.getAttribute('data-ex'),10)];
          if(!ax) return;
          if(kind === 'altw'){
            if(!v){ delete ax.altWeight; }
            else {
              var an = parseFloat(String(v).replace(',', '.'));
              if(isNaN(an) || an < 0){ render(); return; }
              ax.altWeight = an;
            }
          } else {
            if(v) ax.altNote = v; else delete ax.altNote;
          }
          scheduleSave();
        });
      } else if(kind === 'exname' || kind === 'exsr'){
        bindInlineEdit(el, kind === 'exsr', function(v){
          var d = STATE.sports.days.find(function(x){return x.id===el.getAttribute('data-day');});
          if(!d) return;
          var ex = d.exercises[parseInt(el.getAttribute('data-ex'),10)];
          if(!ex) return;
          if(kind === 'exname') ex.name = v; else ex.setsReps = v;
          scheduleSave();
        });
      } else if(kind === 'dayname'){
        bindInlineEdit(el, false, function(v){
          var d = STATE.sports.days.find(function(x){return x.id===el.getAttribute('data-day');});
          if(!d) return;
          d.name = v;
          (STATE.sports.workoutLog||[]).forEach(function(w){ if(w.dayId===d.id) w.dayName = v; });
          scheduleSave();
        });
      } else if(kind === 'srtdate' || kind === 'srtcrew' || kind === 'srtquals' || kind === 'srtnote' || kind === 'srtlanding'){
        bindInlineEdit(el, kind !== 'srtdate', function(v){
          var d = srtFind(el.getAttribute('data-srt'));
          if(!d) return;
          if(kind === 'srtdate'){
            var iso = window.__DASH__.toIsoDate(v);
            if(!iso || iso < window.__DASH__.keepFrom()){ render(); toast(iso ? 'רק תאריך מהתקופה הנוכחית או מהקודמת' : 'תאריך לא תקין, למשל 24.12.26'); return; }
            var grp = el.getAttribute('data-group');
            if(grp) srtEnsure().days.forEach(function(x){ if(x.date===grp) x.date = iso; }); else d.date = iso;
          } else if(kind === 'srtcrew'){
            d[el.getAttribute('data-f')] = v;
          } else if(kind === 'srtlanding'){
            var ft = (d.flights||[])[parseInt(el.getAttribute('data-fl'),10)];
            if(!ft) return;
            var tm = window.__DASH__.normTime(v);
            if(v && !tm){ render(); toast('שעה לא תקינה, למשל 00:40'); return; }
            if(tm) ft.landing = tm; else delete ft.landing;
          } else if(kind === 'srtquals'){
            var f = (d.flights||[])[parseInt(el.getAttribute('data-fl'),10)];
            if(!f) return;
            f.quals = v;
          } else {
            if(v) d.note = v; else delete d.note;
          }
          scheduleSave();
        });
      } else if(kind === 'debtperson' || kind === 'debtitem' || kind === 'debtnote'){
        bindInlineEdit(el, kind === 'debtnote', function(v){
          var d = STATE.debts.find(function(x){return x.id===el.getAttribute('data-debt');});
          if(!d) return;
          if(kind === 'debtperson') d.person = v;
          else if(kind === 'debtitem') d.item = v;
          else { if(v) d.note = v; else delete d.note; }
          scheduleSave();
        });
      } else if(kind === 'leisuretext' || kind === 'leisurenote'){
        var section = el.getAttribute('data-section');
        var id = el.getAttribute('data-item');
        bindInlineEdit(el, kind === 'leisurenote', function(v){
          var it = ((STATE.leisure && STATE.leisure[section]) || []).find(function(x){return x.id===id;});
          if(!it) return;
          if(kind === 'leisuretext'){ it.text = v; scheduleSave(); return; }
          if(v) it.note = v; else delete it.note;
          delete it.authorPending; delete it.authorUnknown;
          scheduleSave();
        });
      }
    });
  }

  function bind(){
    bindAllInlineEdits();
    bindDiet();
    bindSorties();
    bindPlants();
    document.querySelectorAll('input[data-action="done"]').forEach(function(cb){
      cb.addEventListener('change', function(){
        var id = cb.getAttribute('data-task');
        taskDone(id);
      });
    });
    // The circle on the home page completes the task; the rest of the line opens the tasks page.
    document.querySelectorAll('[data-action="homedone"]').forEach(function(b){
      b.addEventListener('click', function(){ taskDone(b.getAttribute('data-task')); });
    });
    document.querySelectorAll('input[data-action="due"]').forEach(function(inp){
      inp.addEventListener('click', function(){ try{ inp.showPicker(); }catch(e){} });
      inp.addEventListener('change', function(){
        var t = STATE.tasks.find(function(x){return x.id===inp.getAttribute('data-task');});
        if(!t) return;
        if(inp.value) t.due = inp.value; else delete t.due;
        onLeave(scheduleSave);   // the iPhone picker reports each tap while it is still open
      });
    });
    document.querySelectorAll('[data-action="taskopen"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var li = btn.closest('li'), on = li.classList.toggle('open');
        OPEN_TASKS[li.getAttribute('data-task')] = on;
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
      });
    });
    document.querySelectorAll('[data-action="cattoggle"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var g = btn.closest('.task-cat-group'), on = g.classList.toggle('open');
        OPEN_CATS[g.getAttribute('data-cat')] = on;
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
      });
    });
    // "handled" needs two taps, so a touch while scrolling never hides an item.
    document.querySelectorAll('[data-action="attdone"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        if(!btn.classList.contains('ask')){
          btn.classList.add('ask'); btn.textContent = 'טופל?';
          setTimeout(function(){ btn.classList.remove('ask'); btn.textContent = '✓'; }, 4000);
          return;
        }
        var done = Object.assign({}, STATE.attentionDone || {});
        done[btn.getAttribute('data-key')] = btn.getAttribute('data-date');
        var key = btn.getAttribute('data-key'), was = (STATE.attentionDone || {})[key];
        STATE.attentionDone = done;
        scheduleSave();
        toast('סומן כטופל', 'ביטול', function(){
          var d2 = Object.assign({}, STATE.attentionDone || {});
          if(was) d2[key] = was; else delete d2[key];
          STATE.attentionDone = d2; scheduleSave();
        });
      });
    });
    document.querySelectorAll('[data-action="urgent"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-task');
        var idx = STATE.tasks.findIndex(function(x){return x.id===id;});
        if(idx === -1) return;
        var t = STATE.tasks[idx];
        var wasUrgent = t.urgent;
        t.urgent = !t.urgent;
        if(t.urgent && !wasUrgent){
          delete OPEN_TASKS[id];   // the line moves up folded (Shahar, 24.12.2026)
          // Jumps to the top of its own category: pull it out and reinsert
          // right before the first other task that shares its category.
          STATE.tasks.splice(idx, 1);
          var insertAt = STATE.tasks.findIndex(function(x){return x.cat===t.cat;});
          STATE.tasks.splice(insertAt===-1 ? STATE.tasks.length : insertAt, 0, t);
        }
        scheduleSave();
      });
    });
    document.querySelectorAll('select[data-action="movecat"]').forEach(function(sel){
      sel.addEventListener('change', function(){
        var id = sel.getAttribute('data-task');
        var t = STATE.tasks.find(function(x){return x.id===id;});
        if(!t) return;
        if(sel.value === '__new__'){
          var wrap = document.createElement('span');
          wrap.className = 'w-edit-row';
          wrap.style.display = 'inline-flex';
          wrap.innerHTML = '<input type="text" placeholder="שם קטגוריה חדשה" style="width:110px;font-family:\'Rubik\',sans-serif;font-size:12px;padding:4px 7px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);" /><button type="button">אישור</button>';
          sel.replaceWith(wrap);
          var inp = wrap.querySelector('input');
          var confirmBtn = wrap.querySelector('button');
          inp.focus();
          var commit = function(){
            var v = inp.value.trim();
            if(v){ t.cat = v; OPEN_CATS[v] = true; scheduleSave(); } else { render(); }
          };
          confirmBtn.addEventListener('click', commit);
          inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ commit(); } if(e.key==='Escape'){ render(); } });
        } else {
          t.cat = sel.value;
          OPEN_CATS[t.cat] = true;
          scheduleSave();
          toldIfMoved(t);
        }
      });
    });
    initDragReorder(document.getElementById('tasks-cat-list'), '.task-cat-group', '.task-cat .drag-hint', function(list){
      // Categories whose tasks are all under "עכשיו" are not on screen: they keep their place.
      var shown = list.map(function(el){ return el.getAttribute('data-cat'); }), q = shown.slice();
      STATE.categoryOrder = getCategoryOrder(STATE).map(function(c){ return shown.indexOf(c) >= 0 ? q.shift() : c; });
      scheduleSave();
    });
    document.querySelectorAll('.task-cat-group').forEach(function(group){
      var ul = group.querySelector('ul.tasks');
      var cat = group.getAttribute('data-cat');
      initDragReorder(ul, 'li', '.task-drag-handle', function(list){
        var ids = list.map(function(li){ return li.getAttribute('data-task'); });
        reorderCategoryTasks(cat, ids);
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="calunlink"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-task');
        var t = STATE.tasks.find(function(x){return x.id===id;});
        if(!t) return;
        delete t.cal;
        scheduleSave();
      });
    });
    document.querySelectorAll('.note-input[data-action="note"]').forEach(function(inp){
      var committed = inp.value;
      inp.addEventListener('keydown', function(e){
        if(e.key==='Enter'){ inp.blur(); }
        if(e.key==='Escape'){ inp.value = committed; inp.blur(); }
      });
      inp.addEventListener('blur', function(){
        var id = inp.getAttribute('data-task');
        var t = STATE.tasks.find(function(x){return x.id===id;});
        if(!t) return;
        var v = inp.value.trim();
        if(v !== (t.note || '')){
          t.note = v;
          onLeave(scheduleSave);
        }
      });
    });
    var toldIfMoved = function(t){
      var pr = window.__DASH__.content.propertyInfo(STATE);
      if(pr && t.cat === pr.taskCat && currentRoute() !== '#property') wentTo('המשימה בדף ' + pr.name, '#property');
    };
    var addBtn = document.querySelector('[data-action="addtask"]');
    if(addBtn){
      var doAdd = function(){
        var txtEl = document.querySelector('input[name="txt"]');
        var catEl = document.querySelector('input[name="cat"]');
        var txt = txtEl.value.trim();
        var cat = catEl.value.trim() || 'כללי';
        if(!txt){ badField(txtEl); return; }
        var item = {id:'t_'+Date.now()+'_'+Math.floor(Math.random()*1000), cat:cat, text:txt, urgent:false};
        var dueEl = document.querySelector('.add-task-row input[name="due"]');
        if(dueEl && dueEl.value) item.due = dueEl.value;
        STATE.tasks.push(item);
        OPEN_CATS[cat] = true;
        formDone(txtEl);
        scheduleSave();
        toldIfMoved(item);
      };
      addBtn.addEventListener('click', doAdd);
      addBtn.closest('.add-task-row').querySelectorAll('input[type=text]').forEach(function(inp){
        inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAdd(); } });
      });
    }
    var meRow = document.querySelector('.me-row');
    if(meRow){
      var meSel = meRow.querySelector('[name="meent"]'), meA = meRow.querySelector('[name="mea"]'), meB = meRow.querySelector('[name="meb"]');
      meSel.addEventListener('change', function(){
        var e = meEntities(STATE.finance).filter(function(x){return x.k===meSel.value;})[0] || {};
        meA.placeholder = e.la||''; meB.placeholder = e.lb||'';
        meA.value = e.a==null?'':String(e.a); meB.value = e.b==null?'':String(e.b);
      });
      meRow.querySelector('[data-action="mesave"]').addEventListener('click', function(){
        var k = meSel.value, kind = k.slice(0,1), id = k.slice(2), me = meStore(), a = meNum(meA.value);
        if(kind==='l'){
          var o = meLongObj(STATE.finance, id); if(!o) return;
          var e = me.longTerm && me.longTerm[id] ? me.longTerm[id] : {prev:{value:o.value, managementFee:o.managementFee}};
          if(a!=null){ o.value = a; e.value = a; }
          if(meB.value.trim()!==''){ o.managementFee = meB.value.trim(); e.managementFee = o.managementFee; }
          if(!me.longTerm) me.longTerm = {}; me.longTerm[id] = e; scheduleSave(); return;
        }
        var grp = kind==='h' ? 'holdings' : (kind==='b' ? 'bank' : 'shortTerm');
        var ent = (me[grp] && me[grp][id]) || {}, b = meNum(meB.value);
        var sc = (meEntities(STATE.finance).filter(function(x){return x.k===k;})[0]||{}).sc || 1;
        if(a!=null){ if(kind==='h') ent.shares = a; else { ent.units = Math.round(a/sc*10000)/10000; ent.unitsShown = a; } }
        if(b!=null) ent[kind==='h'?'costUsd':'costIls'] = b;
        if(!me[grp]) me[grp] = {}; me[grp][id] = ent; meApply();
      });
    }
    var meAdd = document.querySelector('.me-add-row');
    if(meAdd){
      meAdd.querySelector('[data-action="meadd"]').addEventListener('click', function(){
        var g = function(n){ return meAdd.querySelector('[name="'+n+'"]').value.trim(); };
        var kind = g('metype'), id = g('meid'), qty = meNum(g('meqty')), cost = meNum(g('mecost')), nm = g('mename');
        if(!id || qty==null) return;
        if(kind==='h') id = id.toUpperCase();
        var me = meStore(), grp = kind==='h' ? 'holdings' : (kind==='b' ? 'bank' : 'shortTerm'), ent = {};
        if(kind==='h'){ ent.shares = qty; if(cost!=null) ent.costUsd = cost; if(nm) ent.name = nm; }
        else { ent.units = qty; ent.unitsShown = qty; if(cost!=null) ent.costIls = cost; if(nm) ent.label = nm; }
        if(!me[grp]) me[grp] = {}; me[grp][id] = ent; meApply();
      });
    }
    document.querySelectorAll('[data-action="mecancel"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var grp = btn.getAttribute('data-g'), k = btn.getAttribute('data-k'), me = (STATE.finance||{}).manualEdits || {};
        var e = me[grp] && me[grp][k]; if(!e) return;
        if(grp==='longTerm'){ var o = meLongObj(STATE.finance, k); if(o && e.prev){ o.value = e.prev.value; o.managementFee = e.prev.managementFee; } }
        delete me[grp][k];
        if(!Object.keys(me[grp]).length) delete me[grp];
        if(grp!=='longTerm' && window.__DASH__.reloadPortfolio) window.__DASH__.reloadPortfolio();
        scheduleSave();
      });
    });
    var addActBtn = document.querySelector('[data-action="addplanact"]');
    if(addActBtn){
      var actRow = addActBtn.closest('.plan-add-row');
      var doAddAct = function(){
        var g = function(n){ return actRow.querySelector('[name="'+n+'"]').value.trim(); };
        var item = g('paitem'); if(!item) return;
        var a = {id:'pa_'+Date.now()+'_'+Math.floor(Math.random()*1000), item:item, side:g('paside')};
        ['units','amount','limit','until'].forEach(function(k){ var v = g('pa'+k); if(v) a[k] = v; });
        if(!STATE.finance) STATE.finance = {};
        if(!STATE.finance.planManual) STATE.finance.planManual = [];
        STATE.finance.planManual.push(a);
        scheduleSave();
      };
      addActBtn.addEventListener('click', doAddAct);
      actRow.querySelectorAll('input').forEach(function(inp){
        inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAddAct(); } });
      });
    }
    document.querySelectorAll('[data-action="delplanact"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-id');
        if(STATE.finance) STATE.finance.planManual = (STATE.finance.planManual||[]).filter(function(x){return x.id!==id;});
        scheduleSave();
      });
    });
    var addDebtBtn = document.querySelector('[data-action="adddebt"]');
    if(addDebtBtn){
      var debtRow = addDebtBtn.closest('.debt-add-row');
      var doAddDebt = function(){
        var personEl = debtRow.querySelector('input[name="debtperson"]'), itemEl = debtRow.querySelector('input[name="debtitem"]');
        var person = personEl.value.trim(), item = itemEl.value.trim();
        var note = debtRow.querySelector('input[name="debtnote"]').value.trim();
        var dir = debtRow.querySelector('select[name="debtdir"]').value;
        if(!person || !item){ badField(person ? itemEl : personEl); return; }
        var d = {id:'d_'+Date.now()+'_'+Math.floor(Math.random()*1000), direction:dir, person:person, item:item};
        if(note) d.note = note;
        if(!STATE.debts) STATE.debts = [];
        STATE.debts.push(d);
        formDone(itemEl);
        scheduleSave();
        var money = window.__DASH__.content.isMoneyDebt(d);
        if(money && currentRoute() === '#tasks') wentTo('נשמר בחובות', '#debts');
        else if(!money && currentRoute() === '#debts') wentTo('נשמר בדברים שהושאלו, בדף המשימות', '#tasks');
      };
      addDebtBtn.addEventListener('click', doAddDebt);
      debtRow.querySelectorAll('input').forEach(function(inp){
        inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAddDebt(); } });
      });
    }
    document.querySelectorAll('[data-hold]').forEach(function(el){
      el.addEventListener('toggle', function(){ OPEN_HOLD[el.getAttribute('data-hold')] = el.open; });
    });
    document.querySelectorAll('[data-debtrow]').forEach(function(el){
      el.addEventListener('toggle', function(){ OPEN_DEBTS[el.getAttribute('data-debtrow')] = el.open; });
    });
    document.querySelectorAll('[data-action="deldebt"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-debt');
        var gone = (STATE.debts||[]).find(function(d){ return d.id===id; }) || {};
        removeWithUndo(function(){ return STATE.debts; }, function(l){ STATE.debts = l; }, function(d){ return d.id===id; },
          'ירד מהרשימה: ' + shortText(gone.person + ', ' + gone.item));
      });
    });
    document.querySelectorAll('.log-btn[data-action="logday"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-day');
        var d = STATE.sports.days.find(function(x){return x.id===id;});
        var today = heDay(todayIsoDate()), before = d.lastDone, wid = 'wl_'+Date.now()+'_'+Math.floor(Math.random()*1000);
        if(!STATE.sports.workoutLog) STATE.sports.workoutLog = [];
        if(STATE.sports.workoutLog.some(function(w){ return w.dayId===id && w.date===today; })){ toast(d.name + ' כבר רשום להיום'); return; }
        d.lastDone = today;
        STATE.sports.workoutLog.push({id:wid, dayId:d.id, dayName:d.name, date:today});
        scheduleSave();
        toast('נרשם: ' + d.name, 'ביטול', function(){
          STATE.sports.workoutLog = (STATE.sports.workoutLog||[]).filter(function(w){ return w.id!==wid; });
          var d2 = STATE.sports.days.find(function(x){return x.id===id;}); if(d2) d2.lastDone = before;
          scheduleSave();
        });
      });
    });
    document.querySelectorAll('[data-action="addrun"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var dateInp = document.querySelector('input[name="rundate"]');
        var kmInp = document.querySelector('input[name="runkm"]');
        var minInp = document.querySelector('input[name="runmin"]');
        var kmVal = parseFloat(kmInp.value);
        var minVal = parseFloat(minInp.value);
        if(!kmVal || !minVal){ badField(kmVal ? minInp : kmInp); return; }
        if(dateInp.value > todayIsoDate()){ badField(dateInp, 'התאריך עוד לא הגיע'); return; }
        var dateStr;
        if(dateInp.value){
          var parts = dateInp.value.split('-'); // yyyy-mm-dd
          dateStr = parseInt(parts[2],10)+'.'+parseInt(parts[1],10)+'.'+parts[0];
        } else {
          dateStr = new Date().toLocaleDateString('he-IL', {day:'numeric', month:'numeric', year:'numeric'});
        }
        if(!STATE.sports.runs) STATE.sports.runs = [];
        STATE.sports.runs.push({id:'run_'+Date.now()+'_'+Math.floor(Math.random()*1000), date:dateStr, km:kmVal, minutes:minVal});
        formDone(btn);
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="delrun"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-run');
        removeWithUndo(function(){ return STATE.sports.runs; }, function(l){ STATE.sports.runs = l; }, function(r){ return r.id===id; }, 'הריצה נמחקה');
      });
    });
    document.querySelectorAll('[data-action="addwl"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var daySel = document.querySelector('select[name="wlday"]');
        var dateInp = document.querySelector('input[name="wldate"]');
        if(!daySel) return;
        if(dateInp && dateInp.value > todayIsoDate()){ badField(dateInp, 'התאריך עוד לא הגיע'); return; }
        var dayId = daySel.value;
        var dateStr;
        if(dateInp && dateInp.value){
          var parts = dateInp.value.split('-'); // yyyy-mm-dd
          dateStr = parseInt(parts[2],10)+'.'+parseInt(parts[1],10)+'.'+parts[0];
        } else {
          dateStr = new Date().toLocaleDateString('he-IL', {day:'numeric', month:'numeric', year:'numeric'});
        }
        addWorkoutLogEntry(dayId, dateStr);
      });
    });
    document.querySelectorAll('[data-action="delwl"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        deleteWorkoutLogEntry(btn.getAttribute('data-wl'));
      });
    });
    document.querySelectorAll('.edit-w-btn[data-action="editwl"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-wl');
        var w = (STATE.sports.workoutLog||[]).find(function(x){return x.id===id;});
        if(!w) return;
        var cell = document.querySelector('[data-wldatecell="'+id+'"]');
        if(!cell) return;
        var dt = parseHeDate(w.date);
        var iso = dt
          ? (dt.getFullYear()+'-'+((dt.getMonth()+1)<10?'0':'')+(dt.getMonth()+1)+'-'+(dt.getDate()<10?'0':'')+dt.getDate())
          : todayIsoDate();
        cell.innerHTML = '<span class="w-edit-row"><input type="date" value="'+iso+'" data-wldateinput /><button type="button" data-wlsave>שמור</button></span>';
        var inp = cell.querySelector('[data-wldateinput]');
        var saveBtn = cell.querySelector('[data-wlsave]');
        var commit = function(){
          var v = inp.value;
          if(v){
            var parts = v.split('-');
            var dateStr = parseInt(parts[2],10)+'.'+parseInt(parts[1],10)+'.'+parts[0];
            updateWorkoutLogDate(id, dateStr);
          } else {
            render();
          }
        };
        saveBtn.addEventListener('click', commit);
        inp.addEventListener('keydown', function(e){
          if(e.key==='Enter'){ commit(); }
          if(e.key==='Escape'){ render(); }
        });
      });
    });
    (STATE.sports.days||[]).forEach(function(d){
      var body = document.getElementById('ex-body-'+d.id);
      initDragReorder(body, 'tr', '.ex-drag-handle', function(list){
        d.exercises = list.map(function(tr){ return d.exercises[parseInt(tr.getAttribute('data-exi'),10)]; });
        scheduleSave();
      });
    });
    document.querySelectorAll('[data-action="delday"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var id = btn.getAttribute('data-day');
        var d = STATE.sports.days.find(function(x){return x.id===id;});
        if(!d) return;
        var n = (d.exercises||[]).length;
        if(!window.confirm('למחוק את "'+d.name+'"'+(n?' ואת '+n+' התרגילים שבו':'')+'?')) return;
        deleteWorkoutDay(id);
      });
    });
    var addDayBtn = document.querySelector('[data-action="addday"]');
    if(addDayBtn){
      var dayInp = addDayBtn.closest('.add-ex-panel').querySelector('.add-day-name-input');
      var doAddDay = function(){ var v = dayInp.value.trim(); if(!v){ badField(dayInp); return; } formDone(dayInp); addWorkoutDay(v); };
      addDayBtn.addEventListener('click', doAddDay);
      dayInp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAddDay(); } });
    }
    document.querySelectorAll('[data-action="delex"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        deleteExercise(btn.getAttribute('data-day'), parseInt(btn.getAttribute('data-ex'),10));
      });
    });
    document.querySelectorAll('[data-action="addex"]').forEach(function(btn){
      var panel = btn.closest('.add-ex-panel');
      var nameInp = panel.querySelector('.add-ex-name-input');
      var srInp = panel.querySelector('.add-ex-sr-input');
      var doAddEx = function(){
        var name = nameInp.value.trim();
        var sr = srInp.value.trim();
        if(!name){ badField(nameInp); return; }
        formDone(btn);
        addExercise(btn.getAttribute('data-day'), name, sr);
      };
      btn.addEventListener('click', doAddEx);
      [nameInp, srInp].forEach(function(inp){
        inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAddEx(); } });
      });
    });
    // "+ משקל נוסף": shown only while the exercise's main weight (or "ללא משקל") has focus.
    document.querySelectorAll('td.exw').forEach(function(cell){
      var add = cell.querySelector('.ex-alt-add');
      var main = cell.querySelector('[data-inline="exw"], .exw-none');
      if(!add || !main || add.hidden) return;
      var hideT = null;
      main.addEventListener('focus', function(){ clearTimeout(hideT); cell.classList.add('alt-open'); });
      main.addEventListener('blur', function(){ hideT = setTimeout(function(){ cell.classList.remove('alt-open'); }, 400); });
      // Keep focus on the number while pressing the button, so the button doesn't vanish under the finger.
      add.addEventListener('mousedown', function(e){ e.preventDefault(); });
      add.addEventListener('click', function(){
        clearTimeout(hideT);
        cell.classList.remove('alt-open');
        add.remove();
        var row = cell.querySelector('.ex-alt');
        row.hidden = false;
        row.querySelector('.ex-alt-w').focus();
      });
    });
    document.querySelectorAll('.edit-w-btn[data-action="editw"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var dayId = btn.getAttribute('data-day');
        var exi = parseInt(btn.getAttribute('data-ex'),10);
        var d = STATE.sports.days.find(function(x){return x.id===dayId;});
        var ex = d.exercises[exi];
        var cell = document.querySelector('[data-wcell="'+dayId+'|'+exi+'"]');
        cell.innerHTML = '<div class="w-edit-row"><input type="number" step="0.5" value="'+(ex.lastWeight!=null?ex.lastWeight:'')+'" data-winput /><button data-wsave>שמור</button></div>';
        cell.querySelector('[data-wsave]').addEventListener('click', function(){
          var val = parseFloat(cell.querySelector('[data-winput]').value);
          if(!isNaN(val)){
            ex.lastWeight = val;
            ex.lastDate = new Date().toLocaleDateString('he-IL', {day:'numeric', month:'numeric', year:'numeric'});
          }
          scheduleSave();
        });
        cell.querySelector('[data-winput]').addEventListener('keydown', function(e){
          if(e.key==='Enter'){ cell.querySelector('[data-wsave]').click(); }
        });
      });
    });
    document.querySelectorAll('[data-action="addleisure"]').forEach(function(btn){
      var panel = btn.closest('.add-task-panel');
      var inp = panel.querySelector('input[name="txt"]');
      var noteInp = panel.querySelector('input[name="note"]');
      var section = btn.getAttribute('data-section');
      var doAdd = function(){
        var v = inp.value.trim();
        if(!v){ badField(inp); return; }
        var noteVal = noteInp ? noteInp.value.trim() : '';
        if(!STATE.leisure) STATE.leisure = {books:[],movies:[],travel:[],learning:[]};
        if(!STATE.leisure[section]) STATE.leisure[section] = [];
        var item = {id:'lz_'+Date.now()+'_'+Math.floor(Math.random()*1000), text:v};
        if(noteVal) item.note = noteVal;
        STATE.leisure[section].push(item);
        formDone(inp);
        scheduleSave();
      };
      btn.addEventListener('click', doAdd);
      inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAdd(); } });
      if(noteInp){
        noteInp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ doAdd(); } });
      }
    });
    document.querySelectorAll('[data-action="delleisure"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var section = btn.getAttribute('data-section');
        var id = btn.getAttribute('data-item');
        if(STATE.leisure && STATE.leisure[section]){
          var gone = STATE.leisure[section].find(function(x){ return x.id===id; }) || {};
          removeWithUndo(function(){ return STATE.leisure[section]; }, function(l){ STATE.leisure[section] = l; }, function(x){ return x.id===id; }, 'נמחק: ' + shortText(gone.text));
        }
      });
    });
    document.querySelectorAll('.tamar-btn[data-action="toggletamar"]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var section = btn.getAttribute('data-section');
        var id = btn.getAttribute('data-item');
        var list = (STATE.leisure && STATE.leisure[section]) || [];
        var it = list.find(function(x){return x.id===id;});
        if(!it) return;
        it.tamarLikes = !it.tamarLikes;
        scheduleSave();
      });
    });
    ['books','movies','travel','learning','cooking'].forEach(function(section){
      var ul = document.getElementById('leisure-list-'+section);
      if(!ul) return;
      initDragReorder(ul, 'li', '.task-drag-handle', function(list){
        var ids = list.map(function(li){ return li.getAttribute('data-task'); });
        var byId = {};
        (STATE.leisure[section]||[]).forEach(function(it){ byId[it.id]=it; });
        STATE.leisure[section] = ids.map(function(id){ return byId[id]; }).filter(Boolean);
        scheduleSave();
      });
    });
    var leisureSectionsEl = document.getElementById('leisure-sections');
    if(leisureSectionsEl){
      initDragReorder(leisureSectionsEl, '.leisure-section-group', '.leisure-sec-drag', function(list){
        STATE.leisureSectionOrder = list.map(function(el){ return el.getAttribute('data-section'); });
        scheduleSave();
      });
    }
  }

  function documentHTML(state){
    var fontLink = document.getElementById('app-font-link').outerHTML;
    var styleTag = document.getElementById('app-style').outerHTML;
    var scriptTag = document.getElementById('app-script').outerHTML;
    var stateScript = '<script id="state-data" type="application/json">'+JSON.stringify(state)+'<\/script>';
    return '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">'
         + '<meta name="viewport" content="width=device-width, initial-scale=1">'
         + '<title>הדשבורד של שחר</title>'
         + fontLink + styleTag
         + '</head><body><div id="app"></div>' + stateScript + scriptTag + '</body></html>';
  }

  var isPublishing = false;
  var needsSave = false;

  function setSavingUI(on){ return; /* saving is local and instant now */
    var app = document.getElementById('app');
    if(app){ app.classList.toggle('saving', on); }
    var toast = document.getElementById('save-toast');
    if(on){
      if(!toast){
        toast = document.createElement('div');
        toast.id = 'save-toast';
        toast.className = 'save-toast';
        toast.textContent = 'שומר שינויים…';
        document.body.appendChild(toast);
      }
    } else if(toast){
      toast.remove();
    }
  }

  function scheduleSave(){
    // Remember which page we're on (in this browser tab only) so a
    // reload-after-publish restores it instead of landing on the home page.
    // Deliberately not written into STATE — that's shared/published, and
    // opening the dashboard link should always start at the home page.
    try{ sessionStorage.setItem('lastRoute', currentRoute()); }catch(e){}
    // Render immediately (optimistic), then publish right away — no artificial
    // delay. The UI locks (pointer-events off) while a publish is in flight so
    // a second click can never land mid-publish and get lost when the page
    // auto-reloads to the newly published version.
    render();
    needsSave = true;
    if(!isPublishing){ flushSave(); }
  }

  async function flushSave(){
    isPublishing = true;
    setSavingUI(true);
    while(needsSave){
      needsSave = false;
      try{
        window.__DASH__.save(STATE);
      }catch(err){
        // conflict or publish error: local view already reflects the change;
        // if another change was queued meanwhile (needsSave) the loop retries.
      }
    }
    isPublishing = false;
    setSavingUI(false);
  }

  // One-time migration: seeds the new "leisure" (פנאי) section the first time
  // this dashboard loads after the feature shipped, so it isn't just an empty
  // page. Books are prefilled from what Shahar has actually said he wants to
  // read; movies/travel start empty since he hasn't named specific ones yet.
  // Runs only once — once STATE.leisure exists, this is a no-op forever.
  function ensureLeisureDefaults(){
    if(STATE.leisure) return false;
    STATE.leisure = {
      books: [
        {id:'lz_book_1', text:'Outliers', note:'מלקולם גלדוול'},
        {id:'lz_book_2', text:'Grit', note:'אנג׳לה דאקוורת׳'},
        {id:'lz_book_3', text:'ספר (טרם נבחר איזה)', note:'דויד גרוסמן'},
        {id:'lz_book_4', text:'ספר (טרם נבחר איזה)', note:'אשכול נבו'}
      ],
      movies: [],
      travel: []
    };
    return true;
  }

  // One-time migration: adds the "נושאים ללמידה" (learning topics) list the
  // first time this dashboard loads after that feature shipped. Prefilled
  // with the topics Shahar named when asking for this — each can carry a
  // free-text note, same as the other leisure sections. Runs only once —
  // once STATE.leisure.learning exists (even as an empty array), it's a
  // no-op forever, so items he deletes later never come back.
  function ensureLearningDefaults(){
    if(!STATE.leisure) STATE.leisure = {books:[],movies:[],travel:[],learning:[]};
    if(STATE.leisure.learning) return false;
    STATE.leisure.learning = [
      {id:'lz_learn_1', text:'יצירת סוכני AI (AI agents)'},
      {id:'lz_learn_2', text:'יצירת אפליקציה בעזרת AI'},
      {id:'lz_learn_3', text:'השקעות עם AI'}
    ];
    return true;
  }

  window.__DASH__.onRemoteState(function(next){ STATE = next; renderNow(); });
  // A link opens a page at its top; the back button returns to where you were on it.
  var SCROLLS = {}, byLink = false;
  if('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('scroll', function(){ if(DRAWN === currentRoute()) SCROLLS[DRAWN] = window.scrollY; }, {passive:true});
  document.addEventListener('click', function(e){ if(e.target.closest && e.target.closest('a[href^="#"]')) { byLink = true; setTimeout(function(){ byLink = false; }, 300); } }, true);
  window.addEventListener('hashchange', function(){
    var back = !byLink, y = SCROLLS[currentRoute()] || 0;
    renderNow();
    byLink = false;
    window.scrollTo(0, back ? y : 0);
  });
  // The daily change resets at 00:00 Israel time: an app left open overnight redraws when it comes back.
  var renderDay = window.__DASH__.israelDay ? window.__DASH__.israelDay() : '';
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState !== 'visible' || !window.__DASH__.israelDay) return;
    var d = window.__DASH__.israelDay();
    if(d !== renderDay){ renderDay = d; render(); }
  });
  // The same for an app that stays on the screen over midnight.
  setInterval(function(){
    if(document.visibilityState !== 'visible' || !window.__DASH__.israelDay || editingNow()) return;
    var d = window.__DASH__.israelDay();
    if(d !== renderDay){ renderDay = d; render(); }
  }, 60000);
  // One-time cleanup on load: drop workout log entries older than the 14-day
  // graph window. Only triggers a save/republish when something was actually
  // pruned, so a normal load with nothing stale doesn't cause an extra publish.
  var neededMigrationSave = false;
  if(pruneOldWorkoutLog()) neededMigrationSave = true;
  if(ensureLeisureDefaults()) neededMigrationSave = true;
  if(ensureLearningDefaults()) neededMigrationSave = true;
  if(ensureDietDefaults()) neededMigrationSave = true;
  if(neededMigrationSave){ scheduleSave(); } else { render(); }
})();
