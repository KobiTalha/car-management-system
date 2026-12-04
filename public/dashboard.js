'use strict';

const API = '/api';
const PAGE_SIZE = 12;
const photoHosts = new Set([
  'autopro8.mediacdn.vn', 'carblo.net', 'cdn-ds.com', 'cdn.autoversed.com', 'img.tinxe.vn',
  'media-mbst-pub-ue1.s3.amazonaws.com', 'media.icdn.hu', 'rpmweb.ca', 'static0.carbuzzimages.com',
  'wallpapercave.com', 'www.myautostrada.com',
]);
const missingPhoto = '/car-photo-placeholder.svg';
const $ = (selector) => document.querySelector(selector);
const grid = $('#grid');
const detailDlg = $('#detailDlg');
const loginDlg = $('#loginDlg');
const carDlg = $('#carDlg');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const number = new Intl.NumberFormat('en-US');
const validStatus = new Set(['available', 'reserved', 'sold', 'in_maintenance']);
const carIcon = '<svg viewBox="0 0 65 32" aria-hidden="true" fill="none"><path d="m7 22 4-7 9-2 7-8h15l8 8 7 2 3 7H52m-10 0H23M13 22H7m13-9h30" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="18" cy="22" r="5" stroke="currentColor" stroke-width="1.7"/><circle cx="47" cy="22" r="5" stroke="currentColor" stroke-width="1.7"/></svg>';
const filters = { q: 'search', fMake: 'make', fStatus: 'status', fFuel: 'fuelType', fMaxPrice: 'maxPrice' };
const getStorage = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const setStorage = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {} };
let session = null;
try { session = JSON.parse(getStorage('cms_session') || 'null'); } catch {}
let page = 1;
let pageCount = 0;
let listRequest;
let requestVersion = 0;
let debounce;
let editingId = null;
let activeDetail = null;
let detailVersion = 0;
let toastTimer;
let theme = getStorage('cms_theme');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function photoUrl(value) {
  if (!value) return '';
  try {
    const u = new URL(value, location.origin);
    if (u.origin === location.origin && u.pathname.startsWith('/uploads/')) return u.pathname + u.search;
    if (u.protocol === 'https:' && !u.port && !u.username && !u.password && photoHosts.has(u.hostname)) return u.href;
    return '';
  } catch { return ''; }
}
// Image failures do not bubble; catch them at the document before showing a fallback.
document.addEventListener('error', (event) => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.matches('.card img, .gallery-main, .gallery-photo img')
      && img.getAttribute('src') !== missingPhoto) img.src = missingPhoto;
}, true);
const money = (n) => Number.isFinite(Number(n)) && n != null ? currency.format(Number(n)) : '—';
const unreadableDate = (value) => !value || Number.isNaN(new Date(value).getTime());
const entityPath = (id) => '/cars/' + encodeURIComponent(id);
const statusLabel = (status) => status === 'in_maintenance' ? 'In maintenance' : status;
const title = (car) => [car.year, car.make, car.model].filter(Boolean).join(' ');
const photosFor = (car) => (car.photos || []).filter((p) => photoUrl(p.url));
const show = (dialog) => { if (!dialog.open) dialog.showModal(); };

function applyTheme() {
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('#themeBtn').setAttribute('aria-pressed', String(dark));
  $('#themeBtn').textContent = dark ? 'Dark: on' : 'Dark: off';
}
$('#themeBtn').onclick = () => {
  theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setStorage('cms_theme', theme);
  applyTheme();
};
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
applyTheme();

function toast(message, error = false) {
  const node = $('#toast');
  clearTimeout(toastTimer);
  node.textContent = message;
  node.className = 'show' + (error ? ' err' : '');
  toastTimer = setTimeout(() => { node.className = ''; }, 3200);
}

