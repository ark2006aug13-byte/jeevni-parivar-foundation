import { state } from '../state.js';
import { api } from '../api.js';
import { $, h, heading, loading, errorView, statusBadge } from '../utils.js';
import { askConfirm } from '../components/dialog.js';
import { notice } from '../components/toast.js';

const zone = 'Asia/Kolkata';
const pageSize = 20;
const dayFormat = new Intl.DateTimeFormat('en-IN', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const displayDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const displayTime = new Intl.DateTimeFormat('en-IN', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
const displayMonth = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const statuses = ['registered', 'pending', 'confirmed', 'cancelled', 'completed', 'attended', 'waitlisted'];
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function dateKey(value) {
  const time = new Date(value);
  if (!value || Number.isNaN(time.getTime())) return '';
  const parts = Object.fromEntries(dayFormat.formatToParts(time).map(part => [part.type, part.value]));
  return parts.year.padStart(4, '0') + '-' + parts.month + '-' + parts.day;
}

function validLegacyDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return '';
  const date = new Date(value + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

function calendarRange(event) {
  const start = dateKey(event.start_at) || validLegacyDate(event.date);
  const end = dateKey(event.end_at) || start;
  return start ? { start, end: end >= start ? end : start } : null;
}

function utcKey(value) {
  return value.toISOString().slice(0, 10);
}

function formatDay(value) {
  return value ? displayDate.format(new Date(value + 'T00:00:00Z')) : 'Not scheduled';
}

function formatSchedule(event) {
  if (event.start_at && dateKey(event.start_at)) {
    const start = displayTime.format(new Date(event.start_at));
    const end = event.end_at && dateKey(event.end_at) ? displayTime.format(new Date(event.end_at)) : '';
    return start + (end ? ' – ' + end : '') + ' IST';
  }
  return formatDay(validLegacyDate(event.date));
}

function eventCard(event, selected) {
  return '<button class="ew-event-list-item' + (event.id === selected ? ' ew-selected' : '') +
    '" type="button" data-ew-event="' + h(event.id) + '" aria-pressed="' + (event.id === selected) + '">' +
    '<span class="ew-event-title">' + h(event.title) + '</span>' +
    '<span class="ew-event-date">' + h(formatSchedule(event)) + '</span>' +
    '<span class="ew-event-meta">' + statusBadge(event.status) + '<span>' + (event.published ? 'Published' : 'Draft') + '</span></span></button>';
}

async function getEvents(current) {
  const events = new Map();
  let offset = 0;
  // Page through the whole calendar; do not quietly truncate at one server page.
  for (;;) {
    if (!current()) return [];
    const result = await api('/api/admin/events?limit=100&offset=' + offset);
    if (!current()) return [];
    const rows = result.items || [];
    for (const item of rows) events.set(item.id, item);
    offset += rows.length;
    if (!rows.length || offset >= Number(result.total ?? offset)) break;
  }
  return [...events.values()].sort((a, b) =>
    (calendarRange(a)?.start || '9999-99-99').localeCompare(calendarRange(b)?.start || '9999-99-99') ||
    String(a.title ?? '').localeCompare(String(b.title ?? ''))
  );
}

function registrationPath(event, params = {}) {
  return '/api/admin/registrations?' + new URLSearchParams({ event_id: event.id, ...params });
}

function verifyRows(result, event) {
  // Prevent unscoped roster rows from displaying the wrong event if a server filter is unavailable.
  if (!(result.items || []).every(row => String(row.event_id) === String(event.id))) {
    throw new Error('The event roster could not be filtered safely. Refresh after the server is updated.');
  }
  return result;
}

export async function eventWorkspace() {
  const request = ++state.request;
  const user = state.user;
  const current = () => request === state.request && state.user === user && state.route === 'event-workspace';
  state.items = [];
  state.page = 1;
  state.total = 0;
  if (!['admin', 'coordinator'].includes(user?.role)) {
    errorView('Only administrators and operations coordinators may view participant rosters.');
    return;
  }
  loading('Loading event calendar.');

  try {
    const events = await getEvents(current);
    if (!current()) return;
    const today = dateKey(new Date());
    let month = new Date(today.slice(0, 7) + '-01T00:00:00Z');
    let day = '';
    let query = '';
    let selected = null;
    let rows = [];
    let page = 1;
    let total = 0;
    let rosterSearch = '';
    let rosterStatus = '';
    let rosterSeq = 0;
    let statsSeq = 0;
    let busy = false;

    $('content').innerHTML = heading('Event calendar & attendance', 'Review the schedule, confirm event registrations and record attendance privately.',
      '<a class="button secondary" href="#events">Manage events</a><a class="button secondary" href="#registrations">Registrations table</a>') +
      '<div class="ew-root">' +
      '<section class="panel ew-calendar-panel" aria-label="Event calendar">' +
      '<div class="ew-calendar-heading"><div><h2 id="ewMonth"></h2><p>India Standard Time (IST)</p></div>' +
      '<div class="ew-calendar-nav"><button class="button secondary" id="ewPrevious" type="button" aria-label="Previous month">‹</button><button class="button subtle" id="ewToday" type="button">Today</button><button class="button secondary" id="ewNext" type="button" aria-label="Next month">›</button></div></div>' +
      '<div class="ew-calendar-search"><label for="ewEventSearch">Find an event</label><input id="ewEventSearch" type="search" placeholder="Search event title or location" autocomplete="off"></div>' +
      '<div class="ew-calendar-grid" id="ewCalendar"></div>' +
      '<p class="ew-calendar-caption">Select a date to narrow the agenda, or select an event to open its attendance roster. Drafts and cancelled events are shown for planning.</p></section>' +
      '<section class="panel ew-agenda-panel" aria-label="Event agenda"><div class="ew-agenda-heading"><h2 id="ewAgendaTitle">This month</h2><button class="button subtle" type="button" id="ewAllDays">All month</button></div><p id="ewAgendaCount" role="status"></p><div id="ewAgenda"></div><div id="ewUnscheduled"></div></section>' +
      '<section class="panel ew-roster-panel" aria-label="Private event roster" id="ewRoster"><div id="ewEventDetail"></div>' +
      '<div id="ewRosterContent" hidden><div class="ew-stat-grid" id="ewStats" aria-live="polite"></div>' +
      '<div class="ew-roster-head"><div><h3>Participant register</h3><p>Only recorded registrations are shown. Attendance is not public.</p></div><button type="button" class="button subtle" id="ewReloadRoster">Refresh roster</button></div>' +
      '<form class="ew-roster-filters" id="ewRosterFilters"><div><label for="ewRosterSearch">Name or contact</label><input id="ewRosterSearch" type="search" placeholder="Search registrations" autocomplete="off"></div><div><label for="ewRosterStatus">Registration status</label><select id="ewRosterStatus"><option value="">All statuses</option>' +
      statuses.map(status => '<option value="' + status + '">' + h(status[0].toUpperCase() + status.slice(1)) + '</option>').join('') +
      '</select></div><button class="button primary" type="submit">Apply filters</button></form>' +
      '<p id="ewRosterCount" role="status" class="ew-roster-count"></p><div id="ewRows"></div><div class="ew-pages"><button class="button secondary" id="ewRosterPrevious" type="button">Previous</button><span id="ewRosterPage"></span><button class="button secondary" id="ewRosterNext" type="button">Next</button></div></div></section></div>';

    function matching() {
      return events.filter(event => !query || [event.title, event.location].some(value => String(value || '').toLowerCase().includes(query)));
    }

    function renderCalendar() {
      const start = utcKey(month);
      const last = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
      const end = utcKey(last);
      const monthEvents = matching().filter(event => {
        const range = calendarRange(event);
        return range && range.start <= end && range.end >= start;
      });
      const blanks = (month.getUTCDay() + 6) % 7;
      $('ewMonth').textContent = displayMonth.format(month);
      const cells = weekdays.map(label => '<div class="ew-weekday">' + label + '</div>');
      for (let i = 0; i < blanks; i++) cells.push('<div class="ew-day-empty" aria-hidden="true"></div>');
      for (let offset = 0; offset < last.getUTCDate(); offset++) {
        const key = utcKey(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), offset + 1)));
        const dayEvents = monthEvents.filter(event => {
          const range = calendarRange(event);
          return range.start <= key && range.end >= key;
        });
        cells.push('<div class="ew-day' + (key === today ? ' ew-today' : '') + (day === key ? ' ew-active-day' : '') + '"><button class="ew-day-number" type="button" data-ew-day="' + key + '" aria-label="' + h(formatDay(key) + ', ' + dayEvents.length + ' events') + '" aria-pressed="' + (day === key) + '"><span>' + (offset + 1) + '</span><small>' + (dayEvents.length || '') + '</small></button><div class="ew-day-events">' +
          dayEvents.slice(0, 2).map(event => '<button class="ew-calendar-event' + (event.status === 'cancelled' ? ' ew-cancelled' : '') + (selected?.id === event.id ? ' ew-selected' : '') + '" type="button" data-ew-event="' + h(event.id) + '" title="' + h(event.title) + '" aria-label="' + h('Open ' + event.title) + '">' + h(event.title) + '</button>').join('') +
          (dayEvents.length > 2 ? '<button class="ew-more" type="button" data-ew-day="' + key + '">+' + (dayEvents.length - 2) + ' more</button>' : '') + '</div></div>');
      }
      while ((cells.length - 7) % 7) cells.push('<div class="ew-day-empty" aria-hidden="true"></div>');
      $('ewCalendar').innerHTML = cells.join('');
      const agenda = day ? monthEvents.filter(event => {
        const range = calendarRange(event);
        return range.start <= day && range.end >= day;
      }) : monthEvents;
      $('ewAgendaTitle').textContent = day ? formatDay(day) : displayMonth.format(month);
      $('ewAllDays').hidden = !day;
      $('ewAgendaCount').textContent = agenda.length + (agenda.length === 1 ? ' event' : ' events');
      $('ewAgenda').innerHTML = agenda.length ? agenda.map(event => eventCard(event, selected?.id)).join('') : '<p class="ew-empty">No events scheduled for this period.</p>';
      const unscheduled = matching().filter(event => !calendarRange(event));
      $('ewUnscheduled').innerHTML = unscheduled.length ? '<div class="ew-unscheduled"><h3>Unscheduled events (' + unscheduled.length + ')</h3>' + unscheduled.map(event => eventCard(event, selected?.id)).join('') + '</div>' : '';
    }

    function goMonth(delta) {
      if (busy) return;
      month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1));
      day = '';
      renderCalendar();
    }

    function setDetail() {
      if (!selected) {
        $('ewEventDetail').innerHTML = '<h2>Event roster</h2><p class="ew-empty">Select an event in the calendar or agenda to view its details and registered participants.</p>';
        $('ewRosterContent').hidden = true;
        return;
      }
      $('ewEventDetail').innerHTML = '<div class="ew-detail-top"><div><p class="ew-detail-label">Selected event</p><h2>' + h(selected.title) + '</h2><p>' + h(selected.location || 'Venue not specified') + ' · ' + h(formatSchedule(selected)) + '</p></div><div class="ew-detail-badges">' + statusBadge(selected.status) + statusBadge(selected.published ? 'published' : 'draft') + '<button type="button" class="button subtle" id="ewPrintRoster">Print roster</button></div></div>' +
        (selected.status === 'cancelled' ? '<p class="notice">This event is cancelled. Check-in actions are unavailable; existing attendance records are retained.</p>' : '');
      $('ewPrintRoster')?.addEventListener('click', () => window.print());
      $('ewRosterContent').hidden = false;
    }

    async function loadStats() {
      const event = selected;
      const seq = ++statsSeq;
      if (!event) return;
      $('ewStats').innerHTML = '<p role="status">Loading event totals…</p>';
      try {
        const values = await Promise.all(['', 'attended', 'waitlisted', 'cancelled'].map(status =>
          api(registrationPath(event, { limit: '1', ...(status ? { status } : {}) })).then(result => verifyRows(result, event))
        ));
        if (!current() || seq !== statsSeq || selected !== event) return;
        const [all, attended, waitlisted, cancelled] = values.map(result => Number(result.total));
        if (![all, attended, waitlisted, cancelled].every(Number.isFinite)) throw new Error('Registration totals unavailable.');
        const active = Math.max(0, all - waitlisted - cancelled);
        const capacity = Number(event.capacity);
        $('ewStats').innerHTML = '<div class="ew-stat"><span>Active registrations</span><strong>' + active + (capacity > 0 ? ' <small>/ ' + capacity + '</small>' : '') + '</strong></div>' +
          '<div class="ew-stat"><span>Checked in</span><strong>' + attended + '</strong></div>' +
          '<div class="ew-stat"><span>Waitlisted</span><strong>' + waitlisted + '</strong></div>' +
          '<div class="ew-stat"><span>Cancelled</span><strong>' + cancelled + '</strong></div>';
      } catch (error) {
        if (current() && seq === statsSeq && selected === event) $('ewStats').innerHTML = '<p role="alert">' + h(error.message) + '</p>';
      }
    }

    function attendanceAction(row, event) {
      if (event.status === 'cancelled') return '<span class="ew-muted">Unavailable</span>';
      if (row.status === 'attended') return '<button class="button subtle" type="button" data-ew-registration="' + h(row.id) + '" data-ew-status="confirmed">Undo check-in</button>';
      if (['registered', 'confirmed'].includes(row.status)) return '<button class="button primary" type="button" data-ew-registration="' + h(row.id) + '" data-ew-status="attended">Check in</button>';
      return '<span class="ew-muted">Not eligible</span>';
    }

    async function loadRoster() {
      const event = selected;
      const seq = ++rosterSeq;
      if (!event) return;
      rows = [];
      $('ewRows').innerHTML = '<p class="ew-empty">Loading registrations…</p>';
      $('ewRosterCount').textContent = '';
      $('ewRosterPrevious').disabled = $('ewRosterNext').disabled = true;
      try {
        const result = verifyRows(await api(registrationPath(event, {
          limit: String(pageSize), offset: String((page - 1) * pageSize),
          ...(rosterSearch ? { q: rosterSearch } : {}), ...(rosterStatus ? { status: rosterStatus } : {})
        })), event);
        if (!current() || seq !== rosterSeq || event !== selected) return;
        rows = result.items || [];
        total = Number(result.total || 0);
        if (!rows.length && page > 1) {
          page = Math.max(1, Math.ceil(total / pageSize));
          return loadRoster();
        }
        const pages = Math.max(1, Math.ceil(total / pageSize));
        $('ewRosterCount').textContent = total + (total === 1 ? ' registration' : ' registrations') + ' matching the filters.';
        $('ewRosterPage').textContent = 'Page ' + page + ' of ' + pages;
        $('ewRosterPrevious').disabled = page <= 1;
        $('ewRosterNext').disabled = page >= pages;
        $('ewRows').innerHTML = rows.length ? '<div class="ew-table-wrap"><table class="ew-table"><thead><tr><th scope="col">Participant</th><th scope="col">Contact</th><th scope="col">Status</th><th scope="col">Attendance</th></tr></thead><tbody>' +
          rows.map(row => '<tr><td data-label="Participant"><strong>' + h(row.name || 'Unnamed participant') + '</strong></td><td data-label="Contact"><div>' + h(row.email || '—') + '</div><div class="ew-muted">' + h(row.phone || '') + '</div></td><td data-label="Status">' + statusBadge(row.status) + '</td><td data-label="Attendance">' + attendanceAction(row, event) + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="ew-empty">No registrations match these filters.</p>';
      } catch (error) {
        if (current() && seq === rosterSeq && event === selected) {
          $('ewRows').innerHTML = '<p class="notice error" role="alert">' + h(error.message) + '</p>';
          $('ewRosterPage').textContent = '';
        }
      }
    }

    function selectEvent(id) {
      if (busy || !current()) return;
      const event = events.find(row => String(row.id) === id);
      if (!event) return;
      selected = event;
      page = 1;
      rosterSearch = '';
      rosterStatus = '';
      $('ewRosterFilters').reset();
      renderCalendar();
      setDetail();
      loadStats();
      loadRoster();
    }

    // Scoped event delegation; no registration information is placed in global state or storage.
    for (const id of ['ewCalendar', 'ewAgenda', 'ewUnscheduled']) {
      $(id).addEventListener('click', click => {
        const eventButton = click.target.closest('[data-ew-event]');
        const dayButton = click.target.closest('[data-ew-day]');
        if (eventButton) selectEvent(eventButton.dataset.ewEvent);
        else if (dayButton && !busy) {
          day = dayButton.dataset.ewDay;
          renderCalendar();
        }
      });
    }
    $('ewPrevious').addEventListener('click', () => goMonth(-1));
    $('ewNext').addEventListener('click', () => goMonth(1));
    $('ewToday').addEventListener('click', () => {
      if (busy) return;
      month = new Date(today.slice(0, 7) + '-01T00:00:00Z');
      day = '';
      renderCalendar();
    });
    $('ewAllDays').addEventListener('click', () => {
      if (!busy) { day = ''; renderCalendar(); }
    });
    $('ewEventSearch').addEventListener('input', event => {
      query = event.target.value.trim().toLowerCase();
      renderCalendar();
    });
    $('ewRosterFilters').addEventListener('submit', event => {
      event.preventDefault();
      if (busy || !selected) return;
      rosterSearch = $('ewRosterSearch').value.trim();
      rosterStatus = $('ewRosterStatus').value;
      page = 1;
      loadRoster();
    });
    $('ewRosterPrevious').addEventListener('click', () => {
      if (!busy && page > 1) { page--; loadRoster(); }
    });
    $('ewRosterNext').addEventListener('click', () => {
      if (!busy && page * pageSize < total) { page++; loadRoster(); }
    });
    $('ewReloadRoster').addEventListener('click', () => {
      if (!busy) { loadStats(); loadRoster(); }
    });
    $('ewRows').addEventListener('click', async click => {
      const button = click.target.closest('[data-ew-registration]');
      if (!button || !current() || busy || !selected || selected.status === 'cancelled') return;
      const row = rows.find(item => String(item.id) === button.dataset.ewRegistration);
      const target = button.dataset.ewStatus;
      if (!row || String(row.event_id) !== String(selected.id) ||
        !(target === 'attended' && ['registered', 'confirmed'].includes(row.status) ||
          target === 'confirmed' && row.status === 'attended')) return;
      const event = selected;
      busy = true;
      button.disabled = true;
      try {
        const approved = await askConfirm(target === 'attended' ? 'Confirm attendance?' : 'Undo check-in?',
          target === 'attended' ? 'Confirm this registered participant attended the event. The registration status will become Attended.' :
            'The registration status will return to Confirmed. This clears the current attendance mark; the earlier registration status cannot be recovered here.',
          target === 'attended' ? 'Mark attended' : 'Return to confirmed');
        if (!approved || !current() || selected !== event) return;
        // Re-read current state to avoid silently acting on a stale or reassigned roster record.
        const result = await api('/api/admin/registrations/' + encodeURIComponent(row.id));
        const latest = result.item;
        if (!current() || selected !== event) return;
        if (!latest || String(latest.event_id) !== String(event.id) || latest.status !== row.status) {
          notice('The registration changed. Review the refreshed roster before continuing.', 'error');
          await Promise.all([loadRoster(), loadStats()]);
          return;
        }
        await api('/api/admin/registrations/' + encodeURIComponent(row.id), { method: 'PATCH', body: { status: target } });
        if (current() && selected === event) {
          notice(target === 'attended' ? 'Attendance recorded.' : 'Check-in cleared.');
          await Promise.all([loadRoster(), loadStats()]);
        }
      } catch (error) {
        if (current()) notice(error.message, 'error');
      } finally {
        busy = false;
        if (current()) button.disabled = false;
      }
    });

    renderCalendar();
    setDetail();
  } catch (error) {
    if (current()) errorView(error.message);
  }
}
