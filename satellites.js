// Draws satellites and their orbits on their own canvas above the globe.
// app.js calls this once the globe is up, before startFlights.
function startSatellites(globe, box) {
  // Settings worth playing with. The list of satellites is in scripts/build-satellites.mjs.
  const URL = 'https://raw.githubusercontent.com/carlsgt/Airview/satellites/satellites.json';
  const REFRESH = 6 * 3600;  // seconds between checks for a newer file
  const STALE = 7 * 86400;   // past this age, say that positions are drifting
  const COLOR = '#8dffb0';
  const POINTS = 180;        // dots joined up to draw each orbit

  const $ = id => document.getElementById(id);
  const canvas = $('satellites'), pen = canvas.getContext('2d');
  const on = $('satellites-on'), note = $('satellite-note'), card = $('satellite-card');
  const EARTH = 6371; // km
  let satellites = [], updated = 0, picked = null, scale = 1;

  // Position relative to the stars, in km, at a time in milliseconds.
  const locate = (s, time) => satellite.propagate(s.orbit, new Date(time));

  // Same axes as globe.gl, in globe radii: y through the north pole. `spin` is how far the Earth has turned.
  const onGlobe = (position, spin) => {
    const { latitude, longitude, height } = satellite.eciToGeodetic(position, spin);
    const r = 1 + height / EARTH, flat = Math.cos(latitude) * r;
    return [flat * Math.sin(longitude), Math.sin(latitude) * r, flat * Math.cos(longitude)];
  };

  // One full lap, starting at the satellite. It is fixed among the stars while the Earth turns under it.
  const plotLap = (s, now) => {
    const period = 2 * Math.PI / s.orbit.no * 60_000;
    s.lap = [];
    for (let i = 0; i < POINTS; i++) {
      const at = locate(s, now + period * i / POINTS);
      if (at) s.lap.push(at.position);
    }
    s.plotted = now;
  };

  const load = async () => {
    try {
      const response = await fetch(URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`satellites: ${response.status}`);
      const data = await response.json();
      satellites = data.satellites.map(({ name, about, orbit }) =>
        ({ name, about, orbit: satellite.json2satrec(orbit), plotted: 0 }));
      updated = data.time;
      picked = satellites.find(s => s.name === picked?.name) ?? null;
      showCard();
    } catch (error) {
      console.error(error);
    }
    describe();
  };

  // Says something only when there is a problem, to keep the panel short.
  const describe = () => {
    const old = Date.now() / 1000 - updated > STALE;
    note.textContent = !satellites.length ? 'Satellites could not load. Reload the page to try again.'
      : `Satellite orbits are from ${new Date(updated * 1000).toLocaleDateString()}, so positions may be off.`;
    note.hidden = !on.checked || (satellites.length > 0 && !old);
  };

  const resize = () => {
    scale = Math.min(2, devicePixelRatio);
    canvas.width = innerWidth * scale;
    canvas.height = innerHeight * scale;
  };

  // Small satellite: a body with a solar panel on each side.
  const icon = (x, y, size) => {
    pen.save();
    pen.translate(x, y);
    pen.rotate(-Math.PI / 4);
    pen.scale(size / 24, size / 24);
    const shape = new Path2D('M-3-4H3V4H-3ZM-12-3H-5V3H-12ZM5-3H12V3H5ZM-5-.8H5V.8H-5Z');
    pen.lineWidth = 4;
    pen.lineJoin = 'round';
    pen.strokeStyle = '#02040c';
    pen.stroke(shape);
    pen.fillStyle = COLOR;
    pen.fill(shape);
    pen.restore();
  };

  const draw = () => {
    requestAnimationFrame(draw);
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, innerWidth, innerHeight);
    for (const s of satellites) s.x = null;
    if (!on.checked) return;

    const camera = globe.camera(), radius = globe.getGlobeRadius();
    camera.updateMatrixWorld();
    const v = camera.matrixWorldInverse.elements, m = camera.projectionMatrix.elements;
    const eye = [camera.position.x / radius, camera.position.y / radius, camera.position.z / radius];
    const eyeSquared = eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2;

    // Where a point lands on the screen, or null if the Earth hides it or it is behind the viewer.
    const project = p => {
      const dot = p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2];
      const size = p[0] ** 2 + p[1] ** 2 + p[2] ** 2, away = eyeSquared + size - 2 * dot;
      const nearest = (eyeSquared - dot) / away; // how far along the line of sight it passes closest to Earth's center
      if (nearest > 0 && nearest < 1 && eyeSquared - nearest * nearest * away < 1) return null;
      const [x, y, z] = [p[0] * radius, p[1] * radius, p[2] * radius];
      const depth = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
      if (depth <= radius * 0.01) return null;
      const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13];
      return [innerWidth / 2 * (1 + m[0] * cx / depth), innerHeight / 2 * (1 - m[5] * cy / depth)];
    };

    const now = Date.now(), spin = satellite.gstime(new Date(now));
    for (const s of satellites) {
      if (now - s.plotted > 60_000) plotLap(s, now);
      pen.beginPath();
      let joined = false;
      for (let i = 0; i <= s.lap.length && s.lap.length; i++) {
        const at = project(onGlobe(s.lap[i % s.lap.length], spin));
        if (at) pen[joined ? 'lineTo' : 'moveTo'](...at);
        joined = !!at;
      }
      pen.lineWidth = s === picked ? 2.5 : 1.2;
      pen.strokeStyle = s === picked ? '#fff' : COLOR;
      pen.globalAlpha = s === picked ? 0.95 : 0.45;
      pen.stroke();
      pen.globalAlpha = 1;
    }

    pen.font = '700 12px B612, "Helvetica Neue", Arial, sans-serif';
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    for (const s of satellites) {
      const state = locate(s, now);
      const at = state && project(onGlobe(state.position, spin));
      if (!at) continue;
      [s.x, s.y] = at;
      icon(s.x, s.y, s === picked ? 26 : 20);
      pen.lineWidth = 4;
      pen.strokeStyle = '#02040c';
      const fits = s.x + 19 + pen.measureText(s.name).width < innerWidth; // else name it on the left
      pen.textAlign = fits ? 'left' : 'right';
      const nameX = s.x + (fits ? 15 : -15);
      pen.strokeText(s.name, nameX, s.y);
      pen.fillStyle = s === picked ? '#fff' : COLOR;
      pen.fillText(s.name, nameX, s.y);
    }
  };

  const showCard = () => {
    const state = picked && locate(picked, Date.now());
    card.hidden = !state;
    if (!state) return;
    const { height } = satellite.eciToGeodetic(state.position, satellite.gstime(new Date()));
    const { x, y, z } = state.velocity;
    const speed = Math.round(Math.hypot(x, y, z) * 2236.94 / 100) * 100; // km/s to mph
    $('satellite-name').textContent = picked.name;
    $('satellite-about').textContent = picked.about;
    $('satellite-facts').textContent = `${Math.round(height / 1.609344)} miles up, ` +
      `${speed.toLocaleString()} mph, one lap every ${Math.round(2 * Math.PI / picked.orbit.no)} minutes`;
  };
  const pick = s => { picked = s; showCard(); };

  const nearest = (x, y, reach) => {
    let best = null;
    for (const s of satellites) {
      if (s.x == null) continue;
      const away = Math.hypot(s.x - x, s.y - y);
      if (away < reach) { best = s; reach = away; }
    }
    return best;
  };

  // A press that does not drag the globe picks the closest satellite. This listener is added
  // before the one in flights.js, which skips presses marked as taken.
  let press = null;
  box.addEventListener('pointerdown', e => { press = e.isPrimary ? [e.clientX, e.clientY] : null; }, true);
  addEventListener('pointerup', e => {
    if (press && e.isPrimary && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 6) {
      pick(nearest(e.clientX, e.clientY, e.pointerType === 'mouse' ? 14 : 24));
      e.taken = !!picked;
    }
    press = null;
  }, true);
  addEventListener('mousemove', e => { // on the window, so it runs after the one in flights.js
    if (e.target.closest?.('#globe') && !e.buttons && nearest(e.clientX, e.clientY, 14)) box.style.cursor = 'pointer';
  });
  $('satellite-close').addEventListener('click', () => pick(null));
  addEventListener('keydown', e => { if (e.key === 'Escape') pick(null); });
  on.addEventListener('change', () => {
    if (!on.checked) pick(null);
    describe();
  });

  addEventListener('resize', resize);
  resize();
  draw();
  load();
  setInterval(load, REFRESH * 1000);
  setInterval(showCard, 5000);
}
