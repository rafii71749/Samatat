const cfg = window.SAMATAT_CONFIG;
const hasSupabase = cfg && cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes('YOUR-PROJECT-REF');
const sb = hasSupabase ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

let currentUser = null;
let currentMember = null;
let currentCard = null;
let isAdmin = false;
let cropImg = new Image();
cropImg.crossOrigin = 'anonymous';
cropImg.src = '../president.JPEG';

document.getElementById('id-back-address').textContent = cfg.ADDRESS;
document.getElementById('id-back-contact').textContent = cfg.CONTACT;
document.getElementById('id-back-emergency').textContent = cfg.EMERGENCY_NOTE;
document.getElementById('id-back-motto').textContent = cfg.MOTTO;

function showNotice(el, msg, isError = false) {
  el.style.display = 'block';
  el.textContent = msg;
  el.style.background = isError ? '#fee2e2' : '#fef3c7';
  el.style.color = isError ? '#991b1b' : '#92400e';
}

function switchSection(name) {
  document.querySelectorAll('.portal-sec').forEach(s => s.style.display = 'none');
  const target = document.getElementById(`sec-${name}`);
  if (target) target.style.display = 'grid';
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.section === name));
  document.getElementById('sidebar').classList.remove('open');
}

function toggleCardFlip() {
  document.getElementById('id-card-3d').classList.toggle('is-flipped');
}

// Auth tab switching
['login', 'register', 'forgot'].forEach(tab => {
  document.getElementById(`tab-${tab}`).addEventListener('click', () => {
    document.getElementById('login-form').style.display = tab === 'login' ? 'grid' : 'none';
    document.getElementById('register-form').style.display = tab === 'register' ? 'grid' : 'none';
    document.getElementById('forgot-form').style.display = tab === 'forgot' ? 'grid' : 'none';
  });
});

document.getElementById('mobile-nav-toggle').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('open');
});
document.querySelectorAll('.nav-btn[data-section]').forEach(btn => {
  btn.addEventListener('click', () => switchSection(btn.dataset.section));
});

// Registration (always creates Pending membership; never self-approves)
document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const notice = document.getElementById('auth-notice');
  if (!sb) return showNotice(notice, 'Configure SUPABASE_URL and SUPABASE_ANON_KEY in portal/assets/config.js first.', true);
  const fd = new FormData(e.target);
  const email = fd.get('email');
  const password = fd.get('password');

  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fd.get('full_name'),
        phone: fd.get('phone'),
        date_of_birth: fd.get('date_of_birth'),
        requested_member_id: fd.get('requested_member_id') || null,
        unit: fd.get('unit')
      }
    }
  });
  if (error) return showNotice(notice, error.message, true);

  if (data.user) {
    await sb.from('members').insert({
      user_id: data.user.id,
      full_name: fd.get('full_name'),
      email,
      phone: fd.get('phone'),
      date_of_birth: fd.get('date_of_birth'),
      requested_member_id: fd.get('requested_member_id') || null,
      unit: fd.get('unit'),
      status: 'pending',
      designation: 'Member'
    });
  }
  showNotice(notice, 'Account created with status PENDING. An administrator must verify your membership before official ID card access.');
});

// Login
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const notice = document.getElementById('auth-notice');
  if (!sb) return showNotice(notice, 'Configure Supabase credentials in portal/assets/config.js first.', true);
  const fd = new FormData(e.target);
  const { error } = await sb.auth.signInWithPassword({ email: fd.get('email'), password: fd.get('password') });
  if (error) return showNotice(notice, error.message, true);
});

// Forgot password
document.getElementById('forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const notice = document.getElementById('auth-notice');
  if (!sb) return showNotice(notice, 'Configure Supabase credentials first.', true);
  const email = new FormData(e.target).get('email');
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}${window.location.pathname}#reset`
  });
  if (error) return showNotice(notice, error.message, true);
  showNotice(notice, 'Password reset email sent. Check your inbox.');
});

// Logout
document.getElementById('logout-btn').addEventListener('click', async () => {
  if (sb) await sb.auth.signOut();
});

