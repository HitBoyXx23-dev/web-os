// Accounts, GRUB boot menu, boot splash and the GDM-style login greeter.
// Passwords are only a local lock: they're hashed and kept in this browser's storage.
const Users = {
  KEY: 'novaos.users',
  list() {
    const raw = localStorage.getItem(this.KEY);
    if (raw !== null) {
      try {
        const stored = JSON.parse(raw);
        if (Array.isArray(stored)) return stored.filter(u => u && typeof u.user === 'string' && typeof u.name === 'string');
      } catch (e) {}
    }
    const legacy = localStorage.getItem('novaos.user'); // single-user name from older versions
    return legacy ? [{ name: legacy.replace(/_/g, ' '), user: this.slug(legacy), hash: null, color: AVATAR_COLORS[0] }] : [];
  },
  save(l) {
    const value = JSON.stringify(l);
    localStorage.setItem(this.KEY, value);
    const saved = JSON.parse(localStorage.getItem(this.KEY) || 'null');
    if (!Array.isArray(saved) || saved.length !== l.length) throw new Error('The account could not be saved in this browser. Check available site storage and try again.');
  },
  get(user) { return this.list().find(u => u.user === user); },
  slug(n) { return n.trim().toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'user'; },
  validUsername(user) { return typeof user === 'string' && /^[a-z0-9][a-z0-9._-]{1,23}$/i.test(user); },
  async hash(pw, user) {
    const data = new TextEncoder().encode('novaos:' + user + ':' + pw);
    if (crypto.subtle) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
    let h = 2166136261; for (const b of data) { h ^= b; h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16); // insecure contexts (file://)
  },
  async create(name, pw, requestedUser) {
    const displayName = String(name || '').trim();
    if (!displayName) throw new Error('Enter your name.');
    const user = String(requestedUser || this.slug(displayName)).trim().toLowerCase();
    if (!this.validUsername(user)) throw new Error('Username must be 2–24 characters: letters, numbers, dots, underscores or hyphens.');
    const l = this.list();
    if (l.some(u => u.user.toLowerCase() === user)) throw new Error('That username is already taken. Choose another one.');
    const u = { name: displayName, user, hash: pw ? await this.hash(pw, user) : null, color: AVATAR_COLORS[l.length % AVATAR_COLORS.length] };
    l.push(u); this.save(l);
    if (!this.get(user)) throw new Error('The account was not persisted. Please try again.');
    return u;
  },
  async check(u, pw) { return !u.hash || u.hash === await this.hash(pw, u.user); },
  async setPassword(user, pw) { const l = this.list(), u = l.find(x => x.user === user); if (!u) throw new Error('Account not found.'); u.hash = pw ? await this.hash(pw, user) : null; this.save(l); },
  remove(user) { this.save(this.list().filter(u => u.user !== user)); },
};
const AVATAR_COLORS = ['#3b82f6', '#8b5cf6', '#14b8a6', '#f59e0b', '#ef4444', '#ec4899', '#22c55e', '#64748b'];
const avatar = (u, size = 96) => `<span class="g-av" style="width:${size}px;height:${size}px;font-size:${size * .38}px;background:${u ? u.color : '#52525b'}">${u ? esc(initials(u.name)) : glyph('plus', size * .4)}</span>`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

