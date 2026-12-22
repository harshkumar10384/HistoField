# Measurement notes

[Implementation review](AUDIT.md) · [Source](analysis.js) · [Test fixtures](test.mjs)

All numerical thresholds below are explicit engineering defaults for a study tool. They have not been calibrated against expert annotations. They should be tested and adjusted on independent data before any claims about performance.

## Sampling and focus

The app retains an aspect-preserving preview up to 3,072 pixels on the longer side. Source coordinates refer to the browser-decoded image before this resize. A square viewport of side `min(width, height) / digitalCrop` is drawn at 576 × 576. The analysis grid is 256 × 256 and the region of interest is the circle of radius 0.425 times the grid width. Geometry uses source coordinates even when the preview is resampled. Digital enlargement cannot restore missing detail.

- Luma uses 0.2126 R + 0.7152 G + 0.0722 B on an 8-bit scale. The relative focus score is the variance of a four-neighbour discrete Laplacian. Compare only repeated views of the same field with the same settings.
- Repeated stills use the full central square of equally sized images. Live mode requests video only and samples successive preview frames about 220 ms apart. Frame change is the mean absolute difference between consecutive sampled luminances. It is an aid to keeping the phone steady. Focus ranking uses the largest eligible score. If all fail the initial quality screen, no winner is recommended. The active crop is checked separately.
- Automatic marking and reference comparison stop for contrast SD below 6, mean luma below 22 or above 246, over 30% near-black pixels (≤8), over 82% near-white pixels (≥247), focus below 3 or fewer than 96 original pixels across the crop. A second contrast check applies to the texture baseline. Manual inspection is still available.
- Review warnings include quadrant mean spread above 42, moderate clipping, focus below 25 and crops narrower than 256 original pixels. Blank glass, unevenly distributed tissue and genuine pale structures can cause these flags.

## Colour and local structure

Neutral correction samples a 7 × 7 patch in the uncorrected viewport. The minimum channel average must be at least 155 and the range at most 50. Each channel is scaled to the largest patch mean. This compensates for a mild cast only if the selected glass is truly neutral. It can clip highlights. The source remains unchanged.

For H&E, approximate optical density per channel is `ln(256 / (1 + value))`. The code fits two nonnegative coefficients by least squares with nominal RGB directions H = (0.650, 0.704, 0.285) and E = (0.072, 0.990, 0.105). The display uses a saturating transform. This separates approximate appearance on a phone image. It cannot quantify molecular concentrations. The four colour bars are a separate set of mutually exclusive display thresholds. Neither the tint overlay nor annotations are passed back to the matcher.

Local texture uses 16 luminance levels. Entropy is in bits. Co-occurrence contrast averages squared level differences over adjacent pairs in four directions. Homogeneity averages `1 / (1 + difference²)`. Edge coherence comes from the first-derivative structure tensor. The line direction is perpendicular to the dominant gradient and is withheld below 0.12 coherence.

## Reviewing candidate regions

The H&E detector weights the estimated H signal by a blue-violet colour gate. Film mode uses a violet colour difference instead. Other preparations use manual points only. A smoothed signal is split with Otsu’s between-class variance criterion. When the first split includes more than 22% of the sampled circle, a second split inside the foreground helps separate tissue from high-signal regions. The slider offsets this cut and bounds it to 30–245.

The detector groups eight-connected pixels, excluding components touching the sampled boundary, below the selected area, above 12% of the circle or with aspect ratio over 6. Only the first 500 eligible regions are retained in scan order. A truncated field should be reframed before interpretation. Connected patches are not necessarily nuclei. The initial count can miss touching cells or include red cell debris and other non-nuclear material.

Cyan circles represent equivalent area at the region centroid. Yellow crosses are manually added points. Size and aspect summaries exclude manual points. Median nearest-neighbour spacing and density use all remaining marks. Density divides by the entire sampled circle, including gaps and glass. There is no correction for unobserved neighbours outside the circle.

