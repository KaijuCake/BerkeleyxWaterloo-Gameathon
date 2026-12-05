// Station cards share one interruptible overlay. Partial payouts have stable run-wide IDs.
export function errands(panel, run, say, release) {
  let interval;
  let open = false;
  function close() {
    clearInterval(interval);
    panel.hidden = true;
    panel.replaceChildren();
    open = false;
  }
  function button(label, action) {
    const el = document.createElement('button');
    el.textContent = label;
    el.onclick = action;
    panel.append(el);
    return el;
  }
  function card(title, copy) {
    close();
    open = true;
    release();
    panel.hidden = false;
    const heading = document.createElement('h2');
    heading.textContent = title;
    const description = document.createElement('p');
    description.textContent = copy;
    panel.append(heading, description);
    button('Back to campus', close);
    return description;
  }
  const puzzles = {
    flyer: [
      'Free pizza on Sproul',
      'Grab the flyer for free dinner.',
      ['Pizza fundraiser · $3', 'Club introductions · Free pizza', 'Film screening'],
      1,
      5,
    ],
    seat: [
      'Save me a seat',
      'Two adjacent seats and an outlet. My laptop is at 3%.',
      ['Window · two empty seats, outlet', 'Aisle · backpack, outlet', 'Center · two seats, no outlet'],
      0,
      7,
    ],
    debug: [
      'CS 61A office hours',
      'The bear climbed two steps. The flag is on step three. Fix the failing test.',
      ['Turn left', 'Double the stride', 'Repeat one-step move 3 times'],
      2,
      8,
    ],
    post: ['Post the club flyers', 'Match each flyer to its board.', ['Clubs', 'Concerts', 'Housing']],
    shelve: [
      'Doe returns cart',
      'Shelve the books in ascending call-number order.',
      ['QA 91', 'QA 17', 'QA 64'],
    ],
    notes: ['Lost notebooks', 'Give each notebook to its owner.', ['Astronomy student', 'Music student']],
  };
  function play(id) {
    if (run.paid.has(id)) return say('Already completed this run.');
    function finish(amount) {
      const earned = run.pay(id, amount);
      close();
      say('Completed · +' + earned + ' tokens');
    }
    if (id === 'shop') {
      const info = card('Student store', 'Wallet: ' + run.wallet + ' tokens');
      for (const [item, label] of [
        ['jacket', 'Padded jacket · 8'],
        ['paw', 'Foam rally paw · 12'],
      ]) {
        button(label, () => {
          info.textContent = run.buy(item)
            ? 'Equipped ' + item + ' · ' + run.wallet + ' tokens left'
            : run.gear.has(item)
              ? 'Already equipped'
              : 'More tokens needed';
        });
      }
      return;
    }
    if (id === 'printer' || id === 'photo') {
      const print = id === 'printer';
      const sequence = print
        ? ['Essay page 1', 'Club flyer', 'Essay page 2', 'Essay page 3', 'Club flyer', 'Essay page 4']
        : ['One face behind a backpack', 'Tower out of frame', 'Three faces and tower in frame'];
      let i = 0;
      const info = card(print ? 'Doe print station' : 'Group photo', sequence[0]);
      const advance = () => {
        i = (i + 1) % sequence.length;
        info.textContent = sequence[i];
      };
      interval = setInterval(advance, 1450);
      button(print ? 'Catch sheet' : 'Take photo', () => {
        if (!print && i === 2) return finish(6);
        if (print && sequence[i].startsWith('Essay')) {
          const gain = run.pay(sequence[i], 2);
          say(sequence[i] + ' · +' + gain);
          if ([1, 2, 3, 4].every((n) => run.paid.has('Essay page ' + n))) return finish(0);
        }
        advance();
      });
      return;
    }
    const [title, copy, options, correct, amount] = puzzles[id];
    const info = card(title, copy);
    const series = {
      post: [[0, 1, 2], ['Chess club', 'Jazz show', 'Sublet'], 6],
      shelve: [[1, 2, 0], ['First book', 'Next book', 'Last book'], 10],
      notes: [[0, 1], ['Star chart', 'Piano score'], 8],
    }[id];
    let step = 0;
    let choices = options;
    let answer = correct;
    if (id === 'seat' && run.prediction === 'Save a seat') {
      choices = ['Window · rival backpack', 'Aisle · two free seats, outlet', 'Center · no outlet'];
      answer = 1;
    }
    if (series) info.textContent = copy + ' ' + series[1][0];
    choices.forEach((choice, index) =>
      button(choice, () => {
        if (index !== (series ? series[0][step] : answer)) {
          info.textContent = 'Try again. ' + copy + (series ? ' ' + series[1][step] : '');
          return;
        }
        if (!series || ++step === series[0].length) return finish(series ? series[2] : amount);
        info.textContent = copy + ' ' + series[1][step];
      }),
    );
  }
  return {
    play,
    close,
    get open() {
      return open;
    },
  };
}
