# HistoField

HistoField is a phone-friendly, offline microscopy study app. Open a photo to compare a blood film, a white-cell close-up or a tissue section with teaching images. Follow a zigzag scan to review every tile, record observations and return to the same location.

**[Try the app](#try-the-app)** · [109-entry guide](PATTERNS.md) · [Scan and model results](SCANNING.md) · [Previous lab audit](AUDIT.md) · [Methods](METHODS.md) · [Image credits](CREDITS.md)

**0.8.0 · Automatic photo comparison** runs in the browser and in the [Android prototype](#android-prototype). Choose **Open photo** in Scan or Photo lab. The first comparison uses only the image. There is no questionnaire to complete. You can correct the review mode yourself.

- On a blood film, inspect the violet marks. A clear, centred crop can receive a white-cell suggestion. Compare **Basophil** and **Eosinophil** without a microscope.
- For a tissue section, use **Original**, **H**, **E** and **Edges** when available. **Marks** may show a whorl or pale space. Compare **SCC** and **Fatty liver** with their references. H and E percentages estimate relative stain signals. The suggested site and cells are prompts inferred from the matched pattern.
- If the app sees a circular field in a dark frame, **Full photo** shows the square used for comparison. The optional tile scan still covers the original photograph.

**[Automatic comparison results, data and limitations](PATTERN_TESTS.md)**. This is a learning tool. It can misidentify both the preparation and the pattern. It cannot establish a diagnosis, rule out disease or assess a surgical margin.

To review a field, start a zigzag scan, then use **Next unchecked** to inspect every tile by eye. Pin a feature in the enlarged tile and choose **Flag for higher power**. **Next revisit** gathers flags, unresolved observations and pending focus checks across your scanned fields. Only observations you save enter the count.

**[Full-field location tests](FIELD_TESTS.md)** · [Scan walkthrough](SCANNING.md) · [Single-cell model results](browser-metrics.json)

On 72 test photographs, prominent violet marks matched 69 of 71 labelled white-cell locations, with 11 extra marks. The optional **RBC map** matched 3,824 of 4,049 labelled red cells in 114 other images and produced 5,618 unmatched locations. Many images have sparse labels. Check every suggestion. These tests measure location only. For study only.

| Where are the nuclei? | Which outlines survive? |
|:---:|:---:|
| <img src="renal.jpg" width="290" alt="A glomerular tuft in a capsule, surrounded by proximal and distal tubules"> | <img src="inf.jpg" width="395" alt="Renal cortex with better preserved structures at the upper left and pale tubular outlines on the right"> |
| **Renal cortex** · Find the glomerulus (1) and compare proximal (2) and distal (3) tubules. | **Renal infarct** · Compare the better preserved upper left with the pink tubular shadows on the right. |

Different magnifications and preparations. [Kidney by Uwe Gille, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Histology-kidney.jpg) · [Renal infarction by the Department of Pathology, Calicut Medical College, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Renal_cortical_infarction_showing_coagulative_necrosis_4X.jpg). [All original files and licence links](CREDITS.md).

## Try the app

[Download the repository ZIP](https://github.com/harshkumar10384/HistoField/archive/refs/heads/main.zip) and extract it. Open **index.html** with the JavaScript, CSS and image files beside it. If the browser restricts access to local files, use the portable build described below or open an individual photograph through **Open photos**.

Try one of the five sample buttons first. To practise tile review, choose **Blood film**, then **Start scan**. The example blood film takes 28 tiles. Open **Violet** to review the main stained regions. The colours of this example are outside the network’s usual range, so use **Study guide** for comparison. Scroll to **White cell practice** to try five labelled BloodMNIST crops, including an incorrect prediction.

**RBC map** shows possible red-cell centres. Select **RBC shapes** for unusually long or curved outlines. Use **Priority map** to return to the short list. **Visual check** starts at zero even when the scan reaches 100%. Inspect the enlarged tile before tapping **Check & next**. Export JSON before closing the app. It records reviews and coordinates without saving images or restoring the session.

**Stage grid** tracks manually supplied photos. **Link a closer photo** attaches another image to the selected location. The coverage percentage describes one decoded photo. It cannot guarantee that every cell on a physical slide has been found.

Three more experiments require no microscope.

1. **Photo lab → Ruler demo.** Select Ruler and tap the end ticks labelled 0 and 100. Calibrate with 100 µm. Tap opposite edges of the purple circle. A careful measurement should give about 20 µm. Repeat after changing crop and compare. This is a synthetic target.
2. **Photo lab → Liver H&E → Spots.** Compare the colour image with the H and E views. Hide and reveal the candidate rings. Select **Add or remove** to correct obvious mistakes. Try a stricter threshold and see which regions disappear.
3. **Photo lab → Blood film → Measure.** Trace the central cell in order with **Cell**, then its nucleus with **Nucleus**. Use **Clues → White cells on a film** to compare your observations with the guide. If the cell boundary is ambiguous, skip the trace.

## From cells to organs

**Slides** includes six zoomable cases with explanations, directed zoom targets and links to the lab. **Guide** covers 10 entries on preparation, 20 on blood films, 23 on tissue cells, 26 on architecture, 20 on organs and 10 on pathological changes. **Compare** puts any two entries side by side. The original synthetic matching exercise is under **Photo lab → Drawings**.

## How the photo lab works

| Tool | What to do | What to watch for |
|---|---|---|
| Capture | Take a photo, open up to six repeated shots or try **Live focus → Start camera → Best of five**. | Hold the same field at the same scale. Noise and tissue detail can raise the focus score. |
| Inspect | Check the proposed preparation, set the objective if known and inspect channels. | H and E are estimates only for H&E sections. Use neutral correction only on known clear glass. |
| Spots | Review the detected marks, edit them or start empty. Check spacing, equivalent diameter and calibrated density. | One region can contain several nuclei. Debris and platelets can be selected. Density counts marks across the whole ring, including blank space. |
| Measure | Use the ruler or manually outline a cell and one intact nucleus. For a near-round red cell in film mode, leave the nucleus blank to compare centre and rim brightness. | Real lengths need a known interval. The objective label alone cannot give µm. |
| Clues | Describe a clear space, a blood cell, gut architecture or a low-power organ landmark. Follow suggested comparisons. | Suggestions come solely from your answers. Unsure is valid. |
| My set | Save two different reference crops and compare a third. Try the original texture baseline, combined features or the variant with traced shape. | A similar image can show unrelated tissue. The app can report an inconclusive result. |
| Notebook | Choose a set for one slide. Log each field before changing views. Start a new set for the next slide. Export measurements as JSON. | Linked fields are grouped manually. Automatic alignment and reconstruction are outside this version. |

### Calibrate a real field

Photograph a stage micrometer using the intended phone lens, optical setup, resolution and zoom. Set the objective before calibration. Use two well-separated ticks and enter the real separation in µm. Open the tissue photo and choose **Measure → Set a scale in µm → Reuse same setup** only after checking the setup. Reuse is limited to matching image dimensions and a matching known objective within the session. Changing the objective clears the active scale. The lab handles its own digital crop separately.

### Camera and privacy

Use permitted, non-identifying teaching fields only. Keep names and labels out of frame. Use JPEG, PNG or WebP with at least 128 pixels on both sides. Photo lab accepts up to 20 MB per file. Scan accepts up to 40 MB, 32 megapixels and 16,000 pixels per side. Live capture requires supported camera access and permission. If unavailable, use Take photo or Open photos. The camera request excludes audio. The stream stops after a successful capture, on cancellation, when leaving the lab or when the page becomes hidden.

The app makes no upload requests and writes no browser storage. Reload to clear both workspaces. Clear scan and Clear lab reset their own data independently. The optional JSON export excludes image bytes, original filenames, free-text names and EXIF. Keep exports and source photos private. The device’s own camera app may save or sync photos separately. External reference links open other sites.

## Android prototype

On Linux or macOS, install Node.js, Python 3, JDK 21, the Android SDK platform 36 and build tools 36.0.0. Set `ANDROID_HOME` to the SDK directory. Run from the repository root.

```sh
python3 build_android.py
```

The build verifies the signature, alignment and embedded HTML in **HistoField-0.8.0.apk**. The package is `io.github.harshkumar10384.histofield.auto` for Android 9 or later with a current Android System WebView. This prototype uses a distinct Android package so it can coexist with earlier test builds. A local test key is created in `~/.android/histofield-auto.p12`. Set `HISTOFIELD_KEY` to reuse your own private development keystore path. Keep it outside the source tree. Builds signed by a different key require a fresh install. This key is for development only.

**First test on a phone**

1. Turn on airplane mode and open HistoField. The included examples work without camera access.
2. Tap **Phone check → Run twice**. The default film has 28 tiles. Compare the times and save the optional JSON report. Try another example from the menu.
3. Close the check. Use **Start scan**, pause and resume, then open **Visual check**. Flag a location and use **Next revisit** to find it. Run the phone check again to confirm that the flag stays in place.
4. Export the scan before leaving. A report is a record of your observations. It cannot reopen a session. Android can discard background apps.
5. Optionally use **Open photo** with a non-identifying teaching image. **Take photo** opens a camera app. **Photo lab** also offers a live preview on supported devices.

The check compares tile coverage, quality measurements and every automatic mark in the same order, including location and any model output. The short code is a convenience for comparing runs. A match can include identical errors. The included images cannot establish accuracy on new slides or validate phone optics. Timings include image opening, analysis and frame scheduling. The check omits drawing the normal map. Android host PSS, when available, is a snapshot in KiB and excludes the separate WebView renderer. Different devices may decode images differently.

The APK requests camera access only for camera features. It declares no network or storage permissions. Android's file pickers handle imports and exports. Choose a local folder for offline use. Camera captures can remain in private temporary files until the activity is destroyed or next created. External reference links open separately. Clearing an in-app workspace leaves independently saved files intact.

## Build and test

The build and unit tests require only a recent Node.js installation. Run them from the repository root.

```sh
node build.mjs --bundle
node --test test.mjs
```

The build regenerates the guide and photo credits, then produces **HistoField-0.8.0.html** with the scripts, styles and original photos embedded. Send that one file to a phone for offline study. For local development, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8000).

- `index.html` contains the interface, study records, quiz, drawing exercise and original baseline.
- `analysis.js` contains image measurements and comparison rules.
- `lab.js` manages photo input, annotation, observation prompts and export. `lab.css` styles the lab.
- `scanCore.js` plans the route and measures regions. `scanner.js` manages field maps, the stage grid, closer views and export. `scan.css` styles the scanner.
- `patterns.js` and `patternView.js` handle preparation selection, tissue patterns, stain views and the single-cell check. See [reproduction steps](PATTERN_TESTS.md).
- `network.js` and `weights.js` run the cell network locally. See [training and model checks](SCANNING.md) for the optional Python and Node workflow.
- `test.mjs` checks software behaviour on numerical examples and structured data. It does not evaluate clinical accuracy.

[Report a reproducible issue or propose a guide correction](https://github.com/harshkumar10384/HistoField/issues) using an included sample, expected behaviour and observed behaviour. Leave out private photographs and textbook scans.

[Image credits and usage terms](CREDITS.md).
