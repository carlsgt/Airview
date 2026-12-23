# Airview

A simple globe with airline flights. A small, personal take on
[God's Eye View](https://github.com/bilawalsidhu/gods-eye-view), written from scratch.

- Drag to turn, pinch or scroll to zoom. The globe stays where you leave it.
- Buttons: zoom out, zoom in, reset.
- The starting view and globe size are at the top of `app.js`.

## Run it

It is plain HTML, CSS and JavaScript with no build step and no keys.
Opening `index.html` directly will not work, because browsers block file loading that way. Serve the folder:

    python3 -m http.server 8000

Then open http://localhost:8000. It can also be hosted as is on GitHub Pages.

When you change `app.js`, `flights.js` or `style.css`, raise the `?v=` number on all three in `index.html`.
Otherwise browsers can mix old and new files for a while after an update.

## Flights

- The Planes box turns the planes on or off.
- The filter shows all flights, intercontinental ones, or ones within a continent. Press a plane for its details.
- Intercontinental means the two airports are on different continents and in different countries,
  so Los Angeles to Honolulu is not intercontinental. Central America and the Caribbean count as North America.
- `.github/workflows/flights.yml` asks to run every 15 minutes, but GitHub really runs it about every 50. It fetches positions from adsb.lol, matches each
  callsign to a published route, and puts the result in `flights.json` on the `flights` branch, which the page reads.
- Between updates the page moves each plane along its last heading and speed, so positions are estimates.
- About one plane in five has no known route. Those are gray and show only under All.
- Receivers are on the ground, so planes far out over the oceans are missing.
- GitHub can pause scheduled jobs in a repository with no activity for 60 days. The Actions tab has a button to resume.

## Credits

- [globe.gl](https://github.com/vasturiano/globe.gl) 2.46.2, MIT license, copied into `vendor/`.
- Earth image: NASA Blue Marble, as packaged with [three-globe](https://github.com/vasturiano/three-globe) 2.45.7.
- Flight positions: [adsb.lol](https://adsb.lol) contributors, under the
  [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). `flights.json` is under the same license.
- Routes: [Virtual Radar Server standing data](https://github.com/vradarserver/standing-data), public domain.
- Airports: [OurAirports](https://ourairports.com/data/), public domain.
