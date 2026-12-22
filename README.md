# HistoField

**When you see a pale circle in a microscope field, whose space is it?** A duct has a lumen shared by epithelial cells. A white adipocyte has a single intracellular lipid compartment. A cross-cut intestinal villus can put a tissue core right where you expected a lumen.

HistoField is a mobile-friendly study tool for moving from individual cells to tissue architecture, organ identity and selected examples of injury. I started it as an MBBS student experimenting with a phone camera at the microscope.

**[Read the 109-entry field guide](PATTERNS.md)** · [Try the app](#try-the-app) · [How the photo lab works](#how-the-photo-lab-works) · [Image credits](CREDITS.md)

| Where are the nuclei? | Which outlines survive? |
|:---:|:---:|
| <img src="renal.jpg" width="290" alt="A glomerular tuft in a capsule, surrounded by proximal and distal tubules"> | <img src="inf.jpg" width="395" alt="Renal cortex with better preserved structures at the upper left and pale tubular outlines on the right"> |
| **Renal cortex** · Find the glomerulus (1) and compare proximal (2) and distal (3) tubules. | **Renal infarct** · Compare the better preserved upper left with the pink tubular shadows on the right. |

Different magnifications and preparations. [Kidney by Uwe Gille, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Histology-kidney.jpg) · [Renal infarction by the Department of Pathology, Calicut Medical College, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Renal_cortical_infarction_showing_coagulative_necrosis_4X.jpg). [All original files and licence links](CREDITS.md).

## Try the app

1. [Download the repository ZIP](https://github.com/harshkumar10384/HistoField/archive/refs/heads/main.zip) or choose **Code → Download ZIP**. Extract it and open **index.html** in a browser. Keep the six JPEGs beside it.
2. In **Slides**, tap a feature to enlarge it, then answer the question. Use the named zoom targets to check the reasoning. **Show explanation** skips a question without scoring it. The two paired exercises compare renal cortex with infarction and adipose tissue with fatty liver.
3. In **Guide**, try “teardrop”, “brush border” or “infarct”. Each entry gives a feature, its location, a possible pitfall and sources. **Compare** puts any two entries side by side.
4. In **Photo lab**, choose **Try a blood film**. The crop centres a round nucleated cell. Choose **Cell**, tap along the outer boundary in order, then choose **Nucleus** and trace it. More points improve a curved outline. Use **Undo point** to correct one mark. If adjacent cells hide the margin, skip the measurement.
5. For a second exercise, try **Drawings** to see how a simple texture comparison behaves on synthetic shapes.

Some browsers isolate local files. If a sample will not open in the lab, choose the JPEG through **Open photo**. To make a one-file offline copy with a recent Node.js installation, run `node build.mjs --bundle` and open `HistoField-0.2.html`. You can also run `python3 -m http.server 8000 --bind 127.0.0.1` in this directory and open [localhost](http://127.0.0.1:8000).

## What the guide covers

| Section | Entries | A useful comparison |
|---|---:|---|
| Stain and preparation | 10 | H&E, lipid extraction, ground and decalcified bone |
| Peripheral blood film | 20 | Pencil cells and teardrops, lymphocytes and basophils |
| Tissue cells | 23 | Fibroblasts, smooth muscle cells, enterocytes and goblet cells |
| Architecture | 26 | Duct, vessel, adipocyte, renal tubule and bowel wall |
| Organs | 20 | Duodenum, jejunum, ileum, colon and appendix |
| Selected pathology | 10 | Preserved renal cortex and coagulative necrosis |

The six photographs are teaching examples at different scales. The [study guide](PATTERNS.md) links to additional teaching slides and references, including Histology Guide, the University of Leeds, ASH Image Bank and WebPath. Atlas references give figure numbers. No textbook scans are included.

## How the photo lab works

Use only permitted teaching material without names, identifiers or slide labels. On supported phones, use **Take photo** at the eyepiece. If a picker opens, use the normal camera app first. JPEG, PNG and WebP files up to 20 MB and at least 128 pixels on both sides are accepted.

- **Crop and colour.** Tap a feature in Centre mode, then adjust the crop. The app downsamples it to 128 × 128 pixels and samples a circle with radius 42.5% of the side. Fixed RGB thresholds group the displayed colours. These are approximate pixel shares. White balance, glare, background and section thickness can change them. They cannot quantify stain uptake or count cells.
- **Manual shape measurements.** Each outline is a polygon with 4–100 ordered points. Circularity is 4π × area / perimeter². Relative span is the longest distance between traced points divided by the diameter of an equal-area circle. A valid nested nuclear outline gives the two-dimensional nuclear area divided by the residual cytoplasmic area. Crossing or touching outlines cannot yield a ratio. No size calibration or automatic segmentation is performed.
- **Texture baseline.** Save two different references in one preparation group. Photograph a third field at the same objective and choose **Compare with references**. The algorithm measures standardised brightness differences over six pixel distances in four directions plus one measure of edge orientation. It ranks these seven-value vectors by Euclidean distance. A nearest neighbour can still be a poor match. Very low contrast blocks comparison. Traces and colour shares never determine the ranking.
- **Privacy.** The browser holds up to six reference thumbnails and signatures in memory. The app does not upload photos or write to browser storage. Reloading clears the session. The device’s camera and photo apps may store or sync a copy independently. External reading links open separate websites.

## Development and checks

The app source, exercise data and guide records live in `index.html`. Edit the JSON blocks named `guideData` and `slideData` there, then rebuild the Markdown files. No package installation is needed.

```sh
node build.mjs
node --test test.mjs
```

The tests check the original texture baseline, colour bins, polygon geometry, search, preparation groups, source references, photo credits and portable packaging. They check software behaviour only.

## Next experiment

Can a student locate the same structure twice under different lighting? Begin with instructor-labelled fields containing a duct, a vessel or an adipocyte. Record the preparation, objective, device, field identifier, visible lining and a reason to mark a field uncertain. Repeat a view after changing one condition. Count disagreements and abstentions separately. Keep all views of each slide together, and split by patient where relevant, before assessing any future model on unseen slides and devices.

**Educational prototype.** The exercises use known labels. Unknown photographs receive descriptive measurements and optional texture comparisons. There is no trained classifier, clinical validation or independent specialist review. Do not use for patient care.

[Report a correction or reproducible issue](https://github.com/harshkumar10384/HistoField/issues) with the entry name, a published reference or steps to reproduce. Leave out patient details, textbook scans and clinical images.

[MIT licence](LICENSE) for original code, teaching text and drawings. The [photographs retain their individual terms](CREDITS.md).