// Portrait crop canvas rendering
function drawPhotoCanvas() {
  const canvas = document.getElementById('id-photo-canvas');
  const ctx = canvas.getContext('2d');
  const zoom = parseFloat(document.getElementById('crop-zoom').value || '1');
  const ox = parseFloat(document.getElementById('crop-x').value || '0');
  const oy = parseFloat(document.getElementById('crop-y').value || '0');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!cropImg.complete || !cropImg.naturalWidth) return;
  const scale = Math.max(canvas.width / cropImg.naturalWidth, canvas.height / cropImg.naturalHeight) * zoom;
  const w = cropImg.naturalWidth * scale;
  const h = cropImg.naturalHeight * scale;
  const x = (canvas.width - w) / 2 + ox;
  const y = (canvas.height - h) / 2 + oy;
  ctx.drawImage(cropImg, x, y, w, h);
}

['crop-zoom', 'crop-x', 'crop-y'].forEach(id => {
  document.getElementById(id).addEventListener('input', drawPhotoCanvas);
});
cropImg.onload = drawPhotoCanvas;

document.getElementById('photo-file-input').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { cropImg.src = reader.result; };
  reader.readAsDataURL(file);
});

// Upload photo to Supabase Storage (private bucket, pending admin approval)
document.getElementById('upload-photo-btn').addEventListener('click', async () => {
  const statusEl = document.getElementById('photo-review-status');
  if (!sb || !currentMember) return;
  const canvas = document.getElementById('id-photo-canvas');
  canvas.toBlob(async (blob) => {
    if (!blob) return;
    const path = `${currentUser.id}/${Date.now()}-portrait.jpg`;
    const { error: upErr } = await sb.storage.from('member-photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (upErr) {
      statusEl.textContent = `Upload failed: ${upErr.message}`;
      return;
    }
    await sb.from('member_photos').insert({
      member_id: currentMember.id,
      storage_path: path,
      crop_meta: {
        zoom: parseFloat(document.getElementById('crop-zoom').value),
        x: parseFloat(document.getElementById('crop-x').value),
        y: parseFloat(document.getElementById('crop-y').value)
      },
      approval_status: 'pending'
    });
    statusEl.textContent = 'Photo uploaded and submitted for administrator review.';
  }, 'image/jpeg', 0.92);
});

// Download CR80 PDF (85.60 x 53.98 mm, Front + Back) — ONLY for approved/active members with active card
document.getElementById('download-pdf-btn').addEventListener('click', async () => {
  const banner = document.getElementById('portal-banner');
  if (!currentMember || currentMember.status !== 'active' || !currentCard || currentCard.status !== 'active') {
    banner.style.display = 'block';
    banner.style.background = '#fee2e2';
    banner.style.color = '#991b1b';
    banner.textContent = 'Official ID card PDF download is locked until your membership and ID card are approved by an administrator.';
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [85.60, 53.98] });

  // Front
  doc.setFillColor(17, 94, 73);
  doc.rect(0, 0, 85.60, 53.98, 'F');
  doc.setDrawColor(244, 196, 48);
  doc.setLineWidth(0.8);
  doc.rect(2, 2, 81.60, 49.98);

  const photoDataUrl = document.getElementById('id-photo-canvas').toDataURL('image/jpeg', 0.95);
  doc.addImage(photoDataUrl, 'JPEG', 5.5, 13, 18.5, 22);

  doc.setTextColor(244, 196, 48);
  doc.setFontSize(9.5);
  doc.text('SAMATAT OPEN SCOUT GROUP', 27, 12);
  doc.setTextColor(255, 253, 245);
  doc.setFontSize(10.5);
  doc.text(currentMember.full_name || '', 27, 19);
  doc.setFontSize(7.5);
  doc.text(`ID: ${currentMember.membership_id || ''}  |  ${currentMember.designation || 'Member'}`, 27, 25);
  doc.text(`Unit: ${(currentMember.unit || '').toUpperCase()}  |  Blood: ${currentMember.blood_group || '—'}`, 27, 30.5);
  doc.text(`Valid Thru: ${currentCard.valid_until || '—'}`, 27, 36);

  // Back
  doc.addPage([85.60, 53.98], 'landscape');
  doc.setFillColor(255, 253, 245);
  doc.rect(0, 0, 85.60, 53.98, 'F');
  doc.setDrawColor(17, 94, 73);
  doc.setLineWidth(0.8);
  doc.rect(2, 2, 81.60, 49.98);
  doc.setTextColor(13, 75, 58);
  doc.setFontSize(9.5);
  doc.text('MEMBERSHIP VERIFICATION', 6, 12);
  doc.setFontSize(7.2);
  doc.text(cfg.ADDRESS, 6, 19);
  doc.text(cfg.CONTACT, 6, 25);
  doc.text(cfg.MOTTO, 6, 46);

  const qrDataUrl = document.getElementById('id-qr-canvas').toDataURL('image/png');
  doc.addImage(qrDataUrl, 'PNG', 58, 12, 22, 22);

  doc.save(`Samatat-ID-${currentMember.membership_id || 'Card'}.pdf`);
});

