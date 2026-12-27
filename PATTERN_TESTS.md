# Automatic field comparison · 0.8.0

Open a permitted teaching photograph in Scan or Photo lab. The photograph is analysed on the device as soon as it opens. The result precedes the optional tile scan. Change the review mode if the preparation was misidentified. The previous guided questions and personal references are still available as Clues and My set. They are separate exercises.

This is a small educational prototype. It cannot diagnose disease, confirm that a tissue is normal, grade a tumour, assess surgical margins or verify individual tissue cells. There is no universal slide classifier here. The organ and cell prompts are inferred from the matched pattern. A low-quality field or unsupported match can be left unresolved. A wrong suggestion may still look convincing.

## Software

1. When a bright circular field is surrounded by darkness, the app compares an inscribed centre square and marks the selected area on **Full photo**. An off-centre or incomplete rim, glare, text and areas of stray light can defeat this step. The optional scanner still uses the entire original photo. For exports, positions in `automatic` are fractions within the selected area. If `automatic.region` is present, convert back to the original by using `region.x + point.x * region.width` and `region.y + point.y * region.height`. Radii use the longer side of the analysed area.
2. A near-square close-up passes through a colour, contrast and centrality check on a 28 × 28 representation. It looks for a central violet profile with a relatively clear outer band. Only eligible images go straight to the cell model. This check can mistake an unsupported cell for a white cell.
3. Otherwise a small convolutional network processes a 127 × 127 representation and a right-angle rotation of the field. Its class scores are combined with distances to a bank of 35 teaching images. The bank describes blood, keratinizing squamous lesions, fatty liver, liver architecture, adipose tissue, renal tubules, intestinal mucosa, glandular tissue and stratified squamous lining. A separate training class covers several other appearances. These scores are uncalibrated.
4. If the field model misses a film and the usual pink-purple colour signal is weak, a second check looks for repeated dark discs. It projects local gradients inwards at several radii, rejects weak arcs and groups non-overlapping centres at the same scale. The display shows up to 32 examples. No cell subtype is inferred from this check. Similar outlines may occur in other specimens. A washed-out or poorly textured field may remain unresolved.
5. Optical density is estimated in RGB with the existing two H&E vectors. The purple and pink percentages are shares of summed nonnegative fitted stain coefficients over selected coloured pixels. They depend on white balance, stain variation, lighting and image processing. They are neither cell percentages nor a measurement of fat or tumour burden. The original picture remains available. Edge percentages describe local gradients on the working image. The edge layer does not trace a surgical margin.
6. A threshold relative to the bright end of the field and connected components give pale spaces. Border contact, area, perimeter, aspect ratio and filling of the bounding rectangle filter them. Up to 45 examples are outlined. Clear lumina, preparation artefacts and normal fat can mimic vacuoles. A second network examines four scales for possible keratin pearls. Local gradients around candidate centres and central colour help rank the whorls. The overlay indicates locations to review. The tool marks candidate locations without delineating their boundaries.
7. Blood films use a separate path. The existing violet-region finder looks for candidate white cells. Up to ten prominent regions go through the existing exposure, colour, size and centring checks before a BloodMNIST model can suggest one of five white cell types. For the automatic comparison a subtype must be suggested in at least three of four quarter turns with no conflicting subtype. Poor crops receive no subtype. The optional tile review and older practice exercise still use their original single-view logic. Region counts and optional study prompts do not enter the student's manual tally.
8. Inputs are decoded from pixels. No filenames, EXIF, typed answers, atlas names or saved labels enter the model. One reference may be the same picture as a built-in demo. Demo matches and repeating a scan are software checks, not independent evidence of accuracy. No new network requests are required for inference. Reference links open separately.

## Data and reproducibility

The JavaScript weights and reduced teaching images are bundled. Running training is optional. To reproduce the experiments in a private data directory, use Python with PyTorch CPU, NumPy, OpenCV, Pillow and Playwright. Keep source images and generated crops out of public submissions.

