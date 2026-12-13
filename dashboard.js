import { branches, loadOfficialPage, readOrApproveSeats, readSchedule, runIn, scheduleUrl } from './cineplex.js';
import { compareGroups, rankGroups } from './rank.js';
import { inShowtimeRange, scheduleDateKeys, seatPageDateKey, showtimeMinutes } from './showtime.js';

const get = (id) => document.getElementById(id);
const form = get('preferences');
const approval = get('approval');
const status = get('status');
const results = get('results');
const watchButton = get('watch');
const moviePicker = get('movie-picker');
const movieInput = get('movie');
const refreshSchedule = get('refresh-schedule');
const datePicker = get('show-date');
const dateInput = get('show-date-input');
const timePreset = form.elements.namedItem('time-preset');
const customTimes = [get('start-time'), get('end-time')];
const timePresets = {
  any: ['', ''],
  morning: ['', '11:59'],
  afternoon: ['12:00', '17:00'],
  evening: ['17:00', ''],
};
const watchInterval = 60_000;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const currency = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 2 });
const price = (value) => `৳${currency.format(value)}`;
const dateDisplay = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
let watchTimer;
let watching = false;
let operation;
let selectedMatch;
let consecutiveFailures = 0;
let listedMovies = new Map();

for (const [name, slug] of branches) get('branch').append(new Option(name, slug));
const { settings: savedSettings = {} } = await chrome.storage.local.get('settings');
for (const id of ['branch', 'quantity', 'budget', 'order']) {
  if (savedSettings[id] != null) get(id).value = savedSettings[id];
}
get('centerOnly').checked = Boolean(savedSettings.centerOnly);
get('start-time').value = savedSettings.startTime ?? '';
get('end-time').value = savedSettings.endTime ?? '';
timePreset.value = savedSettings.timePreset ?? (savedSettings.startTime || savedSettings.endTime ? 'custom' : 'any');
updateCustomTime();

function setStatus(message) {
  status.textContent = message;
}

function clearResults() {
  results.replaceChildren();
  results.hidden = true;
}

function syncControls() {
  get('filters').disabled = Boolean(operation) || watching;
  get('scan').disabled = Boolean(operation) || watching;
  watchButton.disabled = Boolean(operation) && !watching;
  refreshSchedule.disabled = Boolean(operation) || watching || !get('branch').value;
  watchButton.textContent = watching ? 'Stop watching' : 'Watch for seats';
  watchButton.setAttribute('aria-pressed', String(watching));
}

function branchSelection() {
  const branchSlug = get('branch').value;
  const branch = branches.find(([, slug]) => slug === branchSlug)?.[0];
  return { branch, branchSlug };
}

function updateMovieInput() {
  const custom = moviePicker.value === 'custom';
  get('custom-movie').hidden = !custom;
  movieInput.disabled = !custom;
  movieInput.setCustomValidity('');
}

function movieSelection() {
  if (moviePicker.value === 'custom') return { movie: movieInput.value.trim() };
  return { movie: listedMovies.get(moviePicker.value), moviePath: moviePicker.value };
}

function setMovieOptions(shows, preferred = {}) {
  listedMovies = new Map(shows.map(({ moviePath, title }) => [moviePath, title])
    .sort(([, a], [, b]) => a.localeCompare(b)));
  moviePicker.replaceChildren(new Option('Select a movie', ''));
  const titles = [...listedMovies.values()];
  for (const [path, title] of listedMovies) {
    const duplicate = titles.indexOf(title) !== titles.lastIndexOf(title);
    moviePicker.append(new Option(duplicate ? `${title} (${path.split('/').at(-1)})` : title, path));
  }
  moviePicker.append(new Option('Enter a movie title…', 'custom'));
  if (preferred.moviePath && listedMovies.has(preferred.moviePath)) {
    moviePicker.value = preferred.moviePath;
  } else if (!preferred.moviePath && preferred.movie) {
    const exact = [...listedMovies].filter(([, title]) => title === preferred.movie);
    moviePicker.value = exact.length === 1 ? exact[0][0] : 'custom';
    movieInput.value = preferred.movie;
  }
  updateMovieInput();
}

function updateDateInput() {
  const custom = datePicker.value === 'custom';
  get('custom-show-date').hidden = !custom;
  dateInput.disabled = !custom;
}

