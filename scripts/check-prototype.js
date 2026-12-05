// Playwright CLI run-code input. Open a fresh local game tab before running.
async page => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('button', { name: 'King Warrior Waterloo' }).click();
  await page.getByRole('button', { name: 'Play combat tutorial' }).click();
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await page.getByText('Approach Sather Gate', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Start campus loop' }).click();
  await page.getByRole('button', { name: /Step through the blue portal/ }).click();
  await page.waitForFunction(() => document.body.classList.contains('flip-side') &&
    document.getElementById('hud-timer').textContent !== '03:00');

  await page.locator('#inventory-open').click();
  const equipped = await page.locator('#equipment-slots button').first().innerText();
  if (equipped.includes('Empty')) throw Error('Direct campus entry needs a weapon');
  const time = await page.locator('#hud-timer').textContent();
  await page.waitForTimeout(1400);
  if (await page.locator('#hud-timer').textContent() !== time) throw Error('Inventory consumed bell time');
  await page.locator('#inventory-close').click();
  await page.locator('#game-dodge').click();
  await page.keyboard.down('f');
  await page.waitForTimeout(250);
  await page.keyboard.up('f');
  await page.keyboard.press('r');
  await page.getByText(/Notebook closed/).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.atlas').dataset.session === 'game');
  if (errors.length) throw Error(errors.join('\n'));
  return { equipped, objective: await page.locator('#hud-objective').innerText() };
}
