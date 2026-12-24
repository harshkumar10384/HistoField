# HistoField 0.5 · Scanning and cell comparison

HistoField is a microscopy study tool. Use permitted teaching images without identifiers. A full progress bar describes **the pixels that the software visited**. The app can miss a cell anywhere in the field. Its labels are student observations. Do not use it for diagnosis, patient care or a differential count for clinical reporting.

## A first scan

1. Open **Scan** and keep the example blood film. Tap **Start scan**. Watch the route change direction on each row. The photograph is 2,348 × 1,368 pixels. The 28 cores cover 3,212,064 pixels once.
2. Choose **Violet**. Look at the round nucleus near (1638, 1184) and the lobed profile near (2005, 1097). Check their appearance against **Study guide**. The colours of this photograph differ markedly from the training set. The network should withhold its suggestions here.
3. Choose **RBC shapes**. Ask whether each ring encloses an intact outline. Two overlapping cells or part of a rim can easily resemble a curved profile. Dismiss misleading marks. The **Small marks** list includes many non-cellular signals.
4. Use the tile arrows to inspect unmarked areas. Tap **+ Pin**, then tap a feature. Choose a label, save it and check the count. Correct a label by revisiting the mark or tapping **Undo**.
5. Open **White cell practice** below the scan. The five cells come from the validation set. Example 2 is a neutrophil that this version calls a monocyte. Compare the nuclear contour and cytoplasm. The error is retained deliberately.
6. Export JSON before closing the tab. The scan and the photo lab have separate exports. Only the current scanning workflow is exported.

## Check the gaps by eye

**Visual check** tracks your own review. Choose **Next unchecked**, inspect the enlarged square inside the gold border and use **Check & next**. A narrower crop disables the check until you reset the crop. **Skip tile** leaves a gap to review later. Reopen any checked tile using the tile selector. Tap inside the enlarged tile to pin a location, or use **Pin centre**.

In blood film mode, **RBC map** shows possible centres as small dots. The larger rings include shape prompts. Compare the centre and rim against nearby cells, then save a label or dismiss the point. **Priority map** hides ordinary red-cell dots. The first pass can merge cells, split one profile into several marks, or find no consistent scale. A width in pixels is specific to that photo.

Select **Flag for higher power** on a mark. **Next revisit** cycles through flagged locations, unresolved decisions and pending focus or lighting checks across scanned positions. The stage panel also has a **Revisit** button while a new position is empty. Saving a decision clears an explicit flag. Choosing **Unresolved** retains the location for another look. Linking a photo alone does not resolve it. JSON includes checked tiles, remaining revisit IDs, estimated width and the mark coordinates. It is a record of the session, with no photo import or resume function.

## Working at a microscope

Select **Stage grid** and plan up to 8 rows by 8 columns per session. Choose an objective and preparation, take a photo and scan it. Move the stage manually to the next numbered field. The sequence runs left to right, down one position, then right to left. Keep a little overlap to avoid gaps. **Next gap** finds an unfinished grid position. A dot means an image is loaded and a check means its scan finished.

At 4× or 10×, prioritise finding areas worth a second look. Use **Link a closer photo** to attach a refocused or higher-power view. Centre the original feature under the microscope and choose the objective actually used. Tap the corresponding feature on the linked image. The software cannot verify the match. The linked view stays attached to one mark so saving a new observation replaces its old label. Zooming a crop cannot recover absent detail.

The position count is independent of image coverage. A signature from an 18 × 12 preview checks for repeated images within the stage grid. Slight movement or a change of exposure can defeat this check, and two featureless fields may look alike. The app does not register or stitch views. Review overlaps yourself before counting a cell twice. There is no microscope motor control or optical tracking.

## How the first pass works

| Step | What happens | Important failure modes |
|---|---|---|
| Route | Divide the decoded image into cores up to 384 pixels per side. Each core can read a further 96 pixels on each side. The core containing the centroid owns that mark. | A large cluster can extend beyond the extra context. Colour thresholds can change between tiles. |
| Quality | Compare brightness variation, dark and bright fractions, and Laplacian energy within smaller patches. Queue the weakest suspect patch per affected tile. | Blank glass, a fold, sensor noise or compression can mislead a focus score. Additional poor regions can remain unmarked. |
| Stain | Threshold colour channels, suppress isolated pixels, then group connected pixels with eight-neighbour connectivity. Rank violet regions in blood films and large stain areas in tissue. | A region can contain multiple cells, a fragment, a platelet, precipitate, normal tissue or an annotation. |
| Outlines | Compute the principal axes of each red-region mask. Compare mean cross-axis displacement at the centre with that near each end of the long axis. Flag aspect ≥ 2.55, or aspect ≥ 1.95 with relative bend ≥ 0.09. Apply size and edge filters first. | These are geometric prompts for elongated and curved shapes. No pencil cell or sickle cell detector has been validated. |
| Review | Suppress near-coincident centres within each region type. Separate candidate, quality and human counts. A review label replaces the previous label for that mark. | Overlapping objects may still split or merge. No model identifies Reed–Sternberg cells, lymphoma, anaemia or a disease. An RS-like label is a manual study observation only. |

For films, the scanner estimates the background colour from bright pixels and uses the green channel to separate darker material. It fills small enclosed gaps, estimates a recurring width from approximately round regions and searches for wide interiors within merged patches with a two-pass distance transform. It suppresses nearby centre proposals at 0.66 times the estimated width. If no stable width is available, only outline prompts can appear in the red-cell list. Violet ranking considers this width and the relative area of the stained components. A prominent partial profile remains available for review, with the original crop barred from automatic classification.

