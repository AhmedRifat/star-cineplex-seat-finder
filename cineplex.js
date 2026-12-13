export const scheduleUrl = 'https://starcineplex.com/showtimes';

export const branches = [
  ['Bali Arcade, Chattogram', 'bali-arcade'],
  ['Bangladesh Military Museum, Bijoy Shoroni', 'bangladesh-military-museum'],
  ['Bashundhara City Shopping Mall, Panthapath', 'bashundhara-city'],
  ['Centrepoint, Uttara', 'centrepoint-uttara'],
  ['Finlay Square, Chattogram', 'finlay-square-chattogram'],
  ['Shimanto Shambhar, Dhanmondi 2', 'shimanto-shambhar'],
  ['Shimanto Tower, Narayanganj', 'shimanto-tower-narayanganj'],
  ['SKS Tower, Mohakhali', 'sks-tower'],
  ['Sony Square, Mirpur', 'sony-square'],
];

// These functions run inside the cinema tab through chrome.scripting.
export async function readSchedule({ branch, branchSlug }) {
  const normalize = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const dateButtons = () => [...document.querySelectorAll('main button[aria-pressed]')]
    .filter((button) => button.children.length === 3 && /^\p{N}{1,2}$/u.test(button.children[1].textContent.trim()));

  for (let index = 0; !dateButtons().length && index < 40; index++) await delay(250);
  const dates = dateButtons().map((button) => button.textContent.trim());
  if (!dates.length) return { error: 'Star Cineplex did not load its date picker.' };

  const matches = new Map();
  const days = [];
  for (const date of dates) {
    const button = dateButtons().find((item) => item.textContent.trim() === date);
    if (!button) return { error: 'The showtime dates changed during the check.' };
    if (button.getAttribute('aria-pressed') !== 'true') {
      button.click();
      await delay(350);
    }
    if (dateButtons().find((item) => item.textContent.trim() === date)?.getAttribute('aria-pressed') !== 'true') {
      return { error: 'Star Cineplex did not switch to a listed date.' };
    }
    const day = [...button.children].map((part) => part.textContent.trim()).join(' ');
    days.push(day);

    for (const link of document.querySelectorAll('main a[data-testid="tenant-showtime-chip"]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin || !/^\/shows\/[a-f0-9-]+\/seats$/i.test(url.pathname)) continue;

      const movieCard = link.closest('li');
      const branchCard = movieCard?.parentElement.closest('li');
      const movieLink = movieCard?.querySelector('h3 a[href]');
      const title = movieLink?.textContent.trim();
      const moviePath = movieLink && new URL(movieLink.href).pathname;
      const branchTitle = branchCard?.querySelector('h2')?.textContent.trim();
      const branchPath = branchCard?.querySelector('a[href^="/branches/"]')?.getAttribute('href');
      if (!title || !moviePath?.startsWith('/movies/') || !branchTitle) {
        return { error: 'Star Cineplex changed the showtime layout.' };
      }

      const branchMatches = normalize(branchTitle) === normalize(branch) ||
        branchPath === `/branches/${branchSlug}`;
      if (!branchMatches) continue;

      matches.set(url.href, {
        url: url.href,
        title,
        moviePath,
        branch: branchTitle,
        day,
        time: link.querySelector('.stub__time')?.textContent.trim() || '',
        format: link.querySelector('[data-format]')?.getAttribute('data-format') || '',
      });
    }
  }
  return { shows: [...matches.values()], days };
}

export async function readOrApproveSeats({ url, approved, proceed = false, observeCheckout = false }) {
  const bookingInterruption = () => {
    const message = document.querySelector('main')?.innerText ?? '';
    if (/could (?:not|never) hold|couldn['’]t hold|nothing was handed to checkout|tap the seat again/i.test(message)) {
      return {
        interruption: 'hold',
        manual: 'Star Cineplex could not hold the seats. If they are still available, tap them again and click Continue. If a seat is gone, run a fresh check.',
      };
    }
    if (/security check before seats are held|verify (?:that )?you are human/i.test(message) ||
        document.querySelector('main iframe[title*="security challenge" i], main iframe[src*="challenges.cloudflare.com"]')?.getClientRects().length) {
      return {
        interruption: 'security',
        manual: 'Complete the security check on Star Cineplex. Then tap the approved seats and click Continue.',
      };
    }
    return null;
  };

  if (observeCheckout) {
    if (location.href !== url && /checkout|payment|pay|login|sign-in|auth/i.test(location.pathname)) {
      return { redirected: true, payment: /payment|\/pay(?:\/|$)/i.test(location.pathname) };
    }
    const interruption = bookingInterruption();
    if (interruption) return interruption;
    const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"]')]
      .find((node) => node.getClientRects().length);
    return { redirected: Boolean(dialog && /checkout|sign in|log in|payment/i.test(dialog.innerText)) };
  }

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const normalizeDigits = (value) => value.replace(/[০-৯]/g, (digit) => '০১২৩৪৫৬৭৮৯'.indexOf(digit));
  const taka = (value) => {
    const match = normalizeDigits(value || '').match(/(?:৳|BDT)\s*([\d,]+(?:\.\d+)?)(?![\d.])/i);
    return match ? Number(match[1].replaceAll(',', '')) : null;
  };
  const mapElement = () => document.querySelector('[data-testid="seat-grid"]');
  const seatElements = () => [...(mapElement()?.querySelectorAll('button[data-seat-id]') || [])];
  const readSeat = (element) => ({
    id: element.dataset.seatId,
    column: Number(element.getAttribute('aria-colindex')),
    available: element.dataset.seatState === 'available' && !element.disabled,
    price: taka(element.getAttribute('aria-label')),
  });

  if (location.href !== url) return { error: 'The seat page changed while loading.' };
  for (let index = 0; !mapElement() && index < 40; index++) {
    const interruption = approved && bookingInterruption();
    if (interruption) return interruption;
    const heading = document.querySelector('main h2')?.textContent || '';
    if (/booking closed|sold out/i.test(heading)) return { closed: true };
    await delay(250);
  }
  const interruption = approved && bookingInterruption();
  if (interruption) return interruption;
  const grid = mapElement();
  const heading = document.querySelector('[data-testid="tenant-seats-title"]');
  if (!grid || !heading) return { error: 'The cinema did not load a seat map for this show.' };

  const title = heading.firstElementChild?.textContent.trim();
  const details = heading.parentElement.querySelector('p')?.innerText.trim();
  const columns = Number(grid.getAttribute('aria-colcount'));
  const limitLabel = normalizeDigits(grid.getAttribute('aria-label') || '');
  const limit = Number(limitLabel.match(/\bof (\d+) seats selected/i)?.[1]) || 10;
  const rows = [...grid.querySelectorAll('[data-row-label]')].map((row) => ({
    label: row.dataset.rowLabel,
    seats: [...row.querySelectorAll('button[data-seat-id]')].map(readSeat),
  }));
  const allSeats = rows.flatMap((row) => row.seats);
  if (!title || !details || !columns || !allSeats.length ||
      allSeats.some((seat) => !seat.id || !Number.isInteger(seat.column) || seat.column < 1 || seat.column > columns) ||
      allSeats.some((seat) => seat.available && !seat.price)) {
    return { error: 'The seat map is missing positions or prices.' };
  }
  if (!approved) return { title, details, rows, columns, limit };

  const normalize = (value) => value.replace(/\s+/g, ' ').trim();
  if (title !== approved.title || normalize(details) !== normalize(approved.details)) {
    return { error: 'The show details changed. Check again for a fresh match.' };
  }

  const approvedIds = new Set(approved.seats.map((seat) => seat.id));
  const isSelected = (seat) => seat.getAttribute('aria-selected') === 'true' || seat.dataset.seatState === 'selected';
  const selectedSeats = () => seatElements().filter(isSelected);
  const seatById = (id) => seatElements().find((seat) => seat.dataset.seatId === id);
  const approvedSeatsStillMatch = () => approved.seats.every(({ id, price }) => {
    const button = seatById(id);
    if (!button) return false;
    const seat = readSeat(button);
    return (seat.available || isSelected(button)) && seat.price === price;
  });
  const verifiedContinue = () => {
    const selected = selectedSeats();
    if (selected.length !== approvedIds.size || selected.some((button) => !approvedIds.has(button.dataset.seatId))) return null;
    const button = document.querySelector('main button[aria-label^="Proceed to checkout with"], main button[aria-label$="চেকআউটে এগিয়ে যান"]');
    const total = taka(button?.getAttribute('aria-label'));
    return button && !button.disabled && total === approved.total && total <= approved.budget ? button : null;
  };

  if (approvedIds.size > limit || !approvedSeatsStillMatch()) {
    return { error: 'The approved seats or prices changed. Check again for a fresh match.' };
  }

  if (proceed) {
    if (!verifiedContinue()) return { error: 'The cinema no longer shows the exact approved seats and total. Check again.' };
    // Let Chrome receive the result before the site's checkout may navigate away.
    setTimeout(() => {
      if (location.href === url && !bookingInterruption() && approvedSeatsStillMatch()) verifiedContinue()?.click();
    }, 0);
    return { continuing: true };
  }

  if (selectedSeats().some((seat) => !approvedIds.has(seat.dataset.seatId))) {
    return { error: 'This tab already has other seats selected. Check again for a fresh match.' };
  }

  for (let zoom = 0; mapElement().dataset.tapSelects === 'false' && zoom < 5; zoom++) {
    const zoomButton = document.querySelector('button[aria-label="Zoom in"], #seat-map button:has(.lucide-zoom-in)');
    if (!zoomButton || zoomButton.disabled) break;
    zoomButton.click();
    await delay(150);
  }
  if (mapElement().dataset.tapSelects === 'false') {
    return { manual: 'Zoom in on the Star Cineplex map, then select the highlighted seats.' };
  }

  const waitForSelection = async (id) => {
    for (let index = 0; index < 8; index++) {
      const interruption = bookingInterruption();
      if (interruption) return interruption;
      const button = seatById(id);
      if (!button || isSelected(button) || !readSeat(button).available) return;
      await delay(125);
    }
  };

  for (const id of approvedIds) {
    let interruption = bookingInterruption();
    if (interruption) return interruption;
    let button = seatById(id);
    if (!button || !readSeat(button).available || isSelected(button)) continue;
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    button.focus({ preventScroll: true });
    button.click();
    interruption = await waitForSelection(id) || bookingInterruption();
    if (interruption) return interruption;

    button = seatById(id);
    if (button && !isSelected(button) && readSeat(button).available) {
      button.focus({ preventScroll: true });
      button.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, composed: true,
      }));
      interruption = await waitForSelection(id) || bookingInterruption();
      if (interruption) return interruption;
    }
    if (!approvedSeatsStillMatch()) {
      return { error: 'The approved seats or prices changed. Check again for a fresh match.' };
    }
  }

  const selected = selectedSeats();
  if (selected.length !== approvedIds.size || selected.some((button) => !approvedIds.has(button.dataset.seatId))) {
    return { manual: 'Select any remaining highlighted seats on Star Cineplex and check the total before continuing.' };
  }
  for (let index = 0; index < 8; index++) {
    const interruption = bookingInterruption();
    if (interruption) return interruption;
    if (verifiedContinue()) return { selected: true };
    await delay(125);
  }
  return { error: 'Star Cineplex could not verify the approved total. Check again for a fresh match.' };
}

export async function loadOfficialPage(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  for (let index = 0; index < 100; index++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url === url && !tab.pendingUrl && tab.status === 'complete') return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('The Star Cineplex page took too long to load.');
}

export async function runIn(tabId, func, input) {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func, args: [input] });
  if (!result) throw new Error('The Star Cineplex page did not respond.');
  if (result.error) throw new Error(result.error);
  return result;
}