- Save the annotated [Keratin Pearl OSCC v2 dataset](https://universe.roboflow.com/keratin-pearl/oscc-bacw9/dataset/2) in YOLOv8 format under `oscc/`. The [archive used](https://www.kaggle.com/datasets/whitewolf1809/keratin-pearl) carries CC BY 4.0 in its export metadata. SHA-256 `9b1fb7910be47cd50e900bec8a2a082fcbc91a436f942ee3a441a5544f363df0`. Both label IDs refer to keratin pearls. The training export includes flips and noise. One file per filename prefix was retained after removing the export suffix. The resulting 122 prefixes supply 187 training boxes including bounding rectangles for polygons. Patches were resampled, rotated and colour-perturbed. Background crops came from unmarked locations and the six original teaching fields. An unmarked location is not a verified negative.
- Save [CRC-VAL-HE-7K by Kather et al.](https://doi.org/10.5281/zenodo.1214456) under `crc.zip`. CC BY 4.0. This prototype repurposes part of that collection for training. It uses the first 120 sorted filenames in each of eight classes and excludes BACK. It does not report a validation result for the original CRC task.
- Save the repository archives linked in [FIELD_TESTS.md](FIELD_TESTS.md) as `bccd.zip` and `chula.zip`. Training uses the 205 official BCCD training photographs and the first 200 sorted Chula numeric paths with IDs not divisible by five. No raw BCCD or Chula photos are redistributed. The 35 reduced teaching images are also used in training, with repeated sampling of some classes. Each entry in `tissueBank.js` includes the original title, source, creator and licence. See Automatic comparison at the foot of the app for all credits. Reduced JPEGs retain their respective terms.
- Run `python3 train_patterns.py DATA/oscc`, then `python3 train_fields.py DATA`. Both initialise weights locally and export folded parameters. Run `node build.mjs --bundle`, `node --test test.mjs`, `python3 browser_test.py`, `python3 automatic_test.py` and `python3 pattern_test.py DATA`. Set `CHROME_BIN` if necessary. CPU and browser variations may affect the outputs. To rebuild the reference descriptors from the included photos, run `python3 reference_features.py` before bundling.
- See [SIU's blood cell guide](https://histology.siu.edu/intro/bldcells.htm), [squamous cell carcinoma histology](https://dermnetnz.org/topics/squamous-cell-carcinoma-pathology) and [fatty liver histopathology](https://pmc.ncbi.nlm.nih.gov/articles/PMC4889547/) for background.

## Evaluation scope

The workflow test measures whether an image is treated as a film or a section. It includes all 72 BCCD test photos, 36 Chula photos held out by numeric ID and exact content, 80 CRC patches from the last ten sorted filenames in each selected class, and the 22 OSCC test pictures. Tests use the initial preparation decision on BCCD and Chula and the full automatic result on CRC and OSCC. Earlier versions have also used some of these test splits. These are internal benchmarks. The pearl location check asks whether the first highlighted point falls inside any labelled box. An image with no suggestion contributes no hit. It does not measure the fraction of all individual pearls detected.

### Field tests

| Set | Expected workflow | Correct workflow | Other observations |
|---|---|---:|---|
| BCCD | Blood film | 72 / 72 | Preparation only |
| Chula | Blood film | 36 / 36 | Preparation only |
| CRC | Tissue section | 75 / 80 | One was routed to blood-film review and 4 were withheld |
| OSCC | Tissue section | 21 / 22 | One was routed to blood-film review |

For the 22 labelled OSCC photographs, the app suggested the keratinizing squamous pattern on 17. The leading marked point landed inside a labelled box in 15 of the 22 images. Two suggestions missed the labelled boxes. Five pictures received no squamous pattern suggestion. In the 80 CRC comparison patches the app showed 6 adipose tissue, 15 glandular, one squamous lining, 58 unresolved and no keratinizing SCC or steatosis suggestions. These unrelated tissue patches are a limited comparison group.

The low-texture check withheld 4 of the CRC fields that the earlier router treated as tissue. These are included among the unresolved outcomes. Choosing the correct preparation is a separate task from naming the organ or the abnormality.

### White-cell close-ups

The close-up check was run directly on all 3,421 original test arrays in [BloodMNIST](SCANNING.md). The cell model was trained on the separate training split. The new framing rules used the validation split and the bundled examples during development. This test starts with the 28 × 28 RGB arrays. It does not include file decoding, finding the white cell in a larger field or the whole-field fallback for rejected crops. To repeat, use the two commands at the top of [cell_crop_test.mjs](cell_crop_test.mjs) from the repository directory. The input archive is linked in [SCANNING.md](SCANNING.md). Keep the temporary binary test file out of the source tree or remove it after evaluation.

| Reference class | All crops | Passed the framing check | Subtype shown | Correct subtype |
|---|---:|---:|---:|---:|
| Basophil | 244 | 222 | 177 | 175 |
| Eosinophil | 624 | 592 | 586 | 585 |
| Lymphocyte | 243 | 235 | 215 | 215 |
| Monocyte | 284 | 246 | 182 | 179 |
| Neutrophil | 666 | 643 | 619 | 617 |
| Erythroblast | 311 | 220 | 4 | 0 |
| Immature granulocyte | 579 | 515 | 16 | 0 |
| Platelet | 470 | 4 | 0 | 0 |
| **Total** | **3,421** | **2,677** | **1,799** | **1,771** |

The five supported types account for 2,061 crops. A total of 28 suggestions were wrong, including 20 on unsupported types. One basophil was called an eosinophil and one eosinophil was called a basophil. In 1,622 cases no subtype was shown by the close-up check. The [earlier one-view check](browser-metrics.json) produced 47 wrong suggestions and 1,868 correct ones on these arrays. The new check avoids some errors at the cost of withholding more correct labels. Rotation agreement cannot prove that a label is correct.

### Additional photographs and phone checks

A small development set from Wikimedia Commons exposed failures under unfamiliar lighting. It was used to improve the disc check and to catch mistakes on photographs of entire glass slides. The tests below are an account of those development cases. They are too small and too closely tied to the changes to estimate performance on new images. The browser received JPEGs constrained to 1,400 pixels on the long side, with orientation corrected.

- Of six additional blood micrographs, the disc check routed four to film review. One distant eyepiece view went to tissue review with an unresolved match. The greyscale photograph was withheld. The four film suggestions were based on repeated outlines and did not produce white-cell types. The six sources were [20100313 005313 BasophilGranulocytes.jpg](https://commons.wikimedia.org/wiki/File:20100313_005313_BasophilGranulocytes.jpg), [Band neutrophil.JPG](https://commons.wikimedia.org/wiki/File:Band_neutrophil.JPG), [Blood film of man.jpg](https://commons.wikimedia.org/wiki/File:Blood_film_of_man.jpg), [Blood smear (265 21) Human.jpg](https://commons.wikimedia.org/wiki/File:Blood_smear_%28265_21%29_Human.jpg), [Blood smear.jpg](https://commons.wikimedia.org/wiki/File:Blood_smear.jpg), [Cellules de sang humain au microscope optique.jpg](https://commons.wikimedia.org/wiki/File:Cellules_de_sang_humain_au_microscope_optique.jpg).
- Two photographs of glass slides had previously received irrelevant tissue suggestions. Both now request a closer view. The sources were [Blood film 01.jpg](https://commons.wikimedia.org/wiki/File:Blood_film_01.jpg), [Blutausstrich.jpg](https://commons.wikimedia.org/wiki/File:Blutausstrich.jpg).
- Of seven additional images from the liver steatosis collection, four produced a steatosis suggestion. One gave an adipose tissue suggestion, one had no matching tissue pattern and one was misrouted to film review. The selection includes different powers, stains and a rat field. Some views may be related to training examples. The sources were [1 Steatohep 4 680x512px.tif](https://commons.wikimedia.org/wiki/File:1_Steatohep_4_680x512px.tif), [1 Steatohep 5 680x512px.tif](https://commons.wikimedia.org/wiki/File:1_Steatohep_5_680x512px.tif), [Esteatosis hepática.tif](https://commons.wikimedia.org/wiki/File:Esteatosis_hep%C3%A1tica.tif), [Histopathology of microvesicular steatosis.jpg](https://commons.wikimedia.org/wiki/File:Histopathology_of_microvesicular_steatosis.jpg), [Non-alcoholic fatty liver disease1.jpg](https://commons.wikimedia.org/wiki/File:Non-alcoholic_fatty_liver_disease1.jpg), [Periportal hepatosteatosis low mag.jpg](https://commons.wikimedia.org/wiki/File:Periportal_hepatosteatosis_low_mag.jpg), [Неалкогольна жирова дистрофія печінки щура.jpg](https://commons.wikimedia.org/wiki/File:%D0%9D%D0%B5%D0%B0%D0%BB%D0%BA%D0%BE%D0%B3%D0%BE%D0%BB%D1%8C%D0%BD%D0%B0_%D0%B6%D0%B8%D1%80%D0%BE%D0%B2%D0%B0_%D0%B4%D0%B8%D1%81%D1%82%D1%80%D0%BE%D1%84%D1%96%D1%8F_%D0%BF%D0%B5%D1%87%D1%96%D0%BD%D0%BA%D0%B8_%D1%89%D1%83%D1%80%D0%B0.jpg).

The offline browser test covered anonymous uploads, an eosinophil with a misleading file name, blank and greyscale rejection, a simulated circular eyepiece, manual corrections, stain layers and four screen widths. The five sample buttons are demonstrations. The original full-field scan and the automatic comparison have separate results. Only reviewed labels saved by the student enter the tally.

The Android build checks the development signature, ZIP alignment and equality of the embedded HTML and the portable file. Physical Android installation, camera focus and a real microscope eyepiece still need device testing.

### Limits

The image sources are small and heterogeneous. There is no verified patient-level split. Related fields and augmented copies may be similar. The OSCC test subset has only pictures selected for a labelled feature and cannot establish specificity. No sensitivity or specificity for general use can be inferred for fatty change, organ or tissue-cell recognition, clinical diagnosis, finding white-cell subtypes in full smears or photographs through a phone eyepiece.
