# AhmedSY

AhmedSY turns a Garmin or Strava run, or a FIT, GPX or TCX recording, into a silent 3D route video. It is an independent web app. The Zürich and St. Moritz samples use illustrative tracks and times over real Swiss aerial photographs. Imported runs use satellite photography over a 3D terrain model. The Drone camera combines aerial photographs with 3D buildings along the route.

## Quick start

Use Node.js 24 or newer with npm and Python 3. From the repository root run

```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1 --directory public
```

Open [the local preview](http://127.0.0.1:8080) to try the St. Moritz sample and import a FIT, GPX or TCX file. Choose **Camera → Drone → Low** for the closest view. Use **Export video** to create a clip. The static preview supports file imports. Account connections need the authenticated API described under [Connected deployment](#connected-deployment).

The tests build the client and worker and exercise simulated Garmin, Strava and MapTiler connections with a temporary database. No personal accounts or API keys are needed to run them.

## On iPhone

Open the hosted app in Safari with the owner account. From Share, select Add to Home Screen. Turn on Open as Web App if shown, then tap Add. This requires no Apple developer profile. The site must remain available. You may need to sign in again.

1. For Garmin, follow the setup below, then tap **My runs**. For Strava, select **Connect Strava** or **Import run → My Strava runs**. When Garmin is linked, use **My runs → Strava or file → My Strava runs**. For manual import, on the Strava website, open an activity, choose the three-dot menu, then Export GPX. Save the file to Files. A TCX file with GPS positions also works.
2. Choose a GPS run. Tap Play, drag to orbit, pinch to zoom, or tap the camera for a different view. Tapping the compass resets framing.
3. In settings, edit the title, units or trim distance. Review the visible route. Start and finish trimming does not mask other visits to those locations.
4. Tap **Export → Video** and choose a shape, length and resolution. Full HD is the default. Choose HD if the device struggles to render. Stay in the app. In the share sheet choose Save Video or download the file.

## Google Earth

Choose **Export → Google Earth**. Trim first if you want to hide the start and finish. The KML file contains the visible GPS route and viewing directions. It leaves out health data, timestamps and account details. No Google API key or billing setup is needed.

- **iPhone route**. Save the KML to Files. In Google Earth, choose **Local → New → Local KML editor → Open KML/Z from device**. Open the file and tap **3D** to explore.
- **Desktop tour**. Choose a camera height and save the tour. Open it in Google Earth Pro, enable **3D Buildings** and double-click **Fly the run**. The camera descends, follows the run for one minute and pulls back.

Google Earth loads its own imagery. [Photorealistic 3D coverage](https://developers.google.com/maps/documentation/javascript/3d/coverage) varies by location. AhmedSY videos use the app’s own renderer.

## Drone camera

Open the camera menu and choose **Drone → Low, Mid or High → Play from start**. Low is the default and follows roughly 55 m above the route marker on flat terrain with detailed imagery. The camera lifts over hills. The app remembers your height on this device. Pinch to fine-tune the framing. The selected height also applies to exported clips. Low requests finer tiles and can use more of your map allowance. The camera descends behind the moving route marker, follows the direction of travel and pulls out for the finish. Select **60 s** for gentler turns. The compass resets the camera.

### 3D buildings and trees

**3D relief** places trees in mapped woods and selected green spaces near the route. The app reuses the building map tiles and avoids roads, buildings, water and the route where possible. Individual trees are modeled. Their positions, shapes and heights are estimates. Try the St. Moritz loop for woodland.

Choose **Camera → Drone → Low → 3D relief**. When the camera descends, mapped footprints rise from the terrain. Aerial imagery covers the roofs. The app renders walls, window details and some pitched roofs, and keeps the route line behind buildings. Choose **Flat** to compare. The same choice applies to video export. On the sample screen, tap **Try Zürich city run** to see the effect in a dense neighborhood.

OpenStreetMap coverage varies. Heights come from mapped heights or floor counts where available. Missing or default heights are estimated from footprint size. Façades and roof shapes are illustrative. On slopes or where imagery dates and building outlines differ, there can be alignment errors. The app limits detailed geometry to the route corridor to manage memory. If building tiles fail, the map retains the available terrain and photography.

## Connect MapTiler

Select **Camera → Connect MapTiler → Open MapTiler keys**. Create a browser API key restricted to the domain displayed in AhmedSY. Paste it in AhmedSY and select Connect MapTiler. The app tests a satellite tile and saves the key encrypted for your signed-in account. The signed-in browser receives the domain-restricted key to load images directly. Keep provider credentials, tokens and private recordings out of Git. To remove it, choose **Camera → Manage MapTiler → Disconnect MapTiler**. Revoke the key on MapTiler to disable it elsewhere.

Satellite detail varies with location. Without MapTiler, the camera keeps a wider view using Sentinel imagery. With MapTiler enabled the app requests a detailed map and a moving window of closer tiles for Drone. Tile requests count towards your [plan](https://www.maptiler.com/cloud/pricing/). Check [video permissions](https://www.maptiler.com/terms/cloud/) before publishing. The sample uses swisstopo imagery. Full HD describes the size of the saved video, independent of source image resolution.

## Connect Garmin

In AhmedSY, select **Sign in with Garmin** on the welcome screen or the map. Garmin handles the password on its own sign-in page. Return to AhmedSY with your Personal API Key. If you already have a key, select **I already have a key**. In [Garmin Connect](https://connect.garmin.com/app/settings/personalApiToken), sign in with the account used by your watch. Select Create Key, review the terms and choose the expiry. A one-year key minimizes renewals. Copy the key when it appears. If you already use a key, use your saved copy. Revoking a key affects every app using it.

Paste the key only in the private AhmedSY connection screen and tap Connect Garmin. The server validates access by listing runs, then keeps the key and token encrypted. The app requests only the activity list and the selected activity file. Do not share the personal key. It can grant access to health data beyond runs.

After syncing the watch, tap **My runs** to see recent runs, or **Refresh** to update the list. Garmin is queried on demand. Select a run to load its FIT recording into memory. The replay uses GPS samples, watch timer, distance and average heart rate when available. Indoor runs without GPS do not produce maps. From Connection settings you can replace an expired key or disconnect. Disconnecting removes the stored credentials from AhmedSY. Revoke the key in Garmin Connect to invalidate it everywhere.

## Connect Strava

Open Import run → My Strava runs. Use [Strava API settings](https://www.strava.com/settings/api) to register AhmedSY. Strava requires a subscription for new API applications. Leave any existing app used elsewhere unchanged. Copy the Website and Authorization Callback Domain shown in setup. Use the included public/icon.png for the app image if requested. Enter the Client ID and Client Secret directly in the private app. Never post them in a chat. Continue to Strava and grant activity read access. Only include private activities if you want access to hidden map areas too.

On subsequent visits, choose My Strava runs. Refresh checks for new activities. Connection settings lets you disconnect and remove stored details. This is on-demand import, without background tracking.

## Privacy and accuracy

GPS files are read in memory. Reimport after reloading. The server keeps encrypted API credentials and tokens for the signed-in user. It forwards Strava activity data on demand without saving tracks. Full Strava runs use reported distance, moving time and average heart rate if available. The replay and MP4 finish with pace, distance, time and average heart rate. Files and trimmed runs use recorded GPS samples and an average of available heart rate readings. Map requests disclose the approximate area and IP address to OpenFreeMap, EOX, AWS, swisstopo for the sample and MapTiler when connected. The video shows route locations and can include heart rate. Do not assume a Strava privacy zone is preserved.

Distance follows GPS points, including straight connections across gaps. Elapsed time includes stops. The camera travels by distance. The preview shows overall figures. Exports show progress, elapsed time and altitude when available. Elevation gain uses a 2 m threshold to suppress noise. Terrain follows a sampled elevation grid. Missing height or timestamp data may leave some metrics blank.

## Connected deployment

1. Run `npm run build`. The generated worker at `dist/server/index.js` includes the client assets.
2. Place the worker behind an authenticated HTTPS gateway. It must strip any incoming `oai-authenticated-user-id` header and inject its own verified unique identity for every request. Prevent direct access to the worker. Keep the site private until authentication is configured.
3. Bind a D1 database as `DB`. Apply the three SQL migrations under `drizzle/` in order.
4. Use the host’s secret manager to set `GARMIN_VAULT_KEY` and `STRAVA_VAULT_KEY` independently. Each must contain 32 cryptographically random bytes encoded as base64. Keep both stable across deployments. MapTiler storage uses the Garmin vault key with separate authenticated data.
5. Use your own domain for the Strava callback and for the MapTiler origin restriction. Connect your accounts inside the app. Never commit API keys, provider tokens, recordings or database exports.

The repository includes code and sample assets. Each deployment needs its own hosting configuration, authenticated gateway and account credentials.

The app uses WebGL 2, WebCodecs or MediaRecorder. Recent Safari or Chrome is recommended. Browsers without MP4 encoding may offer WebM. For best results keep the tab visible and close other graphics-intensive apps.

## Credits

Woodland, park and building data via [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://openmaptiles.org/) and © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Detailed satellite imagery and logo © [MapTiler](https://www.maptiler.com/copyright/). Sample route coordinates adapted from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL. Sample aerial photographs [© swisstopo](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices). Imported route maps use [EOxCloudless](https://cloudless.eox.at/) by EOX IT Services GmbH, containing modified Copernicus Sentinel data 2016 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Color adjusted and mapped onto elevation data. Elevation from [Mapzen Terrain Tiles and contributors](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) via AWS, including EU-DEM, USGS and other regional sources. See public/licenses.txt for third party software and fonts.