A **WBC suggestion** is one comparison for a centred crop. It never adds to your count. A new crop width or a linked photo can change the comparison. An unmarked region cannot be assumed to be normal. The guide and the previous lab remain available for manual study.

## Five white-cell groups and the other three outputs

The training source is [BloodMNIST, 28 pixels](https://zenodo.org/records/10519652/files/bloodmnist.npz?download=1) from [MedMNIST v2](https://doi.org/10.1038/s41597-022-01721-8), Yang and colleagues (2023). The underlying [peripheral blood cell collection](https://doi.org/10.1016/j.dib.2020.105474) is by Acevedo and colleagues (2020). The source contains individual normal cells from one acquisition setting. The released crops and labels use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [dataset metadata and class mapping](https://github.com/MedMNIST/MedMNIST/blob/main/medmnist/info.py).

The small convolutional network uses four 3 × 3 convolution blocks, two max pools, global averaging and eight logits. It retains platelet, immature granulocyte and erythroblast outputs to help withhold unsupported suggestions. The five suggested classes are basophil, eosinophil, lymphocyte, monocyte and neutrophil. The program trains from scratch on the supplied split with flips, coordinate changes and colour variation. It folds batch normalisation into the browser weights. No Python process or online inference is needed in the app.

The official splits contain 11,959 training, 1,712 validation and 3,421 test images. Epoch 24 had the lowest validation cross-entropy. The validation split selected a temperature of 0.80 and a minimum top score of 0.65. Scores are internal ranking values. The interface gives no clinical probability. The model-only check preceded a test on the included, differently stained blood film. It mislabelled both of the gallery's teaching targets. The added input screen checks the mean outer red channel and red minus green against rounded training percentiles, along with centring and contrast. It reduces some obvious errors and may reject useful images. The same public test split was reused to measure the final guard, so the numbers are descriptive. No independent camera validation has occurred.

### Held-out crop results

These figures evaluate the supplied single-cell crops. They exclude the automatic search for candidate locations, stage movement, lens and focus checks on a real device.

| True crop class | Test crops | WBC suggestions shown | Correct |
|---|---:|---:|---:|
| Basophil | 244 | 199 | 195 |
| Eosinophil | 624 | 607 | 605 |
| Lymphocyte | 243 | 219 | 219 |
| Monocyte | 284 | 213 | 209 |
| Neutrophil | 666 | 643 | 640 |
| Erythroblast | 311 | 8 | 0 |
| Immature granulocyte | 579 | 26 | 0 |
| Platelet | 470 | 0 | 0 |
| **Total** | **3,421** | **1,915** | **1,868** |

The guarded JavaScript model withheld 1,506 suggestions. It misclassified 13 of the five target groups and gave 34 inappropriate white-cell suggestions for other categories. It correctly named 1,868 of the 2,061 target-class crops when abstentions count as missed answers. The raw eight-way network chose the right class on 3,233 of 3,421 crops. See [raw results](metrics.json) and [browser inference results](browser-metrics.json).

### Reproduce the build and evaluation

Run the following commands from the repository. The first two need only Node.js. The browser test is optional and uses Python Playwright with Chromium. It opens the portable app offline and exercises real canvas rendering, all six photos, four viewport widths, a manual stage sweep, linked views and exports.

```sh
node build.mjs --bundle
node --test test.mjs
python3 browser_test.py
```

To repeat training, use a separate working copy. Training writes checkpoints and replaces the generated weights and metric files. Download the official archive above, retain the original filename and keep the archive outside the public repository. The run used Python 3.12, NumPy 2.3.5, OpenBLAS with two threads, seed 404 and 24 epochs. The script checks the official archive checksum and disables pickle loading. Hardware and numerical libraries can change the result. The reference regression tests target the shipped weights.

```sh
OPENBLAS_NUM_THREADS=2 python3 train.py ../bloodmnist.npz
node build.mjs --bundle
```

The browser test-set pass uses the JavaScript network in Node. The five included validation crops are the first images of the five categories in the released validation order. Their zero-based indices are 0, 3, 4, 1 and 9 in display order. No textbook scans, patient photos, credentials or full training archive are part of this repository.

## Limits and next validation

The scanner accepts JPEG, PNG or WebP files up to 40 MB, 32 megapixels and 16,000 pixels per dimension, with at least 128 pixels on each side. The existing photo lab can pass a reduced preview and identifies it as such. Linked photos use a preview up to 960 pixels on the long side, with a 32-view limit per workflow. A browser can run out of memory before these limits. The app cannot open native SVS or pyramidal TIFF slides. Work stays in memory. Downloads contain measurements, source coordinates and categorical observations. Retain the original photos separately.

[Full-field tests](FIELD_TESTS.md) report cell-location matches, misses, unmatched proposals and duplicate matches on BCCD and Chula. A future evaluation needs complete annotations with all views from a given slide or person kept together. Optical tests on a Samsung S24 FE and physical iOS devices are still outstanding. The existing checks cannot establish sensitivity for rare biological cells.

Further reading includes [peripheral blood film morphology and artefacts](https://pmc.ncbi.nlm.nih.gov/articles/PMC4415389/) and the [NCI overview of Hodgkin lymphoma diagnosis](https://www.cancer.gov/types/lymphoma/patient/adult-hodgkin-treatment-pdq).
