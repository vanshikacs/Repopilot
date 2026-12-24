# Internal synthetic evaluation

One record per variant, seed, cohort, repetition and detector. Times include local bookkeeping and warmup.

Detector | Detected / faulty runs | Misses | False alarms / valid runs | Unresolved | Search worlds | Shrink worlds | Confirmation worlds | Total ms
---|---:|---:|---:|---:|---:|---:|---:|---:
ordinary examples | 108/144 | 36 | 0/72 | 0 | 2928 | 0 | 216 | 533.8
handwritten | 144/144 | 0 | 0/72 | 0 | 2032 | 0 | 576 | 954.7
fast-check | 144/144 | 0 | 0/72 | 0 | 2108 | 1496 | 356 | 1505.7
RepoPilot | 144/144 | 0 | 0/72 | 0 | 2366 | 2250 | 516 | 5092.6
without intervention | 116/144 | 28 | 0/72 | 0 | 2772 | 0 | 232 | 2992.3
without row disorder | 144/144 | 0 | 0/72 | 0 | 2372 | 0 | 512 | 2877.8
without cost | 108/144 | 36 | 0/72 | 0 | 3092 | 0 | 396 | 3350.1

First repetition only. Witness columns sum occurrence counts across confirmed detections.

Detector | Cohort | Registration | Inventory | Tenant | Behaviour | Cost | Original slots | Final slots
---|---|---:|---:|---:|---:|---:|---:|---:
ordinary examples | paired | 3/12 | 12/12 | 12/12 | 18 | 12 | 39 | 39
ordinary examples | search | 3/12 | 12/12 | 12/12 | 18 | 12 | 39 | 39
handwritten | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 155 | 155
handwritten | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 156
fast-check | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 155 | 60
fast-check | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 57
RepoPilot | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 155 | 80
RepoPilot | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 90 | 66
without intervention | paired | 5/12 | 12/12 | 12/12 | 20 | 12 | 128 | 128
without intervention | search | 5/12 | 12/12 | 12/12 | 20 | 12 | 67 | 67
without row disorder | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 156
without row disorder | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 90 | 90
without cost | paired | 9/12 | 9/12 | 9/12 | 27 | 0 | 116 | 116
without cost | search | 9/12 | 9/12 | 9/12 | 27 | 0 | 72 | 72

All repetitions. A confirmed case matched on both fresh confirmation runs. Counts below exclude internal reducer replays.

Detector | Behaviour-only faults | Cost-only faults | Combined faults | Matched confirmation runs on confirmed cases
---|---:|---:|---:|---:
ordinary examples | 60/96 | 36/36 | 12/12 | 216
handwritten | 96/96 | 36/36 | 12/12 | 288
fast-check | 96/96 | 36/36 | 12/12 | 288
RepoPilot | 96/96 | 36/36 | 12/12 | 288
without intervention | 68/96 | 36/36 | 12/12 | 232
without row disorder | 96/96 | 36/36 | 12/12 | 288
without cost | 96/96 | 0/36 | 12/12 | 216
