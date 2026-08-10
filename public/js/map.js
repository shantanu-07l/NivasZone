mapboxgl.accessToken = mapToken;
const map = new mapboxgl.Map({
    container: 'map',
    center: coordinates,
    zoom: 9
});

new mapboxgl.Marker({ color: "#fe375f" })
    .setLngLat(coordinates)
    .setPopup(
        new mapboxgl.Popup({ offset: 25 }).setHTML(`<h4>${listingTitle}</h4><p>Exact location will be provided after booking</p>`)
    )
    .addTo(map);

