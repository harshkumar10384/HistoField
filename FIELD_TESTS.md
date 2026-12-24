# Can HistoField find a marked cell in a full photograph?

The 0.5 scanner found a location near 69 of 71 labelled white cells across 72 test photographs. It missed two and proposed 11 other prominent locations. The red-cell map missed 225 labelled locations and had thousands of unmatched suggestions. Keep looking between marks and check proposed cells before counting them.

This is a **location test** on two public collections of 640 × 480 photographs. It does not establish white-cell subtype accuracy, reliable red-cell morphology, rare-cell detection or clinical performance. There was no camera, moving microscope stage, or physical slide in this test.

## Results on images set aside before tuning

| Search | Version | Labelled | Proposed | Matched | Missed | Unmatched proposals | Duplicate subset | Fields with a miss |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| White cells, 72 fields | 0.4 | 71 | 174 | 54 (76.1%) | 17 | 120 | 2 | 17 |
| White cells, 72 fields | 0.5 | 71 | 80 | 69 (97.2%) | 2 | 11 | 0 | 2 |
| Red cells, 114 fields | 0.4 internal regions | 4,049 | 6,581 | 2,310 (57.1%) | 1,739 | 4,271 | 62 | 88 |
| Red cells, 114 fields | 0.5 map | 4,049 | 9,442 | 3,824 (94.4%) | 225 | 5,618 | 0 | 55 |

**How to interpret the extra marks.** Some Chula photographs have only a few marked locations despite many visible cells. An extra proposal could be an unlabelled cell, debris, a fragment or a genuine error. Only 3,824 of the 9,442 red-cell proposals matched annotations. Treat each dot as a question. Neither the total nor the match fraction is a usable automated blood count.

As a secondary check, 22 test photographs had at least 70 annotations each. Of 2,130 marks in those fields, 0.5 matched 1,999 with 2,207 proposals. The old masks matched 1,063 with 1,370 proposals. Dense annotation does not guarantee complete annotation. These 22 fields are part of the main results.

**Where the method still struggles.** It found a nearby centre for 109 of 145 marked schistocytes and 187 of 195 marked elliptocytes. Only 25 of those 195 elliptocytes matched an elongated or curved outline prompt. There were 69 shape prompts overall, of which 38 matched any red-cell label. The remaining outlines need manual inspection. Neither pencil cells nor sickle cells have a separate reference category in this test. There is no tissue or Reed–Sternberg cell benchmark here.

## What counts as a match?

- The scanner receives the entire image and uses its ordinary zigzag tile plan. The scoring script alone sees the annotations. Both versions process the same decoded pixels.
- For white cells, count each prominent violet location, regardless of classifier abstention. In 0.4, small marks and clipped stain were outside this group. In 0.5, a sufficiently large partial stain stays in this group for inspection even when its crop is withheld from the classifier. The matching radius is 30% of the shorter side of the reference box, measured from the box centre.
- For red cells, use a fixed 14-pixel radius around each annotated point. The 0.4 comparison uses its internal red-region centroids because the old interface only exposed a subset of shapes. The new comparison uses every map centre, including shape prompts. A hit measures proximity regardless of the cell's annotated type.
- Within each image, maximum-cardinality bipartite matching assigns at most one candidate to each annotation and at most one annotation to each candidate. The duplicate subset counts unmatched candidates that fall within range of an already assigned reference. Duplicates are included in unmatched proposals. The test cannot detect double counting between different photographs.

## Data and separation

[Shenggan’s BCCD dataset](https://github.com/Shenggan/BCCD_Dataset/tree/d272fb14cdff6e473fafeeeba32aba5f560e9e43) supplies white-cell boxes. The official 205 training and 87 validation images were available for development. The 72 official test images were reserved for evaluation. All were retained, including images with no labelled white cells.

[Chula-PIC-Lab’s Chula-RBC-12 dataset](https://github.com/Chula-PIC-Lab/Chula-RBC-12-Dataset/tree/fa130f48135d79bbd69f8e540b533511017d6896) supplies red-cell points. Of 738 photographs, 623 have a matching label file and 621 have nonempty labels. Image numbers divisible by five were assigned to the test group. Exact image duplicates were removed by SHA-256, keeping the first numeric ID and giving development copies precedence. This left 486 development and 114 test images. Missing or empty files were excluded because label completeness is unknown.

The split is by image. Related fields, near-duplicates or images from the same person could occur in both groups. The comparisons use the same image collections as development and have no independent device validation. Results may change with the stain, camera, resolution, focus and JPEG decoder.

Chula dataset reference — Korranat Naruenatthanaset, Thanarat H. Chalidabhongse, Duangdao Palasuwan, Nantheera Anantrasirichai and Attakorn Palasuwan (2021), [Red Blood Cell Segmentation with Overlapping Cell Separation and Classification on Imbalanced Dataset](https://arxiv.org/abs/2012.01321). Both dataset repositories include MIT licence notices. This project publishes code and aggregate results only.

## Reproduce the comparison

Use a trusted local checkout of this project. Put the two pinned source archives outside the repository under a shared directory, with subdirectories named `BCCD_Dataset-master/BCCD` and `Chula-RBC-12-Dataset-main`. The benchmark reads their local images and annotations. The app needs none of these dependencies.

The recorded run used Node.js 24.24.0 and @napi-rs/canvas 0.1.100. The optional final argument is trusted JavaScript from the earlier release.

```sh
npm install --no-save --no-package-lock @napi-rs/canvas@0.1.100
git show c930d75bbbb4088ad7dacd4255517822c8384465:scanCore.js > ../scanCore-04.js
node field_test.mjs ../fields dev ../scanCore-04.js
node field_test.mjs ../fields test ../scanCore-04.js > ../comparison.json
diff -u field-results.json ../comparison.json
```

[Machine-readable results](field-results.json) · [Evaluation code](field_test.mjs) · [Scanner and separate crop-classification results](SCANNING.md)