function selectedShowDate() {
  return datePicker.value === 'custom' ? dateInput.value : datePicker.value;
}

function setDateOptions(dates, preferredDate) {
  datePicker.replaceChildren(new Option('Any posted date', ''));
  for (const [date, label] of dates) datePicker.append(new Option(label, date));
  datePicker.append(new Option('Choose a date…', 'custom'));
  if (dates.has(preferredDate)) {
    datePicker.value = preferredDate;
  } else if (preferredDate) {
    datePicker.value = 'custom';
    dateInput.value = preferredDate;
  }
  updateDateInput();
}

async function withScheduleTab(branch, useSchedule) {
  const tab = await chrome.tabs.create({ active: false, url: 'about:blank' });
  try {
    await loadOfficialPage(tab.id, scheduleUrl);
    const schedule = await runIn(tab.id, readSchedule, branch);
    const dates = scheduleDateKeys(schedule.days);
    return await useSchedule(tab.id, { ...schedule, dates });
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function loadSchedule(preferred, preferredDate = selectedShowDate()) {
  const branch = branchSelection();
  clearResults();
  if (!branch.branch) {
    setMovieOptions([], preferred);
    setDateOptions(new Map(), preferredDate);
    setStatus('Choose a branch to see its movies.');
    syncControls();
    return;
  }

  operation = new AbortController();
  syncControls();
  setStatus(`Loading movies at ${branch.branch}…`);
  try {
    await withScheduleTab(branch, (_tabId, { shows, dates }) => {
      setMovieOptions(shows, preferred);
      setDateOptions(dates, preferredDate);
    });
    setStatus(listedMovies.size ? 'Choose a movie and set your total ticket budget.' :
      'This branch has no showtimes on sale. Enter a movie title to watch for it.');
  } catch (error) {
    setMovieOptions([], { movie: preferred.movie });
    setDateOptions(new Map(), preferredDate);
    setStatus(`${error.message || 'Movies could not be loaded.'} Refresh the list or enter a movie title.`);
  } finally {
    operation = undefined;
    syncControls();
  }
}

function updateCustomTime() {
  const custom = timePreset.value === 'custom';
  get('custom-time').hidden = !custom;
  for (const input of customTimes) input.disabled = !custom;
}

function preferences() {
  if (moviePicker.value === 'custom') {
    movieInput.value = movieInput.value.trim();
    movieInput.setCustomValidity(/[\p{L}\p{N}]/u.test(movieInput.value) ? '' : 'Enter a movie title.');
  }
  const custom = timePreset.value === 'custom';
  for (const input of customTimes) {
    const value = input.value.trim();
    const invalid = custom && value && showtimeMinutes(value) === null;
    input.setCustomValidity(invalid ? 'Enter a time like 6 PM, 6:30 PM, or 18:30.' : '');
  }
  if (!form.reportValidity()) return null;

  const { branch, branchSlug } = branchSelection();
  const saved = {
    ...movieSelection(),
    branch: branchSlug,
    quantity: get('quantity').valueAsNumber,
    budget: get('budget').valueAsNumber,
    order: get('order').value,
    centerOnly: get('centerOnly').checked,
    date: selectedShowDate(),
    timePreset: timePreset.value,
    startTime: get('start-time').value.trim(),
    endTime: get('end-time').value.trim(),
  };
  void chrome.storage.local.set({ settings: saved });
  const [startTime, endTime] = timePresets[saved.timePreset] ?? [saved.startTime, saved.endTime];
  return { ...saved, branch, branchSlug, startTime, endTime };
}

function element(tag, message, className) {
  const node = document.createElement(tag);
  node.textContent = message;
  if (className) node.className = className;
  return node;
}

function showResults(matches, budget) {
  for (const [index, match] of matches.slice(0, 4).entries()) {
    const article = element('article', '');
    const info = element('div', '');
    info.append(
      element('p', `${match.seats.map((seat) => seat.id).join(', ')} · ${price(match.total)}`, 'seats'),
      element('p', match.title, 'meta'),
      element('p', [match.day, match.time, match.format].filter(Boolean).join(' · '), 'meta'),
      element('p', match.centered ? 'Centered' : 'Off center', 'meta'),
    );
    const button = element('button', 'Review seats', index === 0 ? 'primary' : '');
    button.type = 'button';
    button.addEventListener('click', () => review({ ...match, budget }));
    article.append(info, button);
    results.append(article);
  }
  results.hidden = false;
}

function renderSeatMap({ columns, rows }, seats) {
  const grid = get('seat-map-grid');
  const recommended = new Set(seats.map(({ id }) => id));
  grid.setAttribute('aria-label', `Cinema seat map, screen at the top. Recommended seats ${[...recommended].join(', ')}.`);
  grid.style.setProperty('--seat-columns', columns);
  grid.replaceChildren(element('div', 'Screen', 'seat-screen'));

  for (const { label, seats: rowSeats } of rows) {
    const row = element('div', '', 'seat-row');
    row.append(element('span', label, 'seat-row-label'));
    for (const seat of rowSeats) {
      const state = recommended.has(seat.id) ? 'recommended' : seat.available ? 'available' : 'unavailable';
      const tile = element('span', '', `seat-tile ${state}`);
      tile.style.gridColumn = String(seat.column + 1);
      tile.title = `${seat.id} · ${state}`;
      row.append(tile);
    }
    grid.append(row);
  }
}

function review(match) {
  if (operation || approval.open) return;
  selectedMatch = match;
  const details = get('approval-details');
  details.replaceChildren(
    element('p', match.title),
    element('p', match.details, 'muted'),
    element('p', `Seats ${match.seats.map((seat) => seat.id).join(', ')}`),
    element('p', `${price(match.total)} ticket total · ${price(match.budget)} budget`),
  );
  renderSeatMap(match.seatMap, match.seats);
  approval.returnValue = 'cancel';
  approval.showModal();

  const grid = get('seat-map-grid');
  const scroller = grid.parentElement;
  const highlighted = [...grid.querySelectorAll('.recommended')];
  const first = highlighted[0].getBoundingClientRect();
  const last = highlighted.at(-1).getBoundingClientRect();
  scroller.scrollLeft += (first.left + last.right) / 2 - scroller.getBoundingClientRect().left - scroller.clientWidth / 2;
}

async function notify(match) {
  await chrome.action.setBadgeText({ text: '1' });
  await chrome.action.setBadgeBackgroundColor({ color: '#7549a4' });
  await chrome.notifications.create('seat-match', {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon.png'),
    title: 'Star Cineplex seats found',
    message: `${match.title} · ${match.day} ${match.time} · ${match.seats.length} together for ${price(match.total)}.`,
  });
}

function matchingMovies(shows, { movie, moviePath }) {
  if (moviePath) return shows.filter((show) => show.moviePath === moviePath);

  const normalize = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const title = normalize(movie);
  const exact = shows.filter((show) => normalize(show.title) === title);
  return exact.length ? exact : shows.filter((show) => ` ${normalize(show.title)} `.includes(` ${title} `));
}

async function check(options, signal) {
  return withScheduleTab(options, async (tabId, schedule) => {
    signal.throwIfAborted();
    const { days, dates } = schedule;
    const scheduledDay = dates.get(options.date);
    const datesByLabel = new Map([...dates].map(([date, label]) => [label, date]));
    const start = showtimeMinutes(options.startTime);
    const end = showtimeMinutes(options.endTime);
    let unreadTimes = 0;
    const shows = matchingMovies(schedule.shows, options).filter((show) => {
      if (options.date && (!scheduledDay || show.day !== scheduledDay)) return false;
      if (start === null && end === null) return true;
      const time = showtimeMinutes(show.time);
      if (time !== null) return inShowtimeRange(time, start, end);
      unreadTimes++;
      return false;
    });
    const matches = [];
    let unread = 0;
    let firstError;
    let centered = false;

    for (const [index, show] of shows.entries()) {
      setStatus(`Checking seat map ${index + 1} of ${shows.length}…`);
      try {
        await loadOfficialPage(tabId, show.url);
        signal.throwIfAborted();
        const map = await runIn(tabId, readOrApproveSeats, { url: show.url });
        if (map.closed) continue;
        if (map.title !== show.title || map.details.split('\n')[0].trim() !== show.branch) {
          throw new Error('A seat map showed a different movie or branch.');
        }
        const expectedDate = datesByLabel.get(show.day);
        if (expectedDate && seatPageDateKey(map.details) !== expectedDate) {
          throw new Error('The seat map did not confirm the scheduled show date.');
        }
        const groups = rankGroups(map, options);
        if (groups.length) {
          const seatMap = { columns: map.columns, rows: map.rows };
          matches.push({ ...show, ...groups[0], details: map.details, seatMap });
        }
        centered ||= groups.some((group) => group.centered);
      } catch (error) {
        signal.throwIfAborted();
        firstError ??= error.message;
        unread++;
      }
    }
    signal.throwIfAborted();
    if (shows.length && unread === shows.length) throw new Error(firstError);
    matches.sort((a, b) => compareGroups(a, b, options.order));
    return { matches, shows, days, scheduledDay, unread, unreadTimes, centered };
  });
}

async function scan(options) {
  operation = new AbortController();
  const { signal } = operation;
  clearResults();
  void chrome.action.setBadgeText({ text: '' });
  void chrome.notifications.clear('seat-match');
  syncControls();
  setStatus('Checking Star Cineplex showtimes…');
  let message = '';
  try {
    const { matches, shows, days, scheduledDay, unread, unreadTimes, centered } = await check(options, signal);
    consecutiveFailures = unread || unreadTimes ? consecutiveFailures + 1 : 0;
    const mapNote = unread ? ` Could not read ${unread} ${unread === 1 ? 'seat map' : 'seat maps'}.` : '';
    const timeNote = unreadTimes ? ` Skipped ${unreadTimes} ${unreadTimes === 1 ? 'show with an unreadable start time' : 'shows with unreadable start times'}.` : '';
    const note = mapNote + timeNote;
    if (matches.length) {
      const sendAlert = watching;
      watching = false;
      showResults(matches, options.budget);
      const centerStatus = centered ? 'Centered seats are available.' : 'No centered group found within budget.';
      message = `${matches.length} matching ${matches.length === 1 ? 'showtime' : 'showtimes'}. ${centerStatus}${note}`;
      if (sendAlert) void notify(matches[0]).catch(() => {});
    } else if (options.date && !scheduledDay) {
      message = `Star Cineplex has yet to post showtimes for ${dateDisplay.format(new Date(options.date))}.`;
    } else if (!shows.length) {
      const range = options.startTime || options.endTime ? ' within your time range' : '';
      const searchedDates = scheduledDay ? dateDisplay.format(new Date(options.date)) : days.join(', ');
      message = `No bookable ${options.movie} showtimes found${range} at ${options.branch} for ${searchedDates}.${note}`;
    } else {
      const location = options.centerOnly ? 'centered ' : '';
      message = `No group of ${options.quantity} ${location}seats together within ${price(options.budget)}.${note}`;
    }
  } catch (error) {
    if (signal.aborted) {
      message = 'Watching stopped.';
    } else {
      consecutiveFailures++;
      message = error.message || 'Star Cineplex could not be checked.';
    }
  } finally {
    operation = undefined;
    if (watching) {
      const minutes = Math.min(2 ** consecutiveFailures, 8);
      message += ` Checking again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
      watchTimer = setTimeout(() => void scan(options), minutes * watchInterval);
    }
    setStatus(message);
    syncControls();
  }
}

function showManualSeatHelp({ url, ids, total, message, interruption }) {
  if (location.href !== url) return {};
  const seats = [...document.querySelectorAll('button[data-seat-id]')];
  const approved = seats.filter((seat) => ids.includes(seat.dataset.seatId) &&
    ['available', 'selected'].includes(seat.dataset.seatState));
  for (const seat of approved) seat.style.outline = '3px solid #a66cf0';

  const notice = document.createElement('aside');
  notice.setAttribute('role', 'status');
  Object.assign(notice.style, {
    padding: '12px', borderRadius: '8px',
    border: '1px solid #a66cf0', background: '#25183a', color: '#fff',
    font: '14px/1.4 system-ui, sans-serif',
  });
  const instructions = document.createElement('div');
  instructions.textContent = `${message} Approved seats ${ids.join(', ')} · ${total} ticket total.`;
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  dismiss.style.cssText = 'margin-top:8px;padding:4px 8px;border:1px solid #a66cf0;border-radius:4px;color:inherit';
  dismiss.addEventListener('click', () => notice.remove());
  notice.append(instructions, dismiss);
  if (interruption) {
    notice.style.margin = '12px 0';
    const seatMap = document.querySelector('#seat-map');
    if (seatMap) seatMap.prepend(notice);
    else (document.querySelector('main') ?? document.body).append(notice);
  } else {
    const remaining = approved.find((seat) => seat.dataset.seatState === 'available');
    remaining?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    Object.assign(notice.style, {
      position: 'fixed', top: '12px', right: '12px', zIndex: '2147483647',
      maxWidth: 'min(310px, calc(100vw - 24px))',
    });
    document.body.append(notice);
  }
  return {};
}

async function checkout({ url, title, details, seats, total, budget }) {
  operation = new AbortController();
  clearResults();
  syncControls();
  setStatus('Rechecking the approved seats and price…');
  void chrome.action.setBadgeText({ text: '' });
  const handoff = 'Continue on the Star Cineplex tab. Review the final total and complete payment there.';
  let tab;
  let submitted = false;

  try {
    tab = await chrome.tabs.create({ active: true, url: 'about:blank' });
    await loadOfficialPage(tab.id, url);
    const input = { url, approved: { title, details, seats, total, budget } };
    const ids = seats.map(({ id }) => id);
    const finishOnOfficialMap = async ({ manual, interruption }) => {
      await runIn(tab.id, showManualSeatHelp, {
        url, ids, total: price(total), message: manual, interruption,
      }).catch(() => {});
      setStatus(`${manual} Approved seats ${ids.join(', ')} · ${price(total)} ticket total.`);
    };

    const result = await runIn(tab.id, readOrApproveSeats, input);
    if (result.manual) return await finishOnOfficialMap(result);
    if (!result.selected) throw new Error('Online booking for this show has closed.');

    setStatus(`Star Cineplex selected seats ${ids.join(', ')}. Opening checkout…`);
    const next = await runIn(tab.id, readOrApproveSeats, { ...input, proceed: true });
    if (next.manual) return await finishOnOfficialMap(next);
    if (!next.continuing) throw new Error('Online booking for this show has closed.');
    submitted = true;
    for (let index = 0; index < 40; index++) {
      await delay(250);
      const current = await chrome.tabs.get(tab.id);
      if (current.status !== 'complete') continue;
      if (!current.url || !current.url.startsWith('https://starcineplex.com/')) {
        setStatus(handoff);
        return;
      }
      const state = await runIn(tab.id, readOrApproveSeats, { url, observeCheckout: true }).catch(() => null);
      if (state?.manual) return await finishOnOfficialMap(state);
      if (state?.redirected) {
        setStatus(state.payment ? `Payment page opened. ${handoff}` : `Checkout opened. ${handoff}`);
        return;
      }
    }
    setStatus('Star Cineplex did not confirm checkout. Check the selected seats and total on its tab before continuing.');
  } catch (error) {
    setStatus(submitted ? handoff : (error.message || 'Checkout could not be opened.'));
  } finally {
    operation = undefined;
    syncControls();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (operation || watching) return;
  const options = preferences();
  if (options) {
    consecutiveFailures = 0;
    void scan(options);
  }
});

watchButton.addEventListener('click', () => {
  if (watching) {
    watching = false;
    clearTimeout(watchTimer);
    operation?.abort();
    setStatus(operation ? 'Stopping after the current page check…' : 'Watching stopped.');
    syncControls();
    return;
  }
  if (operation) return;
  const options = preferences();
  if (!options) return;
  watching = true;
  consecutiveFailures = 0;
  void scan(options);
});

form.addEventListener('input', ({ target }) => {
  if (target === movieInput || customTimes.includes(target)) target.setCustomValidity('');
  if (!results.hidden) {
    clearResults();
    setStatus('Check seats to use your updated preferences.');
  }
});

get('branch').addEventListener('change', () => void loadSchedule(movieSelection()));
refreshSchedule.addEventListener('click', () => void loadSchedule(movieSelection()));
moviePicker.addEventListener('change', updateMovieInput);
datePicker.addEventListener('change', updateDateInput);
get('time-presets').addEventListener('change', updateCustomTime);

approval.addEventListener('close', () => {
  const match = selectedMatch;
  selectedMatch = undefined;
  if (approval.returnValue === 'approve' && match && !operation) void checkout(match);
});

void loadSchedule(savedSettings, savedSettings.date ?? '');
