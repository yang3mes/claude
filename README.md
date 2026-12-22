# Wayline GPS

An iPhone navigation app you can fully restyle, with live location, CarPlay and TestFlight builds. The same screens also run in a desktop browser, which is the quickest way to try changes.

## Install it for free

This puts the iPhone app on your own phone without a paid Apple account. It runs on iOS 15 or later, so it works on an iPhone 6s. CarPlay and TestFlight are not included, because Apple grants neither with a free Apple ID.

1. Put this folder in a GitHub repository, including the hidden `.github` folder.
2. In the repository, open Actions → **Free IPA** → Run workflow.
3. When it finishes, open that run, download **Wayline-ipa** under Artifacts, and unzip it to get `Wayline.ipa`.
4. Connect your iPhone to your PC and sign and install the file with your Apple ID, using a tool such as 3uTools, Sideloadly or AltStore. None of these are made by Apple.
5. On the iPhone, turn on Settings → Privacy & Security → Developer Mode, then trust your Apple ID in Settings → General → VPN & Device Management.

An app signed with a free Apple ID stops opening after 7 days. Sign and install the same file again to renew it; do not delete the app first, or its settings are lost.

## Get it on TestFlight

You do not need a Mac: GitHub builds the app on one of theirs. You do need a paid [Apple Developer Program](https://developer.apple.com/programs/) membership and a free GitHub account.

1. **Name the app.** At [Identifiers](https://developer.apple.com/account/resources/identifiers/list), add an App ID with a bundle ID such as `com.yourname.wayline`.
2. **Create the app record.** In [App Store Connect](https://appstoreconnect.apple.com/apps), choose + → New App → iOS, and pick that bundle ID. The app name must be unique on the App Store.
3. **Create an API key.** App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys. Give it the **Admin** role, because cloud signing needs it. Download the `.p8` file (Apple allows this once) and keep it private.
4. **Put this folder on GitHub** in a private repository with the default branch named `main`. Include the hidden `.github` folder.
5. **Add the settings** in the repository under Settings → Secrets and variables → Actions:

   | Kind | Name | Value |
   |---|---|---|
   | Variable | `BUNDLE_ID` | the bundle ID from step 1 |
   | Secret | `APPLE_TEAM_ID` | Team ID from your Apple Developer membership page |
   | Secret | `ASC_KEY_ID` | Key ID from step 3 |
   | Secret | `ASC_ISSUER_ID` | Issuer ID from step 3 |
   | Secret | `ASC_KEY_P8` | the full text of the `.p8` file |

6. **Build.** Actions → TestFlight → Run workflow. Without the secrets it only checks that the app compiles.
7. **Install.** When Apple finishes processing the build, open TestFlight in App Store Connect, add yourself as an internal tester, then open the TestFlight app on your iPhone.

Every later push to `main` sends a new build. Private repositories use GitHub's included Mac minutes, which are limited.

## Location

The app asks for location when it opens. If it was refused, the location button opens the right page in Settings; if Precise Location is off, it asks for it. Updates continue behind other apps or a locked screen only while a trip is being guided.

## CarPlay

- **Try it now:** Studio → Map → Open CarPlay display, or `http://localhost:5173/?carplay=1`.
- **In the iPhone app:** Apple's CarPlay templates draw the turn card, trip preview, search and buttons; Wayline draws the map. A trip running on the phone moves to the car when you connect.
- **In a real car:** Apple must first [grant your account the CarPlay navigation entitlement](https://developer.apple.com/contact/carplay/). Then enable CarPlay Navigation on your App ID and add the repository variable `CARPLAY` = `true`. Turning it on earlier makes the upload fail.

## Car mode (mounted phone)

For driving with the phone itself as the screen, turn on Studio → Map → **Car mode**. It opens the big-button head-unit layout, works best in landscape, and the app reopens in it every time until you tap the exit button on the map. Spoken turns play through the car over Bluetooth, the same as any phone audio.

## Traffic

Slow stretches of your route turn yellow and heavy ones red; a clear road looks as before. A strip under the turn card says when you will be through it, and the arrival time includes the delay. It refreshes about every 3 minutes.

Live data needs your own key: create one at [developer.tomtom.com](https://developer.tomtom.com), then paste it in Studio → Map → Live traffic. TomTom's free plan covers [20,000 routing requests a month](https://docs.tomtom.com/pricing); each check of one route uses one. The key stays on that device and is never included in exported theme packs. TomTom receives the route while traffic is on.

To see it without a key, press **Traffic** during a simulated drive. That slowdown is made up and labelled "Demo".

## Biking

Choose **Bike** on the route card or in Studio → Map. It uses bike routes and riding times, highlights bike paths, and leaves out car speed limits and car traffic. In CarPlay, use the **Driving / Biking** button.

## Try it on this PC

Double-click `start.bat`, or run `python3 -m http.server 5173` on a Mac and open http://localhost:5173. Tap the search box, choose **Take a demo drive**, then **Simulate**. Use Microsoft Edge for the most natural voices.

## Build on a Mac instead

```
brew install xcodegen
cd ios && export BUNDLE_ID=com.yourname.wayline && xcodegen && open Wayline.xcodeproj
```

In the Simulator, CarPlay is under I/O → External Displays. It needs `CODE_SIGN_ENTITLEMENTS` in `project.yml` set to `Wayline/Wayline.entitlements`.

## Files

| File | Job |
|---|---|
| `js/engine.js` | GPS and simulator, route matching, alerts, rerouting, arrival |
| `js/mapview.js` | Map, 3D camera, vehicle, route drawing |
| `js/mapstyle.js` | The five map styles, bridges in levels |
| `js/fades.js` | Color fades where roads meet |
| `js/lanes.js` | Lane markings |
| `js/signs.js` | Interstate, US and state route signs |
| `js/extras.js` | Stops on the way, share arrival, sunset colors |
| `js/traffic.js` | Live traffic, delays and the demo slowdown |
| `ios/` | The iPhone and CarPlay app |
| `.github/workflows/ipa.yml` | Builds the free, unsigned IPA |
| `.github/workflows/testflight.yml` | Builds and uploads to TestFlight |
| `js/services.js` | Routing, search, speed limits, instruction wording |
| `js/audio.js` | Synthesized sound packs, uploads, voice |
| `js/settings.js` | Presets, saving, profiles, theme packs |
| `js/theme.js` | Colors and fonts applied to the page |
| `js/ui.js`, `js/studio.js` | Driving screen, Customization Studio |
| `js/bridge.js` | CarPlay view and iOS bridge |
| `js/icons.js`, `js/util.js`, `js/main.js` | Artwork, helpers, startup and frame loop |

## Services and limits

Your searches, route points and (while driving without a route) position go to these free community servers: OpenFreeMap (map), OSRM (routes), Photon and Nominatim (search), Valhalla (speed limits), Overpass (lane counts near the car), and TomTom if you add a key (traffic). They are fine for personal use, but not for a public launch; for that, change the addresses at the top of `js/services.js` to your own or paid servers.

- Lane markings appear only where OpenStreetMap records the number of lanes; otherwise only a center line is drawn on two-way roads.
- Without a TomTom key, routes do not include live traffic. Traffic never changes which route is chosen; reported closures are shown but not avoided.
- Navigation keeps the route's own bike directions from OpenStreetMap. Check signs: some paths may be closed or restricted.
- Speed limits come from OpenStreetMap. Where none is recorded, a gray **EST** sign shows a typical value, and it never triggers the alert. Always follow the posted sign.
- Settings are stored in `localStorage`; uploaded images, fonts and sounds go to IndexedDB because they are too large for it.
