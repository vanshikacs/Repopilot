# Internal synthetic evaluation

One record per variant, seed, cohort, repetition and detector. Times include local bookkeeping and warmup.

Detector | Detected / faulty runs | Misses | False alarms / valid runs | Unresolved | Search worlds | Shrink worlds | Confirmation worlds | Total ms
---|---:|---:|---:|---:|---:|---:|---:|---:
ordinary examples | 108/144 | 36 | 0/72 | 0 | 2928 | 0 | 216 | 180.2
handwritten | 144/144 | 0 | 0/72 | 0 | 2040 | 0 | 576 | 263.9
fast-check | 144/144 | 0 | 0/72 | 0 | 2136 | 816 | 456 | 289.8
RepoPilot | 144/144 | 0 | 0/72 | 0 | 2344 | 2262 | 516 | 1082.4
without intervention | 116/144 | 28 | 0/72 | 0 | 2762 | 0 | 232 | 640.7
without row disorder | 144/144 | 0 | 0/72 | 0 | 2346 | 0 | 512 | 577.1
without cost | 108/144 | 36 | 0/72 | 0 | 3060 | 0 | 396 | 724.4

First repetition only. Witness columns sum occurrence counts across confirmed detections.

Detector | Cohort | Registration | Inventory | Tenant | Behaviour | Cost | Original slots | Final slots
---|---|---:|---:|---:|---:|---:|---:|---:
ordinary examples | paired | 3/12 | 12/12 | 12/12 | 18 | 12 | 39 | 39
ordinary examples | search | 3/12 | 12/12 | 12/12 | 18 | 12 | 39 | 39
handwritten | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 156
handwritten | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 156
fast-check | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 150
fast-check | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 157 | 57
RepoPilot | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 80
RepoPilot | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 90 | 66
without intervention | paired | 5/12 | 12/12 | 12/12 | 20 | 12 | 128 | 128
without intervention | search | 5/12 | 12/12 | 12/12 | 20 | 12 | 67 | 67
without row disorder | paired | 12/12 | 12/12 | 12/12 | 27 | 12 | 156 | 156
without row disorder | search | 12/12 | 12/12 | 12/12 | 27 | 12 | 90 | 90
without cost | paired | 9/12 | 9/12 | 9/12 | 27 | 0 | 117 | 117
without cost | search | 9/12 | 9/12 | 9/12 | 27 | 0 | 72 | 72
