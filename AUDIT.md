# HistoField 0.3 · Implementation review

[Reviewed baseline](https://github.com/harshkumar10384/HistoField/tree/411f191036ba11cae2686228d7057d8548fe48a5) · [Run the exercises](README.md#try-the-app) · [Measurement definitions](METHODS.md)

The 0.2 baseline had a six-case gallery, a 109-entry guide, a grayscale texture comparison, four broad display-colour bins and manual tracing. The guide and the matcher were separate. A descriptive guide does not provide labelled training images.

## Changes in this version

| Gap in 0.2 | Implementation in 0.3 | Remaining limitation |
|---|---|---|
| Low contrast was the only automatic quality check. | Local quality warnings, relative focus, exposure extremes, quadrant variation and undersampling checks. Rank repeated stills or select from five live frames. | A sharp fold or camera noise can win. Frame change includes illumination changes. |
| Cropping discarded the long edges before inspection. | Pan within the original aspect ratio. Tap to centre a crop. Inspect all six cases in the lab. | Thin structures may be lost in downsampling. |
| Pink and purple pixel shares mixed stain, lighting and background. | Optional neutral-glass correction, optical density H and E estimates and edge view. Separate film handling. | No scanner profile or learned stain normalisation. |
| A dark pixel could not be linked to its neighbours. | Thresholding, connected regions, equivalent-area rings, manual corrections, spatial summaries and manual-only mode. | Regions are candidate signals. No validated nuclear or cell segmentation. |
| No physical scale. | Two-point calibration and length, area, field scale, spacing and mark density. A built-in target tests the conversion. | Accuracy depends on the actual micrometer, optics and user taps. |
| Limited outline measurements. | Shape moments, eccentricity, solidity, orientation, perimeter, centre offset, nuclear and cytoplasmic brightness and film centre–rim differences. | Boundaries still require a person. A 2D section does not measure 3D cell volume. |
| A closest reference almost always won. | Preparation, objective, balance and crop checks, component distances, three comparison modes and abstention. | Cutoffs are experimental. Distances are not probabilities. |
| Visual descriptions were hard to use alongside a field. | Five observation paths link answers to guide records and close alternatives. | They use the learner’s answers. No automatic tissue labels. |
| One field at a time, no record of work. | Session notebook for grouped low- and high-power views. Export numerical and categorical observations with source coordinates. | No automatic registration, stitching, training pipeline or persistent account. |

## What was checked

Run `node --test test.mjs` to reproduce the numerical and packaging checks. The original 18 checks are retained and extended. New checks cover synthetic signals, focus ordering, edge exclusion, spacing, neutral balance, scale transfer, trace geometry, cue conflicts and label links. The portable build is checked for embedded scripts, styles and byte-identical photographs.

Additional development checks used a simulated interface with a real canvas implementation and the six included JPEGs. A synthetic camera sequence exercised frame selection, cancellation, page hiding and track cleanup. These checks did not exercise a physical phone, the microscope optics, or an independent clinical image set. No accuracy or generalisation result is claimed.

## Reproducible field checks

| Try | Expected behaviour |
|---|---|
| Calibrate the ruler demo at 0 and 100, then measure the purple circle. | Endpoints on opposite edges give approximately 20 µm. This checks the maths only. |
| Load the blood film after the H&E liver example. | H and E controls disappear. A purple speck alone does not become a named cell. |
| Mark two points manually in Spots. Remove one and undo. | The spacing disappears for a single point and returns after undo. |
| Attempt a nuclear trace across the cell edge. | No N:C result until both closed outlines are valid. |
| Select the same objective but change one reference’s preparation. | That reference is excluded from the active comparison. |
| Choose a different objective after scale calibration. | Units return to source pixels. |
| Compare equally close references or answer only one clue. | An inconclusive result invites another observation. |
| Log two views in one set, then export and clear. | The download contains both records without photos. The session empties. |

## Next work, in order

1. **Device and optics checks.** On Android Chrome and iOS Safari, test permission denial, offline import, focus changes, phone orientation and full camera shutdown. Photograph a stage micrometer at several positions and objectives. Calibrate on one interval and evaluate separate held-out intervals. Report absolute and relative error by device and objective.
2. **Annotation quality.** Choose permitted, de-identified teaching fields. Ask two reviewers to independently mark nuclei, non-nuclear stain and ambiguous examples. Compare automatic marks to adjudicated annotations using one-to-one matches at a prespecified physical tolerance. Report precision, recall, false positives and unresolved overlaps by preparation and scale.
3. **Reference retrieval.** Begin with the visually similar duct, vessel and adipocyte groups. Include renal tubules and artefacts as hard alternatives. Freeze settings before evaluation. Compare texture, combined features and traced shape on the same held-out queries. Report correct retrieval, errors, abstentions and coverage. Include queries whose class is absent from the bank.
4. **Model training.** Acquire rights-cleared images with instructor-reviewed labels. Keep every view from a slide together and group by individual when relevant. Reserve unseen slides, devices and sites for evaluation. Prevent neighbouring crops or repeated photographs leaking across groups. A model would need to outperform the baseline on those held-out images.
5. **Only after that**, investigate automatic field registration, organ context and selected educational pathology comparisons. A patient-facing diagnostic claim would require separate clinical and regulatory work.

A standard phone image does not contain calibrated optical time-of-flight, thermal or spectral measurements. This project measures distances inside the image plane with a scale reference. It makes no inference about depth from shutter time or focus alone.
