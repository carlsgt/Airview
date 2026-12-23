{
  // Settings worth playing with.
  const START = { lat: 25, lng: -85 }; // where the globe faces when it opens
  const SPIN_SPEED = 0.6;              // 1 is one full turn per minute
  const GLOBE_FILL = 0.9;              // share of the screen's short side

  const $ = id => document.getElementById(id);
  const box = $('globe'), status = $('status'), spinButton = $('spin');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let globe, spinning = !calm;

  // Camera height (in globe radii) at which the whole globe fits this screen.
  const homeAltitude = () => {
    const halfView = Math.tan(globe.camera().fov / 2 * Math.PI / 180);
    const angle = Math.atan(GLOBE_FILL * halfView * Math.min(1, innerWidth / innerHeight));
    return 1 / Math.sin(angle) - 1;
  };

  const setSpin = on => {
    spinning = on;
    globe.controls().autoRotate = on;
    spinButton.textContent = on ? 'Pause' : 'Spin';
  };

  const zoom = factor => {
    const altitude = globe.pointOfView().altitude * factor;
    globe.pointOfView({ altitude: Math.min(homeAltitude() * 1.6, Math.max(0.35, altitude)) }, 300);
  };

  const turn = (lat, lng) => {
    const now = globe.pointOfView();
    globe.pointOfView({ lat: Math.max(-85, Math.min(85, now.lat + lat)), lng: now.lng + lng }, 200);
  };

  const reset = () => globe.pointOfView({ ...START, altitude: homeAltitude() }, 800);

  const drawStars = () => {
    const c = $('stars'), g = c.getContext('2d'), scale = Math.min(2, devicePixelRatio);
    c.width = innerWidth * scale;
    c.height = innerHeight * scale;
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const count = innerWidth * innerHeight / 2200;
    for (let i = 0; i < count; i++) {
      g.fillStyle = `rgba(214, 226, 255, ${0.15 + 0.75 * random() ** 3})`;
      g.beginPath();
      g.arc(random() * c.width, random() * c.height, (0.4 + 0.8 * random() ** 4) * scale, 0, 7);
      g.fill();
    }
  };

  const resize = () => {
    drawStars();
    if (!globe) return;
    const zoomLevel = globe.pointOfView().altitude / homeAltitudeNow;
    globe.width(innerWidth).height(innerHeight);
    globe.camera().aspect = innerWidth / innerHeight;
    fitLimits();
    globe.pointOfView({ altitude: homeAltitudeNow * zoomLevel });
  };

  let homeAltitudeNow;
  const fitLimits = () => {
    homeAltitudeNow = homeAltitude();
    const radius = globe.getGlobeRadius(), c = globe.controls();
    c.minDistance = radius * 1.35;
    c.maxDistance = radius * (1 + homeAltitudeNow * 1.6);
  };

  // Download the picture ourselves so the wait can show real progress.
  const loadImage = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const reader = response.body.getReader(), parts = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      bytes += value.length;
      status.textContent = `Loading the globe, ${(bytes / 1e6).toFixed(1)} MB`;
    }
    return URL.createObjectURL(new Blob(parts, { type: 'image/jpeg' }));
  };

  const start = async () => {
    const image = await loadImage('img/earth-blue-marble.jpg');
    globe = new Globe(box, { animateIn: false })
      .width(innerWidth).height(innerHeight)
      .backgroundColor('rgba(0,0,0,0)')
      .globeImageUrl(image)
      .atmosphereColor('#7db4ff')
      .atmosphereAltitude(0.16)
      .onGlobeReady(() => {
        status.hidden = true;
        $('controls').hidden = false;
        startFlights(globe, box);
      });
    globe.lights().forEach(light => { light.intensity *= 1.7; }); // default is a bit dim
    fitLimits();
    globe.pointOfView({ ...START, altitude: homeAltitudeNow });
    globe.controls().autoRotateSpeed = SPIN_SPEED;
    setSpin(spinning);

    spinButton.addEventListener('click', () => setSpin(!spinning));
    $('zoom-in').addEventListener('click', () => zoom(0.7));
    $('zoom-out').addEventListener('click', () => zoom(1 / 0.7));
    $('reset').addEventListener('click', reset);
    box.addEventListener('keydown', e => {
      const action = {
        ArrowLeft: () => turn(0, -12), ArrowRight: () => turn(0, 12),
        ArrowUp: () => turn(10, 0), ArrowDown: () => turn(-10, 0),
        '+': () => zoom(0.7), '=': () => zoom(0.7), '-': () => zoom(1 / 0.7),
      }[e.key];
      if (action) { e.preventDefault(); action(); }
    });
  };

  drawStars();
  addEventListener('resize', resize);
  start().catch(error => {
    console.error(error);
    status.hidden = false;
    status.textContent = 'The globe could not load. Check your connection and reload the page.';
  });
}
