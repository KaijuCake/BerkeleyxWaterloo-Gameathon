import { equipment } from './run.js';

// Station cards share one interruptible overlay. Partial payouts have stable run-wide IDs.
export function errands(panel, run, say, release, focusView) {
  let frame = 0;
  let open = false;
  let restartPending = false;
  let body, actions, status, back;
  function close() {
    cancelAnimationFrame(frame);
    panel.hidden = true;
    panel.replaceChildren();
    if (open) focusView();
    open = false;
    restartPending = false;
  }
  function part(tag, text = '') {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  function button(label, action, parent = actions) {
    const el = part('button', label);
    el.type = 'button';
    el.onclick = action;
    parent.append(el);
    return el;
  }
  function card(title, copy) {
    close();
    release();
    open = true;
    panel.hidden = false;
    const heading = part('h2', title);
    panel.setAttribute('aria-label', title);
    body = part('section');
    body.className = 'activity-board';
    status = part('p');
    status.className = 'activity-status';
    status.setAttribute('role', 'status');
    actions = part('div');
    actions.className = 'activity-actions';
    panel.append(heading, part('p', copy), body, actions, status);
    back = button('Back to campus', close, panel);
    back.className = 'activity-back';
  }
  function focusAction() {
    (actions.querySelector('button:not(:disabled)') ?? back).focus({ preventScroll: true });
  }
  panel.addEventListener('keydown', event => {
    if (!open || event.altKey || event.ctrlKey || event.metaKey) return;
    const available = [...panel.querySelectorAll('button:not(:disabled)')];
    if (event.key === 'Tab' && available.length) {
      if (event.shiftKey && document.activeElement === available[0]) {
        event.preventDefault();
        available.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === available.at(-1)) {
        event.preventDefault();
        available[0].focus();
      }
    }
  });

  function confirmRestart(restart) {
    card('Restart this bell cycle?', 'Return to Sproul with full health and three minutes. You keep keys, opened caches, tokens and gear. Unfinished errands start over.');
    restartPending = true;
    back.textContent = 'Keep playing';
    button('Restart loop', () => { close(); restart(); });
    back.focus({ preventScroll: true });
  }

  function shop() {
    card('Student store', 'Earn tokens at campus stations or open a cache. Purchased gear stays with you across bell cycles.');
    const balance = part('strong');
    body.append(balance);
    function stock() {
      balance.textContent = run.wallet + ' tokens available';
      actions.replaceChildren();
      for (const [item, gear] of Object.entries(equipment)) {
        const row = part('div');
        row.className = 'equipment-row';
        const label = part('strong', gear.label);
        const detail = part('small', gear.detail);
        row.append(label, detail);
        actions.append(row);
        const owned = run.gear.has(item);
        const locked = gear.needs && !run.gear.has(gear.needs);
        const shortfall = Math.max(0, gear.cost - run.wallet);
        const text = owned ? 'Equipped' : locked ? 'Requires rally paw' : shortfall ? 'Need ' + shortfall + ' more' : 'Equip';
        const buy = button((owned ? '' : gear.cost + ' tokens · ') + text, () => {
          if (!run.buy(item)) return;
          stock();
          status.textContent = gear.label + ' equipped. ' + run.wallet + ' tokens left.';
          say(status.textContent);
          focusAction();
        }, row);
        buy.setAttribute('aria-label', gear.label + ' · ' + buy.textContent);
        buy.disabled = owned || Boolean(locked) || shortfall > 0;
      }
    }
    stock();
  }

  function play(id) {
    if (run.paid.has(id)) return say('Already completed this run.');
    function finish(amount) {
      const earned = run.pay(id, amount);
      close();
      say(earned ? '+' + earned + ' tokens. Spend them at the Student store on Sproul.' :
        'Print job complete. Four pages paid 8 tokens in total.');
    }
    if (id === 'shop') {
      shop();
    } else if (id === 'post') {
      card('Club noticeboard', 'Remember the order of three flyers. Pin them from left to right to earn 6 tokens.');
      const flyers = ['Chess meetup', 'Jazz show', 'Book swap', 'Film night', 'Cal debate'];
      const deck = [...flyers];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      const order = deck.slice(0, 3);
      let pinned = 0;
      const slots = order.map((flyer, index) => {
        const slot = part('span', (index + 1) + '. ' + flyer);
        slot.className = 'flyer-slot';
        body.append(slot);
        return slot;
      });
      function study(retry = false) {
        pinned = 0;
        slots.forEach((slot, i) => { slot.textContent = (i + 1) + '. ' + order[i]; });
        actions.replaceChildren();
        status.textContent = retry ? 'That flyer belonged elsewhere. Study the board and try again.' : '';
        button('Cover board', () => {
          slots.forEach((slot, i) => { slot.textContent = (i + 1) + '. Empty'; });
          actions.replaceChildren();
          status.textContent = 'Choose the first flyer.';
          for (const flyer of flyers.filter(name => order.includes(name))) {
            const choice = button(flyer, () => {
              if (flyer !== order[pinned]) return study(true);
              slots[pinned].textContent = (pinned + 1) + '. ' + flyer;
              choice.disabled = true;
              if (++pinned === order.length) return finish(6);
              status.textContent = pinned + ' of 3 pinned. Choose the next flyer.';
              focusAction();
            });
          }
          focusAction();
        });
        focusAction();
      }
      study();
    } else if (id === 'debug') {
      card('CS 61A office hours', 'Guide the lab robot to the flag for 8 tokens. Queue up to eight commands, then run your program. Avoid the blocked tiles.');
      const grid = part('div');
      grid.className = 'robot-grid';
      grid.setAttribute('role', 'img');
      const code = part('p', 'Program empty');
      body.append(grid, code);
      const program = [];
      const walls = [2, 9];
      const flag = 7;
      const arrows = ['↑', '→', '↓', '←'];
      function drawBoard(x, y, facing) {
        grid.replaceChildren();
        for (let i = 0; i < 12; i++) {
          const cell = part('span', i === x + y * 4 ? arrows[facing] : walls.includes(i) ? '×' : i === flag ? '⚑' : '·');
          grid.append(cell);
        }
        grid.setAttribute('aria-label', 'Four columns, three rows. Robot at column ' + (x + 1) + ', row ' + (y + 1) +
          ', facing ' + ['north', 'east', 'south', 'west'][facing] +
          '. Flag at column four, row two. Blocks at column three, row one and column two, row three.');
      }
      function edit() {
        drawBoard(0, 2, 1);
        code.textContent = program.length ? program.join('  ·  ') : 'Program empty';
        status.textContent = program.length + ' / 8 commands';
      }
      for (const command of ['Left', 'Forward', 'Right']) button(command, () => {
        if (program.length >= 8) { status.textContent = 'Program full. Run it or undo a command.'; return; }
        program.push(command);
        edit();
      });
      button('Undo', () => { program.pop(); edit(); });
      button('Run program', () => {
        let x = 0, y = 2, facing = 1;
        for (const [i, command] of program.entries()) {
          if (command === 'Left') facing = (facing + 3) % 4;
          if (command === 'Right') facing = (facing + 1) % 4;
          if (command === 'Forward') {
            const nx = x + [0, 1, 0, -1][facing], ny = y + [-1, 0, 1, 0][facing];
            if (nx < 0 || nx >= 4 || ny < 0 || ny >= 3 || walls.includes(nx + ny * 4)) {
              drawBoard(x, y, facing);
              status.textContent = 'Command ' + (i + 1) + ' hit a block. Edit the route and rerun.';
              return;
            }
            x = nx; y = ny;
          }
        }
        drawBoard(x, y, facing);
        if (x + 4 * y === flag) return finish(8);
        status.textContent = 'Program ended here. Add commands to reach the flag.';
      });
      edit();
    } else if (id === 'photo') {
      card('Group photo', 'Release the shutter when the moving focus mark is inside the gold frame. Take three sharp shots to earn 6 tokens.');
      const meter = part('div');
      meter.className = 'focus-track';
      const zone = part('span');
      zone.className = 'focus-zone';
      const needle = part('span');
      needle.className = 'focus-mark';
      meter.append(zone, needle);
      body.append(meter);
      const signal = part('strong');
      signal.setAttribute('aria-live', 'polite');
      body.append(signal);
      let shots = 0, start = 0, moving = false;
      const bands = [[24, 53], [58, 84], [36, 60]];
      function position(now) {
        const t = ((now - start) % 3200) / 1600;
        return 100 * (t < 1 ? t : 2 - t);
      }
      function focused(x) { return x >= bands[shots][0] && x <= bands[shots][1]; }
      function draw(now) {
        const x = position(now);
        needle.style.left = x + '%';
        const text = focused(x) ? 'In focus' : 'Adjusting focus';
        if (signal.textContent !== text) signal.textContent = text;
        frame = requestAnimationFrame(draw);
      }
      const shutter = button('Frame first shot', () => {
        if (!moving) {
          start = performance.now();
          zone.style.left = bands[shots][0] + '%';
          zone.style.width = bands[shots][1] - bands[shots][0] + '%';
          moving = true;
          shutter.textContent = 'Take photo';
          status.textContent = 'Photo ' + (shots + 1) + ' of 3';
          draw(start);
          return;
        }
        if (!focused(position(performance.now()))) {
          status.textContent = 'Out of focus. Try the next pass.';
          return;
        }
        cancelAnimationFrame(frame);
        moving = false;
        if (++shots === 3) return finish(6);
        signal.textContent = 'In focus';
        status.textContent = shots + ' of 3 sharp photos saved.';
        shutter.textContent = 'Frame next shot';
      });
      signal.textContent = 'Camera ready';
    } else if (id === 'printer') {
      card('Doe print station', 'Keep the four essay pages and recycle the club flyers. Each new page earns 2 tokens.');
      const sheets = ['Essay page 1', 'Club flyer', 'Essay page 2', 'Essay page 3', 'Chess flyer', 'Essay page 4'];
      let i = 0;
      const sheet = part('strong');
      body.append(sheet);
      const saved = () => sheets.filter(name => name.startsWith('Essay') && run.paid.has(name)).length;
      function next() {
        while (i < sheets.length && run.paid.has(sheets[i])) i++;
        if (i === sheets.length) return finish(0);
        sheet.textContent = sheets[i];
      }
      function sort(keep) {
        const name = sheets[i];
        if (keep !== name.startsWith('Essay')) {
          status.textContent = keep ? 'That is a flyer. Send it to recycling.' : 'That page belongs in the essay.';
          return;
        }
        if (keep) run.pay(name, 2);
        status.textContent = (keep ? '+2 tokens. ' : 'Flyer recycled. ') + saved() + ' of 4 pages saved.';
        i++;
        next();
      }
      button('Keep page', () => sort(true));
      button('Recycle', () => sort(false));
      next();
    } else {
      const puzzles = {
        flyer: ['Free pizza on Sproul', 'Find the event offering dinner to new members.', 5,
          ['Pizza fundraiser · $3', 'Club introductions · Free pizza', 'Film screening'], [[1, 'Choose a flyer']]],
        seat: ['Save me a seat', 'Two adjacent seats and an outlet. My laptop is at 3%.', 7,
          run.prediction === 'Save a seat' ? ['Window · rival backpack', 'Aisle · two free seats, outlet', 'Center · no outlet'] :
            ['Window · two empty seats, outlet', 'Aisle · backpack, outlet', 'Center · two seats, no outlet'],
          [[run.prediction === 'Save a seat' ? 1 : 0, 'Choose a place to study']]],
        shelve: ['Doe returns cart', 'Shelve the books by ascending call number.', 10,
          ['QA 91', 'QA 17', 'QA 64'], [[1, 'First book'], [2, 'Next book'], [0, 'Last book']]],
        notes: ['Lost notebooks', 'Read the notes and find each owner.', 8,
          ['Astronomy student', 'Music student'], [[0, 'A chart of the Pleiades'], [1, 'A score in D minor']]],
      };
      const [title, copy, amount, choices, rounds] = puzzles[id];
      card(title, copy + ' Earn ' + amount + ' tokens.');
      const prompt = part('strong');
      body.append(prompt);
      let round = 0;
      const show = () => { prompt.textContent = (round + 1) + ' / ' + rounds.length + '   ' + rounds[round][1]; };
      show();
      choices.forEach((choice, index) => button(choice, () => {
        if (index !== rounds[round][0]) {
          status.textContent = 'Try again. ' + rounds[round][1] + '.';
          return;
        }
        if (++round === rounds.length) return finish(amount);
        status.textContent = 'Correct. ' + round + ' completed.';
        show();
      }));
    }
    if (open) focusAction();
  }
  return {
    play, close, confirmRestart,
    get restartPending() { return restartPending; },
    get open() { return open; },
  };
}
