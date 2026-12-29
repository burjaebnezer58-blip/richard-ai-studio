(() => {
  function buildDashboard() {
    if (document.getElementById('rd-app-shell')) return;
    const header = document.querySelector('.topnav');
    const hero = document.querySelector('.hero');
    const featureWrap = document.querySelector('.feature-strip')?.parentElement;
    const studio = document.getElementById('studio');
    const prompt = document.getElementById('prompt');
    const footer = document.querySelector('.footer');
    if (!header || !hero || !studio || !prompt) return;

    const links = [...header.querySelectorAll('.navlinks a')];
    const linkFor = (label) => links.find(a => a.textContent.trim().toLowerCase() === label.toLowerCase());
    const hrefFor = (label, fallback) => linkFor(label)?.getAttribute('href') || fallback;

    const style = document.createElement('style');
    style.textContent = `
      :root{--rd-blue:#1260dc;--rd-purple:#7a28d8;--rd-ink:#10224a;--rd-muted:#5d6b83;--rd-border:#d7e2f3}
      body{background:#f4f7ff;overflow-x:hidden}
      .topnav{position:sticky;top:0;z-index:50;background:#fff;border-bottom:1px solid #dce6f5;box-shadow:0 3px 16px rgba(22,55,105,.06)}
      .topnav .wrap{max-width:none;padding:8px 20px;gap:18px}
      .brand{min-width:220px}
      .brand-mark{background:linear-gradient(135deg,#1674ef,#7c3aed)}
      .navlinks{gap:4px;flex:1;justify-content:center}
      .navlinks a{padding:12px 13px;border-radius:13px;font-weight:700}
      .navlinks a.active,.navlinks a:hover{background:#eaf2ff;color:#145bd4}
      #rd-app-shell{display:grid;grid-template-columns:218px minmax(0,1fr);gap:18px;max-width:1680px;margin:16px auto;padding:0 18px;height:calc(100vh - 92px);min-height:610px}
      #rd-sidebar{display:flex;flex-direction:column;gap:14px;min-height:0}
      .rd-side-card{background:#fff;border:1px solid var(--rd-border);border-radius:16px;padding:12px;box-shadow:0 5px 18px rgba(26,61,116,.05)}
      .rd-side-title{font-size:13px;font-weight:900;color:#fff;background:linear-gradient(90deg,#0759d5,#2879ed);padding:13px;border-radius:11px;margin:-2px -2px 10px}
      .rd-side-link{display:flex;align-items:center;gap:10px;text-decoration:none;color:#17294b;padding:11px 10px;border-radius:10px;font-size:13px;font-weight:700}
      .rd-side-link:hover,.rd-side-link.active{background:#eaf2ff;color:#125edb}
      .rd-impact{background:linear-gradient(160deg,#eff7ff,#e5f0ff);border:1px solid #c6dcff;border-radius:16px;padding:15px;text-align:center}
      .rd-impact h4{margin:0 0 12px;color:#163d8b;font-size:14px}
      .rd-impact strong{display:block;color:#155bd2;font-size:23px;line-height:1.15;margin-top:8px}
      .rd-impact span{font-size:11px;color:#324b79}
      #rd-main{min-width:0;min-height:0;display:flex;flex-direction:column;gap:12px;overflow:auto;padding:0 2px 14px}
      #rd-main .hero{padding:20px 24px;border-radius:18px;min-height:154px;background:linear-gradient(110deg,#dff3ff 0%,#f1eaff 55%,#fff0e4 100%);color:#10224a;border:1px solid #c9dff7;box-shadow:0 6px 20px rgba(30,80,140,.07)}
      #rd-main .hero-grid{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:18px;align-items:center}
      #rd-main .hero h1{font-size:clamp(25px,2.4vw,37px);color:#10245a;margin:5px 0 8px;line-height:1.1}
      #rd-main .hero h1 span{color:#7226c9;background:none}
      #rd-main .hero .eyebrow{color:#145ed3!important;font-weight:900}
      #rd-main .hero p.lead{font-size:14px;color:#273d65;line-height:1.45;margin:0}
      #rd-main .hero-ctas{margin-top:12px}
      #rd-main .hero-stats{display:flex;gap:18px;margin-top:13px;flex-wrap:wrap}
      #rd-main .hero-stats div{padding:0;background:transparent;border:0;display:flex;align-items:baseline;gap:6px}
      #rd-main .hero-stats b{font-size:18px;color:#155bd2}
      #rd-main .hero-stats span{font-size:11px;color:#324b79}
      #rd-main .account-card{padding:13px;border-radius:14px;box-shadow:none;border:1px solid #dbe5f5;max-height:270px;overflow:auto}
      #rd-main .account-card h2{font-size:17px;margin:0}
      #rd-main .account-card label{font-size:11px;margin-top:6px}
      #rd-main .account-card input{padding:7px 9px;font-size:12px}
      #rd-main .account-card .signin-row{gap:6px}
      #rd-main .account-card button{padding:8px 10px;font-size:12px}
      #rd-main .feature-strip{display:none}
      #rd-main .section{padding:0;margin:0}
      #rd-main .section>.wrap{max-width:none;padding:0}
      #rd-main .section-head{display:none}
      .rd-workarea{display:grid;grid-template-columns:minmax(480px,1fr) 320px;gap:14px;align-items:start}
      #rd-main .workspace{padding:14px;border:1px solid #cbd9ee;border-radius:17px;background:#fff;box-shadow:0 6px 22px rgba(27,60,112,.06)}
      #rd-main .stepper{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      #rd-main .step{padding:10px;border:1px solid #e2e9f5;border-radius:12px;margin:0}
      #rd-main .step-head{margin-bottom:8px}
      #rd-main .step-head h3{font-size:14px;margin:0}
      #rd-main .step-head p{font-size:11px;margin:3px 0 0}
      #rd-main .step-num{width:25px;height:25px;font-size:12px}
      #rd-main .two-col{gap:8px}
      #rd-main label{font-size:11px}
      #rd-main select,#rd-main input,#rd-main textarea{padding:8px 10px;font-size:12px}
      #rd-main .chips{gap:5px}
      #rd-main .chip{padding:6px 9px;font-size:11px}
      #rd-main #stepCurriculum{grid-column:1/-1}
      #rd-main #stepClass{grid-column:1/-1}
      #rd-main #subjectStep,#rd-main #topicStep,#rd-main #detailsStep,#rd-main #outputStep{grid-column:1/-1}
      #rd-main #classGrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
      #rd-main #classGrid .chip{min-width:0}
      .rd-quick-panel{background:#fff;border:1px solid #d5e0f1;border-radius:16px;overflow:hidden;box-shadow:0 6px 22px rgba(27,60,112,.06)}
      .rd-quick-head{background:linear-gradient(90deg,#7624d6,#9b35e8);color:#fff;padding:12px 15px;font-size:15px;font-weight:900}
      .rd-quick-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:9px}
      .rd-quick{min-height:91px;padding:10px 8px;border-radius:12px;text-decoration:none;color:#17294b;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border:1px solid #e4eaf5}
      .rd-quick:nth-child(1){background:#ffe5ef}.rd-quick:nth-child(2){background:#fff0d6}.rd-quick:nth-child(3){background:#e5f8e6}.rd-quick:nth-child(4){background:#e2f2ff}.rd-quick:nth-child(5){background:#f0e8ff}.rd-quick:nth-child(6){background:#dcf9fb}.rd-quick:nth-child(7){background:#f9e7ff}
      .rd-quick:hover{transform:translateY(-2px);box-shadow:0 5px 14px rgba(30,60,110,.1)}
      .rd-quick i{font-style:normal;font-size:23px;margin-bottom:4px}
      .rd-quick b{font-size:11px}.rd-quick small{font-size:10px;line-height:1.3;margin-top:3px}
      .rd-trust{margin:0 9px 9px;padding:13px;border-radius:12px;background:#e8f9e9;border:1px solid #c8e9cc;color:#14532d;font-size:12px;font-weight:800}
      #rd-main #prompt{display:none}
      #rd-main.rd-prompt-mode #studio{display:none}
      #rd-main.rd-prompt-mode #prompt{display:block}
      #rd-main.rd-prompt-mode .rd-workarea{display:none}
      #rd-main #prompt .wrap{max-width:none}
      #rd-main #prompt .section-head{display:block}
      #rd-main #prompt .section-head h2{font-size:23px}
      .rd-side-bottom{margin-top:auto;font-size:11px;color:#71819a;text-align:center;padding:10px}
      @media(max-width:1120px){#rd-app-shell{grid-template-columns:185px minmax(0,1fr);padding:0 10px}.rd-workarea{grid-template-columns:minmax(0,1fr) 270px}.rd-quick{min-height:82px}}
      @media(max-width:900px){#rd-app-shell{display:block;height:auto;min-height:0}#rd-sidebar{display:none}#rd-main{overflow:visible}.rd-workarea{grid-template-columns:1fr}.rd-quick-panel{order:2}#rd-main .hero-grid{grid-template-columns:1fr}#rd-main .account-card{max-width:100%}}
      @media(max-width:650px){.topnav .wrap{flex-wrap:wrap}.brand{min-width:0}.navlinks{overflow:auto;justify-content:flex-start}#rd-main .stepper{grid-template-columns:1fr}#rd-main #classGrid{grid-template-columns:repeat(3,minmax(0,1fr))}.rd-quick-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    `;
    document.head.appendChild(style);

    const shell = document.createElement('div');
    shell.id = 'rd-app-shell';
    const sidebar = document.createElement('aside');
    sidebar.id = 'rd-sidebar';
    sidebar.innerHTML = `
      <div class="rd-side-card">
        <div class="rd-side-title">✦ Teacher Workspace</div>
        <a class="rd-side-link active" href="#top">🏠 Dashboard</a>
        <a class="rd-side-link" href="#recentBox">📁 My Resources</a>
        <a class="rd-side-link" href="#outputStep">📘 Resource Library</a>
        <a class="rd-side-link" href="/global-curriculum.html">👥 My Classroom</a>
        <a class="rd-side-link" href="#accountCard">⚙️ Account Settings</a>
        <a class="rd-side-link" href="/chat.html">🎧 Help & Support</a>
        <a class="rd-side-link" href="#accountCard">↪ Sign in / out</a>
      </div>
      <div class="rd-impact">
        <h4>🌍 Our Global Impact</h4>
        <strong>197</strong><span>Countries</span>
        <strong>103</strong><span>Curricula & Programmes</span>
        <strong>20</strong><span>Generators</span>
      </div>
      <div class="rd-side-bottom">Richard AI Studio<br>Learn · Create · Teach · Grow</div>
    `;

    const main = document.createElement('main');
    main.id = 'rd-main';
    const content = document.createElement('div');
    content.className = 'rd-workarea';
    const quick = document.createElement('aside');
    quick.className = 'rd-quick-panel';
    quick.innerHTML = `
      <div class="rd-quick-head">7 WORKSPACES</div>
      <div class="rd-quick-grid">
        <a class="rd-quick" href="#studio"><i>📝</i><b>01 Create</b><small>Build lesson plans & resources</small></a>
        <a class="rd-quick" href="#prompt"><i>⚡</i><b>02 One Prompt</b><small>Get multiple resources</small></a>
        <a class="rd-quick" href="${hrefFor('Videos','/videos.html')}"><i>▶️</i><b>03 Videos</b><small>Create educational videos</small></a>
        <a class="rd-quick" href="${hrefFor('Plans','/plans.html')}"><i>🗓️</i><b>04 Plans</b><small>Explore lesson plans</small></a>
        <a class="rd-quick" href="${hrefFor('Global curriculum','/global-curriculum.html')}"><i>🌍</i><b>05 Global Curriculum</b><small>Any country, any syllabus</small></a>
        <a class="rd-quick" href="${hrefFor('AI Chat','/chat.html')}"><i>💬</i><b>06 AI Chat</b><small>Get teaching help</small></a>
        <a class="rd-quick" href="${hrefFor('Voice Tutor','/voice.html')}"><i>🎙️</i><b>07 Voice Tutor</b><small>Practise and learn</small></a>
      </div>
      <div class="rd-trust">✓ Trusted by Educators Worldwide<br><small>Powerful tools. Endless possibilities.</small></div>
    `;

    // Move the complete sections, not only their inner .wrap elements.
    // Keeping #studio and #prompt on their section nodes preserves styling and navigation.
    hero.remove();
    studio.remove();
    prompt.remove();
    if (featureWrap) featureWrap.remove();
    if (footer) footer.remove();

    main.append(hero);
    main.append(content);
    content.append(studio);
    content.append(quick);
    main.append(prompt);
    if (footer) main.append(footer);
    shell.append(sidebar, main);
    header.insertAdjacentElement('afterend', shell);

    // Switch between the main Create workspace and One Prompt without a long page jump.
    const onePromptLinks = [...document.querySelectorAll('a[href="#prompt"]')];
    onePromptLinks.forEach(a => a.addEventListener('click', e => {
      e.preventDefault();
      main.classList.add('rd-prompt-mode');
      document.querySelectorAll('.rd-side-link').forEach(x=>x.classList.remove('active'));
      if (location.hash !== '#prompt') history.replaceState(null,'','#prompt');
    }));
    document.querySelectorAll('a[href="#studio"],a[href="#top"]').forEach(a=>a.addEventListener('click', e => {
      if (main.classList.contains('rd-prompt-mode')) {
        e.preventDefault();
        main.classList.remove('rd-prompt-mode');
        if (location.hash !== '#top') history.replaceState(null,'','#top');
      }
    }));
    window.addEventListener('hashchange', () => {
      if (location.hash === '#prompt') main.classList.add('rd-prompt-mode');
      else if (location.hash === '#studio' || location.hash === '#top' || !location.hash) main.classList.remove('rd-prompt-mode');
    });
    if (location.hash === '#prompt') main.classList.add('rd-prompt-mode');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildDashboard, {once:true});
  else buildDashboard();
})();