async function api(path, options = {}) {
  const opts = { ...options, headers: { ...(options.headers || {}) } };
  if (session?.accessToken) opts.headers.Authorization = 'Bearer ' + session.accessToken;
  if (opts.body && typeof opts.body === 'object' && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const response = await fetch(API + path, opts);
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(Array.isArray(data.message) ? data.message.join(', ') : (data.message || response.statusText || 'Request failed'));
  return data;
}

async function checkHealth() {
  try {
    const health = await api('/health');
    $('#healthDot').className = 'dot up';
    $('#healthText').textContent = health.info?.database?.status === 'up' ? 'API + database online' : 'API online';
  } catch {
    $('#healthDot').className = 'dot down';
    $('#healthText').textContent = 'API unavailable';
  }
}

function renderUser() {
  const box = $('#userBox');
  $('#addBtn').style.display = session?.user ? '' : 'none';
  if (session?.user) {
    box.innerHTML = '<span class="account-name"></span><span class="role"></span><button class="secondary" id="logoutBtn" type="button">Sign out</button>';
    box.querySelector('.account-name').textContent = session.user.name || session.user.email || 'Account';
    box.querySelector('.role').textContent = session.user.role || '';
    $('#logoutBtn').onclick = logout;
  } else {
    box.innerHTML = '<span>Guest view</span><button id="loginBtn" type="button">Sign in</button>';
    $('#loginBtn').onclick = () => show(loginDlg);
  }
}

async function logout() {
  try {
    if (session?.refreshToken) await api('/auth/logout', { method: 'POST', body: { refreshToken: session.refreshToken } });
  } catch {}
  session = null;
  setStorage('cms_session', null);
  renderUser();
  if (detailDlg.open && activeDetail) renderDetail(activeDetail);
  toast('Signed out');
}

function setMakes(rows) {
  const select = $('#fMake');
  const current = select.value;
  const existing = Array.from(select.options, (option) => option.value).filter(Boolean);
  const values = [...new Set([...existing, ...rows.map((car) => car.make).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  select.replaceChildren(new Option('All makes', ''), ...values.map((make) => new Option(make, make)));
  select.value = current;
}

function renderGrid(cars, total) {
  $('#stTotal').textContent = number.format(total);
  $('#stAvail').textContent = number.format(cars.filter((car) => car.status === 'available').length);
  $('#stValue').textContent = money(cars.reduce((sum, car) => sum + (Number(car.price) || 0), 0));
  $('#resultText').textContent = total === 0 ? 'No matching vehicles' :
    `Showing ${number.format((page - 1) * PAGE_SIZE + 1)}–${number.format((page - 1) * PAGE_SIZE + cars.length)} of ${number.format(total)}`;
  $('#empty').hidden = cars.length > 0;
  $('#empty').textContent = 'No vehicles match. Try clearing the filters.';
  $('#pagination').hidden = pageCount <= 1;
  $('#pageText').textContent = `Page ${page} of ${pageCount}`;
  $('#prevPage').disabled = page <= 1;
  $('#nextPage').disabled = page >= pageCount;
  grid.innerHTML = cars.map((car, index) => {
    const photos = photosFor(car);
    const picture = photos.find((p) => p.isPrimary) || photos[0];
    return `<button type="button" class="card" data-row="${index}">
      ${picture ? `<img src="${escapeHtml(photoUrl(picture.url))}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : `<span class="noimg">${carIcon}</span>`}
      <span class="body"><span class="card-price"><strong>${escapeHtml(title(car))}</strong>
      <span class="badge ${validStatus.has(car.status) ? car.status : ''}">${escapeHtml(statusLabel(car.status))}</span></span>
      <span class="price">${money(car.price)}</span><span class="meta">${escapeHtml(car.color)} · ${number.format(Number(car.mileage))} mi · ${escapeHtml(car.fuelType)} · ${escapeHtml(car.transmission)}</span></span></button>`;
  }).join('');
  grid.querySelectorAll('.card').forEach((card) => {
    card.onclick = () => openDetail(cars[Number(card.dataset.row)].id);
  });
}

function invalidateList() {
  requestVersion += 1;
  listRequest?.abort();
}

async function loadCars(nextPage = page) {
  invalidateList();
  const version = requestVersion;
  listRequest = new AbortController();
  page = Math.max(1, nextPage);
  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), sort: $('#fSort').value });
  for (const [id, key] of Object.entries(filters)) {
    const value = $('#' + id).value.trim();
    if (value) params.set(key, value);
  }
  grid.setAttribute('aria-busy', 'true');
  try {
    const data = await api('/cars?' + params, { signal: listRequest.signal });
    if (requestVersion !== version) return;
    if (!Array.isArray(data.data)) throw Error('The inventory service returned an unexpected response.');
    pageCount = Number(data.totalPages) || 0;
    if (page > Math.max(1, pageCount)) return loadCars(Math.max(1, pageCount));
    if (!params.has('make')) setMakes(data.data);
    renderGrid(data.data, Number(data.total) || 0);
  } catch (error) {
    if (error.name === 'AbortError' || requestVersion !== version) return;
    grid.replaceChildren();
    $('#pagination').hidden = true;
    $('#resultText').textContent = 'Inventory unavailable';
    for (const selector of ['#stTotal', '#stAvail', '#stValue']) $(selector).textContent = '—';
    const state = $('#empty');
    state.hidden = false;
    state.textContent = 'Vehicles could not be loaded. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'secondary';
    retry.textContent = 'Try again';
    retry.onclick = () => loadCars();
    state.append(retry);
  } finally {
    if (requestVersion === version) grid.setAttribute('aria-busy', 'false');
  }
}

function timeline(car) {
  const events = [];
  if (!unreadableDate(car.updatedAt) && new Date(car.updatedAt) > new Date(car.createdAt)) events.push(['Vehicle details updated', car.updatedAt]);
  if (!unreadableDate(car.createdAt)) events.push(['Vehicle added to inventory', car.createdAt]);
  if (!events.length) return '';
  return `<section class="timeline" aria-label="Record activity"><h3>Record activity</h3><ol>${events.map(([label, date]) =>
    `<li>${label} <time datetime="${new Date(date).toISOString()}">${new Date(date).toLocaleDateString()}</time></li>`).join('')}</ol></section>`;
}

async function openDetail(id) {
  const version = ++detailVersion;
  try {
    const car = await api(entityPath(id));
    if (detailVersion !== version) return;
    activeDetail = car;
    renderDetail(car);
    show(detailDlg);
  } catch (error) {
    if (detailVersion === version) toast(error.message, true);
  }
}

function renderDetail(car) {
  const photos = photosFor(car).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const editable = !!session?.user;
  const isAdmin = session?.user?.role === 'admin';
  $('#dTitle').textContent = title(car);
  const fields = [
    ['Price', money(car.price)], ['Status', statusLabel(car.status)], ['Color', car.color],
    ['Mileage', number.format(Number(car.mileage)) + ' mi'], ['Fuel', car.fuelType],
    ['Transmission', car.transmission], ['VIN', car.vin],
  ];
  $('#dBody').innerHTML = `
    ${photos.length ? `<img class="gallery-main" id="gMain" referrerpolicy="no-referrer" src="${escapeHtml(photoUrl(photos[0].url))}" alt="${escapeHtml(title(car))}, photo 1" />
      <div class="thumbs">${photos.map((photo, i) => `<button class="gallery-photo" type="button" aria-label="Show photo ${i + 1}" aria-pressed="${i === 0}">
        <img src="${escapeHtml(photoUrl(photo.url))}" alt="" referrerpolicy="no-referrer" /></button>`).join('')}</div>`
      : `<div class="detail-placeholder">${carIcon}</div>`}
    <div class="specs">${fields.map(([label, value]) => `<div><b>${label}</b>${escapeHtml(value)}</div>`).join('')}</div>
    ${car.description ? `<p class="detail-description">${escapeHtml(car.description)}</p>` : ''}
    ${timeline(car)}
    ${editable ? `<div class="actions"><button class="secondary" id="editBtn" type="button">Edit vehicle</button>
      <label class="file-picker">Add photos<input type="file" id="photoInput" aria-label="Add vehicle photos" accept="image/*" multiple /></label>
      ${photos.length ? '<button class="secondary" id="primaryBtn" type="button">Set as cover</button><button class="secondary" id="delPhotoBtn" type="button">Delete shown photo</button>' : ''}
      ${isAdmin ? '<button class="danger" id="deleteBtn" type="button">Delete vehicle</button>' : ''}</div>`
      : '<p class="detail-description">Sign in to edit this vehicle or add photos.</p>'}`;
  let shown = 0;
  const buttons = [...$('#dBody').querySelectorAll('.gallery-photo')];
  buttons.forEach((button, i) => {
    button.onclick = () => {
      shown = i;
      $('#gMain').src = photoUrl(photos[i].url);
      $('#gMain').alt = `${title(car)}, photo ${i + 1}`;
      buttons.forEach((item, index) => item.setAttribute('aria-pressed', String(index === i)));
    };
  });
  if (!editable) return;
  $('#editBtn').onclick = () => { detailDlg.close(); openCarForm(car); };
  const path = entityPath(car.id);
  async function photoAction(url, options, message) {
    try {
      await api(url, options);
      toast(message);
      if (detailDlg.open && activeDetail?.id === car.id) openDetail(car.id);
      loadCars();
    } catch (error) { toast(error.message, true); }
  }
  $('#photoInput').onchange = (event) => {
    const files = [...event.target.files];
    if (!files.length) return;
    if (files.length > 5) { toast('Choose no more than five photos at a time.', true); event.target.value = ''; return; }
    const body = new FormData();
    files.forEach((file) => body.append('files', file));
    photoAction(path + '/photos', { method: 'POST', body }, 'Photos uploaded');
  };
  if (photos.length) {
    const photoPath = () => path + '/photos/' + encodeURIComponent(photos[shown].id);
    $('#primaryBtn').onclick = () => photoAction(photoPath() + '/primary', { method: 'PATCH' }, 'Cover photo updated');
    $('#delPhotoBtn').onclick = () => {
      if (confirm('Delete the currently shown photo?')) photoAction(photoPath(), { method: 'DELETE' }, 'Photo deleted');
    };
  }
  if (isAdmin) $('#deleteBtn').onclick = async () => {
    if (!confirm(`Delete the ${title(car)}? This cannot be undone.`)) return;
    try { await api(path, { method: 'DELETE' }); detailDlg.close(); toast('Vehicle deleted'); loadCars(); }
    catch (error) { toast(error.message, true); }
  };
}

function openCarForm(car) {
  editingId = car?.id || null;
  $('#carDlgTitle').textContent = car ? 'Edit vehicle' : 'Add vehicle';
  const form = $('#carForm');
  form.reset();
  if (car) for (const input of form.elements) if (input.name) input.value = car[input.name] ?? '';
  show(carDlg);
}

$('#carForm').onsubmit = async (event) => {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget));
  for (const key of ['year', 'price', 'mileage']) body[key] = Number(body[key]);
  if (!body.description && !editingId) delete body.description;
  const button = $('#carSaveBtn');
  button.disabled = true;
  try {
    await api(editingId ? entityPath(editingId) : '/cars', { method: editingId ? 'PATCH' : 'POST', body });
    carDlg.close();
    toast(editingId ? 'Vehicle updated' : 'Vehicle added');
    loadCars(editingId ? page : 1);
  } catch (error) { toast(error.message, true); }
  finally { button.disabled = false; }
};

$('#loginForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  try {
    const result = await api('/auth/login', { method: 'POST', body: { email: $('#liEmail').value, password: $('#liPassword').value } });
    session = { accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user };
    setStorage('cms_session', JSON.stringify(session));
    form.reset();
    loginDlg.close();
    renderUser();
    toast('Signed in');
  } catch (error) { toast(error.message, true); }
  finally { button.disabled = false; }
};
document.querySelectorAll('[data-demo]').forEach((button) => {
  button.onclick = () => { [$('#liEmail').value, $('#liPassword').value] = button.dataset.demo.split('|'); };
});

for (const id of [...Object.keys(filters), 'fSort']) {
  $('#' + id).addEventListener(id === 'q' || id === 'fMaxPrice' ? 'input' : 'change', () => {
    clearTimeout(debounce);
    invalidateList();
    debounce = setTimeout(() => loadCars(1), id === 'q' || id === 'fMaxPrice' ? 250 : 0);
  });
}
$('#clearBtn').onclick = () => {
  clearTimeout(debounce);
  for (const id of Object.keys(filters)) $('#' + id).value = '';
  $('#fSort').value = '-createdAt';
  loadCars(1);
};
$('#prevPage').onclick = () => loadCars(page - 1);
$('#nextPage').onclick = () => loadCars(page + 1);
$('#addBtn').onclick = () => openCarForm(null);
$('#closeDetail').onclick = () => detailDlg.close();
$('#closeCar').onclick = () => carDlg.close();
$('#closeLogin').onclick = () => loginDlg.close();
detailDlg.addEventListener('close', () => { detailVersion += 1; activeDetail = null; });

renderUser();
checkHealth();
loadCars();
