const API = '/api';
const $ = (s) => document.querySelector(s);
let session = null;
try { session = JSON.parse(localStorage.getItem('cms_session') || 'null'); } catch {}
let cars = [];
let currentCar = null;

function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  setTimeout(() => (t.className = ''), 3200);
}
function money(n) { return '$' + Number(n).toLocaleString('en-US'); }
function primaryPhoto(car) { return (car.photos || []).find(p => p.isPrimary) || (car.photos || [])[0]; }

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (session?.accessToken) headers.Authorization = 'Bearer ' + session.accessToken;
  if (opts.body && typeof opts.body === 'object' && !(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(API + path, { ...opts, headers });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(Array.isArray(data.message) ? data.message.join(', ') : (data.message || res.statusText));
  return data;
}

async function checkHealth() {
  try {
    const h = await api('/health');
    $('#healthDot').className = 'dot up';
    $('#healthText').textContent = h.info?.database?.status === 'up' ? 'API + database online' : 'API online';
  } catch { $('#healthDot').className = 'dot down'; $('#healthText').textContent = 'API offline'; }
}

function renderUser() {
  const box = $('#userBox');
  if (session?.user) {
    box.innerHTML = `<span>${session.user.name} · ${session.user.email}</span><span class="role">${session.user.role}</span><button class="secondary" id="logoutBtn">Sign out</button>`;
    $('#logoutBtn').onclick = logout;
    $('#addBtn').style.display = '';
  } else {
    box.innerHTML = `<span>Browsing as guest — viewing is public</span><button id="loginBtn">Sign in</button>`;
    $('#loginBtn').onclick = () => loginDlg.showModal();
    $('#addBtn').style.display = 'none';
  }
}

async function logout() {
  try { if (session?.refreshToken) await api('/auth/logout', { method: 'POST', body: { refreshToken: session.refreshToken } }); } catch {}
  session = null; localStorage.removeItem('cms_session'); renderUser(); toast('Signed out'); if (currentCar) openDetail(currentCar.id);
}

async function loadCars() {
  const p = new URLSearchParams({ limit: '100' });
  const q = $('#q').value.trim(); if (q) p.set('search', q);
  if ($('#fMake').value) p.set('make', $('#fMake').value);
  if ($('#fStatus').value) p.set('status', $('#fStatus').value);
  if ($('#fFuel').value) p.set('fuelType', $('#fFuel').value);
  if ($('#fMaxPrice').value) p.set('maxPrice', $('#fMaxPrice').value);
  const res = await api('/cars?' + p.toString());
  cars = res.data;
  const makes = [...new Set(cars.map(c => c.make))].sort();
  const sel = $('#fMake'), cur = sel.value;
  sel.innerHTML = '<option value="">All makes</option>' + makes.map(m => `<option ${m === cur ? 'selected' : ''}>${m}</option>`).join('');
  renderGrid();
}

function renderGrid() {
  const grid = $('#grid');
  $('#empty').style.display = cars.length ? 'none' : '';
  $('#stTotal').textContent = cars.length;
  $('#stAvail').textContent = cars.filter(c => c.status === 'available').length;
  $('#stValue').textContent = money(cars.reduce((s, c) => s + Number(c.price), 0));
  grid.innerHTML = cars.map(car => {
    const ph = primaryPhoto(car);
    return `<div class="card" data-id="${car.id}">
      ${ph ? `<img src="${ph.url}" alt="${car.make} ${car.model}" loading="lazy" />` : '<div class="noimg">🚗</div>'}
      <div class="body">
        <h3>${car.year} ${car.make} ${car.model}</h3>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="price">${money(car.price)}</span><span class="badge ${car.status}">${car.status}</span>
        </div>
        <div class="meta">${car.color} · ${Number(car.mileage).toLocaleString()} mi · ${car.fuelType} · ${car.transmission}<br>${(car.photos || []).length} photo(s)</div>
      </div></div>`;
  }).join('');
  grid.querySelectorAll('.card').forEach(el => (el.onclick = () => openDetail(el.dataset.id)));
}

async function openDetail(id) {
  const car = await api('/cars/' + id);
  currentCar = car;
  $('#dTitle').textContent = `${car.year} ${car.make} ${car.model}`;
  const photos = [...(car.photos || [])].sort((a, b) => (b.isPrimary - a.isPrimary));
  const canEdit = !!session;
  const isAdmin = session?.user?.role === 'admin';
  $('#dBody').innerHTML = `
    ${photos.length ? `<img class="gallery-main" id="gMain" src="${photos[0].url}" />
      <div class="thumbs">${photos.map((p, i) => `<img src="${p.url}" data-i="${i}" class="${i === 0 ? 'active' : ''}" />`).join('')}</div>`
      : '<div class="noimg" style="height:200px;display:flex;align-items:center;justify-content:center;font-size:48px;background:var(--panel2);border-radius:10px">🚗</div>'}
    <div class="specs">
      <div><b>Price</b>${money(car.price)}</div><div><b>Status</b>${car.status}</div>
      <div><b>Color</b>${car.color}</div><div><b>Mileage</b>${Number(car.mileage).toLocaleString()} mi</div>
      <div><b>Fuel</b>${car.fuelType}</div><div><b>Transmission</b>${car.transmission}</div>
      <div><b>VIN</b>${car.vin}</div><div><b>Listed</b>${new Date(car.createdAt).toLocaleDateString()}</div>
    </div>
    ${car.description ? `<p style="color:var(--muted);font-size:13.5px">${car.description}</p>` : ''}
    ${canEdit ? `<div class="actions">
        <button class="secondary" id="editBtn">Edit car</button>
        <label style="display:inline-block"><span style="background:var(--panel2);border:1px solid var(--line);border-radius:9px;padding:8px 14px;font-size:13px;cursor:pointer;display:inline-block">📷 Add photos<input type="file" id="photoInput" accept="image/*" multiple hidden /></span></label>
        ${photos.length ? '<button class="secondary" id="primaryBtn">⭐ Set shown photo as cover</button>' : ''}
        ${isAdmin ? '<button class="danger" id="deleteBtn">Delete car</button>' : ''}
      </div>
      ${photos.length ? '<div class="actions"><button class="secondary" id="delPhotoBtn">🗑 Delete shown photo</button></div>' : ''}`
      : '<p style="color:var(--muted);font-size:13px">Sign in to edit this car or add photos. Deleting a car is admin-only.</p>'}
  `;
  let shownIdx = 0;
  const thumbs = $('#dBody').querySelectorAll('.thumbs img');
  thumbs.forEach(img => (img.onclick = () => {
    shownIdx = Number(img.dataset.i);
    $('#gMain').src = photos[shownIdx].url;
    thumbs.forEach(t => t.classList.toggle('active', t === img));
  }));
  if (canEdit) {
    $('#editBtn').onclick = () => { detailDlg.close(); openCarForm(car); };
    $('#photoInput').onchange = async (e) => {
      const fd = new FormData();
      [...e.target.files].slice(0, 5).forEach(f => fd.append('files', f));
      try { await api(`/cars/${car.id}/photos`, { method: 'POST', body: fd }); toast('Photos uploaded'); openDetail(car.id); loadCars(); }
      catch (err) { toast(err.message, true); }
    };
    if (photos.length) {
      $('#primaryBtn').onclick = async () => {
        try { await api(`/cars/${car.id}/photos/${photos[shownIdx].id}/primary`, { method: 'PATCH' }); toast('Cover photo updated'); openDetail(car.id); loadCars(); }
        catch (err) { toast(err.message, true); }
      };
      $('#delPhotoBtn').onclick = async () => {
        try { await api(`/cars/${car.id}/photos/${photos[shownIdx].id}`, { method: 'DELETE' }); toast('Photo deleted'); openDetail(car.id); loadCars(); }
        catch (err) { toast(err.message, true); }
      };
    }
    if (isAdmin) $('#deleteBtn').onclick = async () => {
      if (!confirm(`Delete the ${car.year} ${car.make} ${car.model}? This cannot be undone.`)) return;
      try { await api('/cars/' + car.id, { method: 'DELETE' }); toast('Car deleted'); detailDlg.close(); loadCars(); }
      catch (err) { toast(err.message, true); }
    };
  }
  detailDlg.showModal();
}

let editingId = null;
function openCarForm(car) {
  editingId = car?.id || null;
  $('#carDlgTitle').textContent = car ? 'Edit car' : 'Add car';
  const f = $('#carForm'); f.reset();
  if (car) for (const k of ['make','model','year','color','vin','price','mileage','fuelType','transmission','status','description'])
    if (f.elements[k]) f.elements[k].value = car[k] ?? '';
  carDlg.showModal();
}
$('#carForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = Object.fromEntries(f.entries());
  body.year = Number(body.year); body.price = Number(body.price); body.mileage = Number(body.mileage);
  if (!body.description) delete body.description;
  try {
    if (editingId) await api('/cars/' + editingId, { method: 'PATCH', body });
    else await api('/cars', { method: 'POST', body });
    toast(editingId ? 'Car updated' : 'Car added'); carDlg.close(); loadCars();
  } catch (err) { toast(err.message, true); }
};
$('#addBtn').onclick = () => openCarForm(null);

$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const res = await api('/auth/login', { method: 'POST', body: { email: $('#liEmail').value, password: $('#liPassword').value } });
    session = { accessToken: res.accessToken, refreshToken: res.refreshToken, user: res.user };
    localStorage.setItem('cms_session', JSON.stringify(session));
    loginDlg.close(); renderUser(); toast(`Welcome, ${res.user.name} (${res.user.role})`);
    if (currentCar) openDetail(currentCar.id);
  } catch (err) { toast(err.message, true); }
};
document.querySelectorAll('[data-demo]').forEach(b => (b.onclick = () => {
  const [email, pw] = b.dataset.demo.split('|'); $('#liEmail').value = email; $('#liPassword').value = pw;
}));

let debounce;
for (const id of ['q','fMake','fStatus','fFuel','fMaxPrice'])
  $('#' + id).addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => loadCars().catch(e => toast(e.message, true)), 250); });
$('#clearBtn').onclick = () => { $('#q').value = ''; $('#fMake').value = ''; $('#fStatus').value = ''; $('#fFuel').value = ''; $('#fMaxPrice').value = ''; loadCars(); };

renderUser();
checkHealth();
loadCars().catch(e => toast('Could not load cars: ' + e.message, true));

// Dialog close buttons (external wiring — inline handlers are blocked by CSP)
$('#closeDetail').onclick = () => detailDlg.close();
$('#closeCar').onclick = () => carDlg.close();
$('#closeLogin').onclick = () => loginDlg.close();