async function hydratePortal(session) {
  const authView = document.getElementById('auth-view');
  const shell = document.getElementById('portal-shell');
  if (!session) {
    authView.style.display = 'block';
    shell.style.display = 'none';
    return;
  }
  currentUser = session.user;
  authView.style.display = 'none';
  shell.style.display = 'flex';

  const { data: roleRow } = await sb.from('user_roles').select('role').eq('user_id', currentUser.id).maybeSingle();
  isAdmin = roleRow?.role === 'admin';
  document.getElementById('admin-nav-btn').style.display = isAdmin ? 'flex' : 'none';

  const { data: member } = await sb.from('members').select('*').eq('user_id', currentUser.id).maybeSingle();
  currentMember = member;

  if (member) {
    document.getElementById('ov-welcome').textContent = `Welcome, ${member.full_name}`;
    document.getElementById('ov-meta').textContent = `ID: ${member.membership_id || 'Pending'} • Unit: ${member.unit || '—'} • Designation: ${member.designation || 'Member'}`;
    const pill = document.getElementById('ov-status');
    pill.textContent = (member.status || 'pending').toUpperCase();
    pill.className = `badge badge-${member.status || 'pending'}`;

    document.getElementById('pf-name').value = member.full_name || '';
    document.getElementById('pf-dob').value = member.date_of_birth || '';
    document.getElementById('pf-email').value = currentUser.email || '';
    document.getElementById('pf-phone').value = member.phone || '';
    document.getElementById('pf-blood').value = member.blood_group || '';
    document.getElementById('pf-unit').value = member.unit || '';
    document.getElementById('pf-designation').value = member.designation || 'Member';
    document.getElementById('pf-member-id').value = member.membership_id || 'Not Assigned Yet';

    document.getElementById('id-name').textContent = member.full_name;
    document.getElementById('id-number').textContent = member.membership_id || 'PENDING';
    document.getElementById('id-designation').textContent = member.designation || 'Member';
    document.getElementById('id-unit').textContent = (member.unit || '—').toUpperCase();
    document.getElementById('id-dob').textContent = member.date_of_birth || '—';
    document.getElementById('id-blood').textContent = member.blood_group || '—';

    const { data: card } = await sb.from('id_cards').select('*').eq('member_id', member.id).maybeSingle();
    currentCard = card;
    const cardPill = document.getElementById('id-status-pill');
    cardPill.textContent = (card?.status || member.status || 'pending').toUpperCase();
    cardPill.className = `badge badge-${card?.status || member.status || 'pending'}`;
    document.getElementById('id-validity').textContent = card?.valid_until || '—';

    if (card?.qr_token && window.QRCode) {
      QRCode.toCanvas(document.getElementById('id-qr-canvas'), `${cfg.VERIFY_BASE_URL}${encodeURIComponent(card.qr_token)}`, { width: 84 });
    }
  }
  drawPhotoCanvas();
}

if (sb) {
  sb.auth.getSession().then(({ data }) => hydratePortal(data.session));
  sb.auth.onAuthStateChange((_event, session) => hydratePortal(session));
}
