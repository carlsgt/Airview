// Draws the planes on their own canvas above the globe. app.js calls this once the globe is up.
function startFlights(globe, box) {
  // Settings worth playing with.
  const URL = 'https://raw.githubusercontent.com/carlsgt/Airview/flights/flights.json';
  const REFRESH = 5 * 60;    // seconds between checks for a newer file
  const STALE = 90 * 60;     // past this age, stop estimating how far planes have flown
  const COLORS = { i: '#ffb52e', w: '#8ed6ff', u: '#b3bccb' };

  const $ = id => document.getElementById(id);
  const canvas = $('planes'), pen = canvas.getContext('2d');
  const filters = $('flights'), on = $('planes-on'), note = $('flight-note'), card = $('flight-card');
  const rad = Math.PI / 180, KNOTS = 1.852 / 3600 / 6371; // knots to globe radii per second
  let planes = [], snapshot = 0, filter = 'all', picked = null, scale = 1;

  // Same axes as globe.gl: y through the north pole.
  const unit = (lat, lng) => {
    const flat = Math.cos(lat * rad);
    return [flat * Math.sin(lng * rad), Math.sin(lat * rad), flat * Math.cos(lng * rad)];
  };
  const heading = (lat, lng, track) => {
    const n = Math.cos(track * rad), e = Math.sin(track * rad);
    const sLat = Math.sin(lat * rad), sLng = Math.sin(lng * rad), cLng = Math.cos(lng * rad);
    return [-n * sLat * sLng + e * cLng, n * Math.cos(lat * rad), -n * sLat * cLng - e * sLng];
  };

  const read = data => {
    const at = data.columns.reduce((all, name, i) => ({ ...all, [name]: i }), {});
    snapshot = data.time;
    planes = data.flights.map(row => {
      const p = Object.fromEntries(Object.entries(at).map(([name, i]) => [name, row[i]]));
      p.start = unit(p.lat, p.lng);
      p.ahead = heading(p.lat, p.lng, p.track);
      p.seen = data.time - p.age;
      p.route = p.from && [data.airports[p.from], data.airports[p.to]];
      p.left = Infinity; // globe radii still to fly
      if (p.route) {
        const end = unit(p.route[1][2], p.route[1][3]);
        p.left = Math.acos(Math.min(1, p.start[0] * end[0] + p.start[1] * end[1] + p.start[2] * end[2]));
      }
      return p;
    });
    if (picked) {
      picked = planes.find(p => p.callsign === picked.callsign) ?? null;
      showCard();
    }
  };

  const age = () => Date.now() / 1000 - snapshot;
  const flown = p => age() > STALE ? 0 : Math.max(0, Date.now() / 1000 - p.seen) * p.speed * KNOTS;
  const shown = p => (filter === 'all' || p.kind === filter) && flown(p) <= p.left;

  const describe = () => {
    const inAir = planes.filter(p => flown(p) <= p.left);
    for (const [id, kind] of [['count-all', null], ['count-i', 'i'], ['count-w', 'w']]) {
      $(id).textContent = inAir.filter(p => !kind || p.kind === kind).length.toLocaleString();
    }
    const when = new Date(snapshot * 1000);
    const clock = when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    note.textContent = age() > STALE
      ? `Out of date: positions are from ${when.toLocaleDateString()} ${clock}.`
      : `As of ${clock}, then estimated. Gray: route not known.`;
  };

  const load = async () => {
    try {
      const response = await fetch(URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`flights: ${response.status}`);
      read(await response.json());
    } catch (error) {
      console.error(error);
      if (!planes.length) note.textContent = 'Flights could not load. Trying again in a few minutes.';
    }
    if (planes.length) describe();
  };

  // One small plane picture per color, pointing up.
  const SPRITE = 64;
  const sprites = Object.fromEntries(Object.entries(COLORS).map(([kind, color]) => {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = SPRITE;
    g.translate(SPRITE / 2, SPRITE / 2);
    g.scale(2.4, 2.4);
    const shape = new Path2D('M0-11C1.3-11 1.8-9 1.8-7V-3L11 3.5V6L1.8 3.2V7.6L4.6 9.8V11.4L0 10.2L-4.6 11.4V9.8L-1.8 7.6V3.2L-11 6V3.5L-1.8-3V-7C-1.8-9-1.3-11 0-11Z');
    g.lineWidth = 2.4;
    g.lineJoin = 'round';
    g.strokeStyle = '#02040c';
    g.stroke(shape);
    g.fillStyle = color;
    g.fill(shape);
    return [kind, c];
  }));

  const resize = () => {
    scale = Math.min(2, devicePixelRatio);
    canvas.width = innerWidth * scale;
    canvas.height = innerHeight * scale;
  };

  const draw = () => {
    requestAnimationFrame(draw);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of planes) p.x = null; // not on screen until drawn
    if (!on.checked) return;

    const camera = globe.camera(), radius = globe.getGlobeRadius();
    camera.updateMatrixWorld();
    const v = camera.matrixWorldInverse.elements, m = camera.projectionMatrix.elements;
    const eye = camera.position, halfW = canvas.width / 2, halfH = canvas.height / 2;
    const project = (x, y, z) => {
      const cx = v[0] * x + v[4] * y + v[8] * z + v[12];
      const cy = v[1] * x + v[5] * y + v[9] * z + v[13];
      const depth = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
      return [halfW + halfW * m[0] * cx / depth, halfH - halfH * m[5] * cy / depth];
    };
    const height = eye.length() / radius - 1;
    const size = Math.min(26, Math.max(9, 24 / height)) * scale;

    for (const p of planes) {
      if (!shown(p)) continue;
      const angle = flown(p), c = Math.cos(angle), s = Math.sin(angle);
      const [a, b] = [p.start, p.ahead];
      const x = a[0] * c + b[0] * s, y = a[1] * c + b[1] * s, z = a[2] * c + b[2] * s;
      if (x * eye.x + y * eye.y + z * eye.z < radius) continue; // behind the horizon
      const [px, py] = project(x * radius, y * radius, z * radius);
      if (px < -size || py < -size || px > canvas.width + size || py > canvas.height + size) continue;
      const step = 0.002, r = radius;
      const [qx, qy] = project((x + (b[0] * c - a[0] * s) * step) * r, (y + (b[1] * c - a[1] * s) * step) * r, (z + (b[2] * c - a[2] * s) * step) * r);
      const turn = Math.atan2(qx - px, py - qy), k = size / SPRITE;
      pen.setTransform(Math.cos(turn) * k, Math.sin(turn) * k, -Math.sin(turn) * k, Math.cos(turn) * k, px, py);
      pen.drawImage(sprites[p.kind], -SPRITE / 2, -SPRITE / 2);
      p.x = px / scale;
      p.y = py / scale;
    }
    if (picked && picked.x != null) {
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.beginPath();
      pen.arc(picked.x, picked.y, size / scale / 2 + 6, 0, 7);
      pen.lineWidth = 2;
      pen.strokeStyle = '#fff';
      pen.stroke();
    }
  };

  const showCard = () => {
    card.hidden = !picked;
    if (!picked) return;
    const p = picked, place = ([city, country]) => `${city}, ${country}`;
    $('flight-name').textContent = p.callsign;
    $('flight-route').textContent = p.route
      ? `${place(p.route[0])} (${p.from}) to ${place(p.route[1])} (${p.to})`
      : 'Route not known';
    $('flight-facts').textContent = `${p.type}, ${p.altitude.toLocaleString()} ft, ${Math.round(p.speed * 1.151)} mph`;
  };
  const pick = plane => { picked = plane; showCard(); };

  const nearest = (x, y, reach) => {
    let best = null;
    for (const p of planes) {
      if (p.x == null) continue;
      const away = Math.hypot(p.x - x, p.y - y);
      if (away < reach) { best = p; reach = away; }
    }
    return best;
  };

  // A press that does not drag the globe picks the closest plane.
  let press = null;
  box.addEventListener('pointerdown', e => { press = e.isPrimary ? [e.clientX, e.clientY] : null; }, true);
  addEventListener('pointerup', e => {
    if (press && e.isPrimary && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 6) {
      pick(e.taken ? null : nearest(e.clientX, e.clientY, e.pointerType === 'mouse' ? 14 : 26));
    }
    press = null;
  }, true);
  box.addEventListener('mousemove', e => {
    box.style.cursor = !e.buttons && nearest(e.clientX, e.clientY, 14) ? 'pointer' : '';
  });
  $('flight-close').addEventListener('click', () => pick(null));
  addEventListener('keydown', e => { if (e.key === 'Escape') pick(null); });
  on.addEventListener('change', () => {
    filters.hidden = !on.checked;
    if (!on.checked) pick(null);
  });
  filters.addEventListener('change', e => {
    filter = e.target.value;
    if (picked && !shown(picked)) pick(null);
  });

  addEventListener('resize', resize);
  resize();
  draw();
  load();
  setInterval(load, REFRESH * 1000);
}
