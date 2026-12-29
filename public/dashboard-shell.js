(() => {
  function buildDashboard() {
    if (document.getElementById('richard-dashboard')) return;

    const nav = document.querySelector('.navlinks');
    if (!nav) return;

    const links = [...nav.querySelectorAll('a')]
      .filter(a => a.textContent.trim() && a.getAttribute('href'))
      .filter(a => !/sign out|logout/i.test(a.textContent));

    if (!links.length) return;

    const style = document.createElement('style');
    style.textContent = `
      #richard-dashboard {
        --rd-blue:#2457d6;
        --rd-ink:#17243b;
        --rd-muted:#68778e;
        max-width:1240px;
        margin:32px auto;
        padding:0 22px;
        color:var(--rd-ink);
        font-family:inherit;
      }
      #richard-dashboard * { box-sizing:border-box; }
      #richard-dashboard .rd-hero {
        position:relative;
        overflow:hidden;
        display:flex;
        justify-content:space-between;
        align-items:center;
        gap:24px;
        padding:38px;
        border-radius:24px;
        background:linear-gradient(120deg,#102d68 0%,#2457d6 58%,#5289ed 100%);
        color:white;
        box-shadow:0 16px 40px rgba(36,87,214,.18);
      }
      #richard-dashboard .rd-hero:after {
        content:"";
        position:absolute;
        width:300px;height:300px;
        right:-70px;top:-150px;
        border:1px solid rgba(255,255,255,.2);
        border-radius:50%;
        box-shadow:0 0 0 35px rgba(255,255,255,.05),0 0 0 75px rgba(255,255,255,.04);
      }
      #richard-dashboard .rd-eyebrow {
        font-size:11px;font-weight:800;letter-spacing:2px;
        color:#c8dcff;
      }
      #richard-dashboard .rd-hero h2 {
        color:white;font-size:clamp(27px,4vw,39px);
        line-height:1.15;margin:12px 0;
      }
      #richard-dashboard .rd-hero p {
        color:#e0eaff;margin:0;max-width:570px;
        font-size:15px;line-height:1.7;
      }
      #richard-dashboard .rd-hero-mark {
        position:relative;z-index:1;flex:0 0 125px;
        width:125px;height:125px;border-radius:28px;
        display:grid;place-items:center;
        background:rgba(255,255,255,.13);
        border:1px solid rgba(255,255,255,.25);
        font-size:66px;
      }
      #richard-dashboard .rd-section-head {
        display:flex;justify-content:space-between;align-items:end;
        gap:12px;margin:34px 0 17px;
      }
      #richard-dashboard .rd-section-head h3 {
        font-size:21px;margin:0;color:var(--rd-ink);
      }
      #richard-dashboard .rd-section-head p {
        color:var(--rd-muted);font-size:13px;margin:5px 0 0;
      }
      #richard-dashboard .rd-count {
        color:var(--rd-blue);font-size:12px;font-weight:700;
        background:#edf3ff;padding:8px 12px;border-radius:20px;
      }
      #richard-dashboard .rd-grid {
        display:grid;grid-template-columns:repeat(3,minmax(0,1fr));
        gap:16px;
      }
      #richard-dashboard .rd-card {
        display:flex;flex-direction:column;min-height:174px;
        padding:21px;text-decoration:none!important;
        background:#fff;border:1px solid #e5eaf2;
        border-radius:17px;color:var(--rd-ink)!important;
        box-shadow:0 4px 15px rgba(25,45,80,.045);
        transition:transform .2s,border-color .2s,box-shadow .2s;
      }
      #richard-dashboard .rd-card:hover {
        transform:translateY(-4px);border-color:#a9c3ff;
        box-shadow:0 13px 28px rgba(36,87,214,.11);
      }
      #richard-dashboard .rd-card-top {
        display:flex;justify-content:space-between;align-items:center;
      }
      #richard-dashboard .rd-icon {
        width:45px;height:45px;display:grid;place-items:center;
        border-radius:13px;background:#edf3ff;font-size:23px;
      }
      #richard-dashboard .rd-number {
        color:#9aa8bb;font-size:11px;font-weight:800;letter-spacing:1px;
      }
      #richard-dashboard .rd-card strong {
        display:block;font-size:16px;margin-top:17px;
        color:var(--rd-ink);
      }
      #richard-dashboard .rd-card small {
        color:var(--rd-muted);font-size:12px;line-height:1.5;
        margin-top:6px;
      }
      #richard-dashboard .rd-open {
        color:var(--rd-blue);font-size:12px;font-weight:700;
        margin-top:auto;padding-top:15px;
      }
      #richard-dashboard .rd-footer {
        margin-top:23px;padding:17px 20px;
        border:1px solid #e5eaf2;border-radius:15px;
        background:#f7f9fd;color:#62718a;
        font-size:12px;display:flex;justify-content:space-between;
        gap:12px;flex-wrap:wrap;
      }
      @media(max-width:800px) {
        #richard-dashboard .rd-grid {grid-template-columns:repeat(2,minmax(0,1fr));}
        #richard-dashboard .rd-hero {padding:27px;}
        #richard-dashboard .rd-hero-mark {width:85px;height:85px;flex-basis:85px;font-size:45px;}
      }
      @media(max-width:520px) {
        #richard-dashboard {padding:0 13px;margin:20px auto;}
        #richard-dashboard .rd-grid {grid-template-columns:1fr;}
        #richard-dashboard .rd-hero {padding:24px;}
        #richard-dashboard .rd-hero-mark {display:none;}
        #richard-dashboard .rd-card {min-height:145px;}
      }
    `;
    document.head.appendChild(style);

    const panel = document.createElement('section');
    panel.id = 'richard-dashboard';
    panel.setAttribute('aria-label', 'Richard AI Studio teaching workspace');

    const hero = document.createElement('div');
    hero.className = 'rd-hero';
    hero.innerHTML = `
      <div>
        <span class="rd-eyebrow">RICHARD AI STUDIO · TEACHER WORKSPACE</span>
        <h2>Everything you need to teach smarter.</h2>
        <p>Plan lessons, create engaging classroom resources and bring learning to life with AI — for any grade, subject or curriculum.</p>
      </div>
      <div class="rd-hero-mark" aria-hidden="true">🎓</div>
    `;

    const head = document.createElement('div');
    head.className = 'rd-section-head';
    head.innerHTML = `
      <div>
        <h3>Your teaching tools</h3>
        <p>Choose a workspace to get started.</p>
      </div>
      <span class="rd-count">${links.length} WORKSPACES</span>
    `;

    const grid = document.createElement('div');
    grid.className = 'rd-grid';

    const tools = [
      ['📝','Create','Build lesson plans, worksheets and classroom resources.'],
      ['✨','One prompt','Create multiple teaching resources from one prompt.'],
      ['🎬','Video','Generate engaging educational videos.'],
      ['💎','Plans','Explore plans and available features.'],
      ['🌍','Curriculum','Explore curricula and programmes worldwide.'],
      ['💬','AI Chat','Ask questions and get teaching assistance.'],
      ['🎙️','Voice Tutor','Practise and learn with voice-based AI.']
    ];

    links.forEach((link, index) => {
      const label = link.textContent.trim();
      const match = tools.find(item =>
        item[1].toLowerCase() === label.toLowerCase()
      );
      const card = document.createElement('a');
      card.className = 'rd-card';
      card.href = link.href;

      const top = document.createElement('span');
      top.className = 'rd-card-top';

      const icon = document.createElement('span');
      icon.className = 'rd-icon';
      icon.textContent = match ? match[0] : '🚀';

      const number = document.createElement('span');
      number.className = 'rd-number';
      number.textContent = String(index + 1).padStart(2, '0');

      top.append(icon, number);

      const title = document.createElement('strong');
      title.textContent = label;

      const description = document.createElement('small');
      description.textContent = match
        ? match[2]
        : 'Open this workspace and explore its tools.';

      const action = document.createElement('span');
      action.className = 'rd-open';
      action.textContent = 'Open workspace →';

      card.append(top, title, description, action);
      grid.append(card);
    });

    const footer = document.createElement('div');
    footer.className = 'rd-footer';
    footer.innerHTML = `
      <span>🌐 Teaching tools for educators worldwide</span>
      <span>Richard AI Studio · Learn · Create · Teach · Grow</span>
    `;

    panel.append(hero, head, grid, footer);

    const account = document.querySelector('.account-card');
    if (account) {
      account.insertAdjacentElement('afterend', panel);
    } else {
      nav.insertAdjacentElement('afterend', panel);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildDashboard, { once: true });
  } else {
    buildDashboard();
  }
})();
