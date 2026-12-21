# HistoField

**Compare microscope fields on a phone.** Practise with three original drawings, or photograph two teaching fields and see which one a new view resembles in texture.

![Three original illustrations of rounded spaces, wavy bands and fine dots](patterns.jpg)

These are geometric drawings. HistoField is an educational prototype. It does not recognise tissues or diseases, and it has no clinical validation.

## Try it in a minute

1. [Save the standalone HTML file](https://github.com/harshkumar10384/HistoField/raw/HEAD/index.html) and open it in a browser. No setup, account or network connection is needed after download.
2. In **Practice**, pick the reference you think looks closest. The answer distinguishes the drawing’s intended pattern from the matcher’s choice.
3. Choose **Next field** to try a different view.

## Try a phone at the microscope

Use only teaching material you have permission to photograph. Keep patient information, labels and identifying marks out of the frame.

1. Choose **My photos**. Centre the eyepiece and use **Take photo** on a supported phone. If a file picker opens instead, take the photo separately and use **Open photo**.
2. Crop out the dark rim. Give the field a visual name such as “wide spaces” and save it as a reference. Add a different texture using the same microscope objective.
3. Photograph another field, select **Compare with references**, and inspect the closest saved example. A nearest neighbour exists even if none of the references are a good match.
4. Repeat the same view with slightly different lighting. Did the closest reference change? Use **Clear session** when finished.

The app accepts JPEG, PNG and WebP files up to 20 MB with both sides at least 128 pixels. It keeps up to six reference thumbnails in memory. It makes no upload requests and does not write to browser storage. Your camera or photo app may separately save or sync images.

## Under the hood

The browser draws a square centre crop at 128 × 128 pixels for analysis. A circular mask excludes the corners. For each of six pixel distances, the matcher measures average absolute brightness change across four directions, divided by the field’s brightness standard deviation. A seventh value measures whether edges share an orientation. It ranks the reference vectors by Euclidean distance.

Very low contrast blocks comparison. Focus, scale, illumination, staining and the camera can still change the ranking. The matcher has no learned weights, disease labels or confidence scores. There are no measured results on real slides yet.

## Reproduce a test

Open the HTML file directly or run a local server in this directory with `python3 -m http.server 8000 --bind 127.0.0.1` and visit [localhost](http://127.0.0.1:8000). To run the automated checks with a recent Node.js installation, use `node --test test.mjs`. No packages are required.

The tests cover synthetic inputs, malformed frames, low contrast, image borders, brightness, rotation and ties. They check software behaviour only.

## What I’m investigating next

- How often does the match change between two photos of the same teaching field when focus, lighting or phone position changes?
- Can a student reliably compare the same field on two different phones?
- Would a small, instructor-reviewed collection of permitted, non-identifying images support a useful **visual pattern** exercise?

Any future training experiment should keep all views of a given slide together, split by patient when relevant, and evaluate on separate phones. A public photo collection is outside the scope of this prototype.

Background reading includes [a multi-device histology study](https://pubmed.ncbi.nlm.nih.gov/38570515/) and [a review of reproducibility in digital pathology](https://pmc.ncbi.nlm.nih.gov/articles/PMC9931349/).

## Contribute

[Open an issue](https://github.com/harshkumar10384/HistoField/issues) with the device, browser, steps, expected result and observed result. Please use the built-in drawings for examples. Keep real slides, patient data and textbook images out of issues and pull requests. For code changes, include a small reproducible test and explain the user-facing change.

[MIT licence](LICENSE) for this project’s code and original drawings. Rights to any images opened by a user stay with their owners.