const Boot = {
  ENTRIES: [
    { label: 'HitBoy Web-OS', run: () => Boot.splash() },
    { label: 'HitBoy Web-OS (safe graphics)', run: () => { OS.set({ theme: 'dark' }); Boot.splash(); } },
    { label: 'HitBoy Web-OS Linux terminal', run: () => { OS.afterLogin = () => OS.launch('linux'); Boot.splash(); } },
    { label: 'Ubuntu 18.04 LTS (VMBox)', run: () => { OS.afterLogin = () => OS.launch('vm', 'ubuntu18'); Boot.splash(); } },
    { label: 'Arch Linux (VMBox)', run: () => { OS.afterLogin = () => OS.launch('vm', 'arch'); Boot.splash(); } },
    { label: 'Windows 98 (VMBox)', run: () => { OS.afterLogin = () => OS.launch('vm', 'win98'); Boot.splash(); } },
    { label: 'UEFI Firmware Settings', run: () => { OS.afterLogin = () => OS.launch('settings', 'system'); Boot.splash(); } },
  ],
  start() {
    const users = Users.list();
    if (users.length) {
      const last = localStorage.getItem('novaos.lastUser');
      const preferred = users.find(u => u.user === last) || users[0];
      $('#grub').classList.add('hidden'); $('#boot').classList.add('hidden');
      return Greeter.show(preferred.user);
    }
    // No local account: always show the boot menu before first-boot setup.
    const g = $('#grub'); g.classList.remove('hidden');
    let sel = 0, left = 5, timer;
    const draw = () => { $('#grub-list').innerHTML = this.ENTRIES.map((e, i) => `<div class="${i === sel ? 'on' : ''}" data-i="${i}">${i === sel ? '*' : '&nbsp;'}${esc(e.label)}</div>`).join(''); };
    const tick = () => { $('#grub-timer').textContent = left > 0 ? `The highlighted entry will be executed automatically in ${left}s.` : ''; if (left-- <= 0) go(); };
    const stop = () => { clearInterval(timer); $('#grub-timer').textContent = ''; };
    const go = () => { stop(); removeEventListener('keydown', key); g.classList.add('hidden'); this.ENTRIES[sel].run(); };
    const key = e => {
      if (e.key === 'ArrowDown') { sel = (sel + 1) % this.ENTRIES.length; stop(); draw(); }
      else if (e.key === 'ArrowUp') { sel = (sel + this.ENTRIES.length - 1) % this.ENTRIES.length; stop(); draw(); }
      else if (e.key === 'Enter') go();
      else return; e.preventDefault();
    };
    $('#grub-list').onclick = e => { const d = e.target.closest('[data-i]'); if (!d) return; if (+d.dataset.i === sel) go(); else { sel = +d.dataset.i; stop(); draw(); } };
    addEventListener('keydown', key); draw(); tick(); timer = setInterval(tick, 1000);
  },
  async splash() {
    // The command-line style boots in text mode: boot messages only, then a tty login.
    const text = Users.list().length && Shell.current().cli;
    const b = $('#boot'), log = $('#boot-log'); b.classList.remove('hidden'); b.classList.toggle('text', !!text); log.textContent = ''; log.classList.toggle('hidden', !text);
    const esc_ = e => { if (e.key === 'Escape' && !text) log.classList.toggle('hidden'); }; addEventListener('keydown', esc_);
    const units = ['Mounting /home (IndexedDB)', 'Started Journal Service', 'Reached target Local File Systems', 'Started Network Manager',
      'Started Scramjet proxy service', 'Started v86 virtualization service', 'Reached target Network',
      ...(text ? ['Started Getty on tty1', 'Reached target Login Prompts', 'Reached target Multi-User System']
        : ['Started Window Manager', 'Loaded ' + Object.keys(ALL_APPS).length + ' applications', 'Started GNOME Display Manager', 'Reached target Graphical Interface'])];
    for (const u of units) { log.insertAdjacentHTML('beforeend', `[  <b>OK</b>  ] ${esc(u)}\n`); log.scrollTop = 1e9; await sleep(90 + Math.random() * 110); }
    await sleep(250);
    removeEventListener('keydown', esc_); b.classList.add('hidden'); Greeter.show();
  },
};

