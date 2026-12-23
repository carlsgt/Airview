# Airview

A simple spinning globe. Part one of a small, personal take on
[God's Eye View](https://github.com/bilawalsidhu/gods-eye-view), written from scratch.

- Drag to turn, pinch or scroll to zoom.
- Buttons: pause or spin, zoom out, zoom in, reset.
- The starting view, spin speed and globe size are at the top of `app.js`.

## Run it

It is plain HTML, CSS and JavaScript with no build step and no keys.
Opening `index.html` directly will not work, because browsers block file loading that way. Serve the folder:

    python3 -m http.server 8000

Then open http://localhost:8000. It can also be hosted as is on GitHub Pages.

## Next

Part two: commercial flight data, with a toggle between domestic and intercontinental flights.

## Credits

- [globe.gl](https://github.com/vasturiano/globe.gl) 2.46.2, MIT license, copied into `vendor/`.
- Earth image: NASA Blue Marble, as packaged with [three-globe](https://github.com/vasturiano/three-globe) 2.45.7.
