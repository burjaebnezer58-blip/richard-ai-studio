(() => {
  function buildDashboard() {
    if (document.getElementById('richard-dashboard')) return;

    const nav = document.querySelector('.navlinks');
    if (!nav) return;

    const links = [...nav.querySelectorAll('a')]
      .filter(a => a.textContent.trim() && a.getAttribute('href'))
      .filter(a => !/sign out|logout/i.test(a.textContent));

    if (!links.length) return;

    const panel = document.createElement('section');
    panel.id = 'richard-dashboard';
    panel.className = 'dashboard-launcher';
    panel.setAttribute('aria-label', 'Richard AI Studio dashboard');

    const heading = document.createElement('div');
    heading.className = 'dashboard-launcher-heading';
    heading.innerHTML = `
      <div>
        <span class="dashboard-eyebrow">RICHARD AI STUDIO</span>
        <h2>Your teaching workspace</h2>
        <p>Choose a tool and start creating classroom resources.</p>
      </div>
      <span class="dashboard-live"><span></span> Workspace</span>
    `;

    const grid = document.createElement('div');
    grid.className = 'dashboard-launcher-grid';

    links.forEach((link, index) => {
      const card = document.createElement('a');
      card.className = 'dashboard-launcher-card';
      card.href = link.href;
      const label = link.textContent.trim();
      const number = String(index + 1).padStart(2, '0');

      const num = document.createElement('span');
      num.className = 'dashboard-card-number';
      num.textContent = number;

      const title = document.createElement('strong');
      title.textContent = label;

      const action = document.createElement('span');
      action.className = 'dashboard-card-action';
      action.textContent = 'Open workspace →';

      card.append(num, title, action);
      grid.append(card);
    });

    panel.append(heading, grid);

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