const Greeter = {
  show(lockUser) {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    if (Users.list().length && Shell.current().cli) return TextLogin.show(lockUser);
    $('#greeter').classList.remove('hidden');
    $('#g-power').innerHTML = glyph('power', 15);
    $('#g-tray-icons').innerHTML = glyph('wifi', 15) + glyph('volume', 15);
    $('#g-power').onclick = e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); OS.menu($('#ctx-menu'), [['reload', 'Restart', () => OS.power('restart')], ['power', 'Power Off', () => OS.power('shutdown')]], r.right - 180, r.bottom + 6); };
    const lock = $('#g-lock'), main = $('#g-main');
    if (lockUser) {
      // GNOME-style shield: clock first, any key/click reveals the password prompt.
      lock.classList.remove('hidden', 'up'); main.classList.add('hidden');
      const reveal = () => { removeEventListener('keydown', reveal); lock.removeEventListener('click', reveal); lock.classList.add('up'); main.classList.remove('hidden'); this.prompt(Users.get(lockUser), true); };
      setTimeout(() => { addEventListener('keydown', reveal); lock.addEventListener('click', reveal); }, 200);
      return;
    }
    lock.classList.add('hidden'); main.classList.remove('hidden');
    const users = Users.list();
    if (!users.length) { $('#greeter').classList.add('hidden'); return Setup.start(); }
    if (users.length === 1) return this.prompt(users[0]);
    this.pick();
  },
  hide() { $('#greeter').classList.add('hidden'); },
  pick() {
    const users = Users.list();
    $('#g-main').innerHTML = `<div class="g-card g-users">${users.map(u => `<button class="g-user" data-u="${esc(u.user)}">${avatar(u, 40)}<span>${esc(u.name)}</span></button>`).join('')}
      <button class="g-link" id="g-new">Not listed?</button></div>`;
    $('#g-main').onclick = e => { const b = e.target.closest('[data-u]'); if (b) this.prompt(Users.get(b.dataset.u)); if (e.target.id === 'g-new') this.setup(); };
  },
  prompt(u, locked) {
    const multi = Users.list().length > 1;
    $('#g-main').innerHTML = `<div class="g-prompt">${avatar(u, 96)}<div class="g-name">${esc(u.name)}</div>
      <form id="g-form" class="g-field">${multi && !locked ? `<button type="button" class="g-round" id="g-back" title="Back">${glyph('back', 16)}</button>` : ''}
        ${u.hash ? `<input type="password" id="g-pw" placeholder="Password" autocomplete="current-password">` : `<span class="g-nopw">No password</span>`}
        <button type="submit" class="g-round primary" title="Sign in">${glyph('forward', 16)}</button></form>
      <div class="g-msg" id="g-msg"></div>
      ${!locked && !multi ? '<button class="g-link" id="g-new">Not listed?</button>' : ''}</div>`;
    const pw = $('#g-pw'); setTimeout(() => (pw || $('#g-form button[type=submit]')).focus(), 60);
    $('#g-back')?.addEventListener('click', () => this.pick());
    $('#g-new')?.addEventListener('click', () => this.setup());
    $('#g-form').onsubmit = async e => {
      e.preventDefault();
      if (await Users.check(u, pw ? pw.value : '')) return this.done(u, locked);
      $('#g-msg').textContent = "Sorry, that didn't work. Please try again.";
      const f = $('#g-form'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); pw.value = ''; pw.focus();
    };
  },
  setup(first) {
    $('#g-main').innerHTML = `<form class="g-card g-setup" id="g-setup">
      <div class="g-setup-head">${first ? '<h2>Welcome to HitBoy Web-OS</h2><p>Create your account to get started.</p>' : '<h2>Add account</h2><p>Each account gets its own sign-in.</p>'}</div>
      <label class="field">Full name<input id="s-name" required maxlength="32" autocomplete="name" spellcheck="false"></label>
      <label class="field">Username<input id="s-user" required minlength="2" maxlength="24" pattern="[a-zA-Z0-9._-]{2,24}" autocomplete="username" spellcheck="false"></label>
      <label class="field"><span>Password <span class="muted">(optional)</span></span><input id="s-pw" type="password" autocomplete="new-password"></label>
      <label class="field s-pw2 hidden">Confirm password<input id="s-pw2" type="password" autocomplete="new-password"></label>
      <div class="g-msg" id="g-msg"></div>
      <div class="row" style="justify-content:flex-end">${first ? '' : '<button type="button" class="ghost" id="s-cancel">Cancel</button>'}<button class="primary" type="submit">${first ? 'Get started' : 'Add account'}</button></div>
    </form>`;
    const n = $('#s-name'), un = $('#s-user'), p = $('#s-pw'), p2 = $('#s-pw2');
    let usernameTouched = false;
    n.oninput = () => { if (!usernameTouched) un.value = Users.slug(n.value || ''); };
    un.oninput = () => { usernameTouched = true; un.value = un.value.toLowerCase(); };
    p.oninput = () => $('.s-pw2').classList.toggle('hidden', !p.value);
    $('#s-cancel')?.addEventListener('click', () => this.show());
    setTimeout(() => n.focus(), 60);
    $('#g-setup').onsubmit = async e => {
      e.preventDefault();
      if (!Users.validUsername(un.value.trim())) { $('#g-msg').textContent = 'Username must be 2–24 characters: letters, numbers, dots, underscores or hyphens.'; return un.focus(); }
      if (p.value && p.value !== p2.value) { $('#g-msg').textContent = "Passwords don't match."; return p2.focus(); }
      try { const u = await Users.create(n.value, p.value, un.value.trim()); this.prompt(u); }
      catch (err) { $('#g-msg').textContent = err.message || 'Account could not be created.'; }
    };
  },
  done(u, unlocking) {
    OS.user = u.user; OS.account = u;
    try { localStorage.setItem('novaos.lastUser', u.user); } catch (e) {}
    try { localStorage.setItem('novaos.lastLogin.' + u.user, new Date().toString().slice(0, 24)); } catch (e) {}
    this.hide(); $('#tty').classList.add('hidden'); OS.enterDesktop(unlocking);
  },
};