## Scale, geometry and brightness

A ruler interval of known length divided by its length in decoded source pixels gives µm per source pixel. A measurement in the display grid uses the current viewport side divided by the grid width. Area uses the square of this factor. No estimate of depth or thickness is attempted.

Closed traces need 4–100 ordered points. The code checks intersections, near-duplicate adjacent points and boundary containment. Polygon area moments give the centroid, principal axis, eccentricity and equivalent-ellipse aspect ratio. The angle is clockwise in image coordinates and withheld for nearly round shapes. Solidity is area divided by convex hull area. Circularity is 4πA/P². Relative span divides the largest vertex separation by the diameter of a circle with the same area.

N:C is nuclear area divided by cell area minus nuclear area, with the subtraction done first. Nuclear offset is the distance between centroids. Brightness values use sampled pixel centres inside the traces. Traces with an equivalent cell diameter under 12 source pixels or fewer than eight sampled pixels in a required region do not produce the relevant brightness statistic. The nuclear brightness SD describes variation in image intensity only.

For a near-round film outline with no nuclear trace, circularity ≥0.78 and aspect ≤1.3, the centre–rim value compares mean luma inside 25% of the equivalent radius with that in the 60–85% annulus. A positive value describes a brighter centre. The user must establish that the profile is a suitable face-on red cell. No haemoglobin concentration or disease is inferred.

## Reference comparison

A bank holds six temporary reference thumbnails and features. Matching requires the same preparation, objective selection and balance mode. Calibrated widths must be within 10% of each other. Uncalibrated pairs instead require digital crop factors within 10%. Unknown settings may match other unknown settings, so consistent scale still requires manual review.

Each component is a root-mean-square feature difference.

| Mode | Inputs |
|---|---|
| Texture | Six scale-dependent absolute brightness differences normalised by contrast, plus edge coherence on the original 128 × 128 sampling grid |
| Combined | 50% texture, 25% local structure and 25% colour |
| Combined plus traced shape | 65% combined and 35% shape, requiring a valid trace on every eligible field |

Local structure uses scaled entropy, homogeneity, scaled contrast and coherence. Colour uses the four pixel shares plus mean H and E display signal for H&E. Shape combines circularity, solidity, eccentricity and inverse aspect ratio.

The result is inconclusive when the best distance exceeds 0.28 or the gap is under 10% of the second distance. Combined modes also flag a best colour distance above 0.21, local structure distance above 0.25, or shape distance above 0.23 when applied. A competitor that improves colour distance by more than 0.08 or texture distance by more than 0.12 also flags disagreement. These are heuristics. Similar but unrelated fields can still rank first.

**Identify** uses a separate teaching exercise. Each answer contributes +1 for a compatible cue and −2 for a conflict. Unsure and uninformative cues contribute zero. The first entry needs at least two supporting answers, no conflicts and a unique best score. No image measurements determine that list.

## Background reading

- [Leica Microsystems · Calibrating a microscope for measurements](https://www.leica-microsystems.com/en/science-lab/industrial/microscope-calibration-for-measurements-why-and-how-you-should-do-it)
- [Focus quality assessment in digital pathology](https://pubmed.ncbi.nlm.nih.gov/31150339/) and [Laplacian variance in cytology](https://link.springer.com/article/10.1007/s12022-025-09893-w)
- [Nominal H&E directions and stain separation](https://pmc.ncbi.nlm.nih.gov/articles/PMC4658330/) and [QuPath · Separating stains](https://qupath.readthedocs.io/en/stable/docs/tutorials/separating_stains.html)
- [scikit-image · Texture statistics](https://scikit-image.org/docs/stable/api/skimage.feature.html) and [Region measurements](https://scikit-image.org/docs/stable/auto_examples/segmentation/plot_regionprops.html)
- [MDN · Camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) and [Stopping media tracks](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop)