// Text-mode login (agetty-style) for the command-line style; also its lock screen.
const TextLogin = {
  show(lockUser) {
    const el = $('#tty'); el.classList.remove('hidden'); $('#greeter').classList.add('hidden');
    el.innerHTML = '<pre class="tty-out"></pre><div class="tty-line"><span class="tty-ps"></span><input spellcheck="false" autocomplete="off" autocapitalize="off"></div>';
    const out = el.querySelector('.tty-out'), ps = el.querySelector('.tty-ps'), inp = el.querySelector('input');
    const print = t => { out.textContent += t + '\n'; el.scrollTop = 1e9; };
    let user = lockUser ? Users.get(lockUser) : null, fails = 0;
    const ask = (label, secret) => { ps.textContent = label; inp.type = secret ? 'password' : 'text'; inp.value = ''; inp.disabled = false; inp.focus(); };
    const askUser = () => { user = null; ask('hitboy login: '); };
    const success = u => {
      const last = localStorage.getItem('novaos.lastLogin.' + u.user);
      OS.loginNote = !lockUser && last ? `Last login: ${last} on tty1\n` : '';
      Greeter.done(u, !!lockUser);
    };
    const fail = async () => {
      inp.disabled = true; await sleep(900); print(lockUser ? 'Authentication failed.' : '\nLogin incorrect');
      if (++fails >= 2 && !lockUser) print(`(Accounts on this computer: ${Users.list().map(x => x.user).join(', ')})`);
      lockUser ? ask('Password: ', true) : askUser();
    };
    inp.onkeydown = async e => {
      if (e.key !== 'Enter') return;
      const v = inp.value; print(ps.textContent + (inp.type === 'password' ? '' : v));
      if (!user && !lockUser) {
        if (!v.trim()) return askUser();
        user = Users.list().find(x => x.user === v.trim().toLowerCase() || x.name.toLowerCase() === v.trim().toLowerCase()) || { user: v, hash: 'x', missing: true };
        if (!user.missing && !user.hash) return success(user);
        return ask('Password: ', true);
      }
      if (!user.missing && await Users.check(user, v)) return success(user);
      fail();
    };
    el.onclick = () => getSelection().isCollapsed && inp.focus();
    if (lockUser) {
      print(`\nHitBoy Web-OS 3.0 — tty1 is locked by ${user.user}.\n`);
      if (!user.hash) { print('Press Enter to unlock.'); ps.textContent = ''; inp.type = 'text'; inp.onkeydown = e => e.key === 'Enter' && success(user); return inp.focus(); }
      return ask('Password: ', true);
    }
    print(`\nHitBoy Web-OS 3.0 hitboy tty1\n`); askUser();
  },
};
