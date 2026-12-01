# Drawing a Short Tour

Each plate starts with a fixed field of dots. Your choice is where the line goes next, especially when it leaves a crowded region or reaches the tip of a silhouette. The checker measures that choice on the whole closed loop, including the leg back to the start.

| Route requirement | Starter | Standard | Showcase |
| --- | ---: | ---: | ---: |
| Desk points | 1 | 3 | 6 |
| Minimum number of visited points | 80 | 175 | 425 |
| Minimum legs in **each** of 12 direction bands | 2 | 3 | 6 |
| Maximum proper crossings | 0 | 0 | 0 |
| Largest saving left in any single 2-opt reversal, rounded units | 4 | 1 | 0 |
| Minimum distance to a gallery route | 8% | 10% | 12% |

Use the exact field and length ceiling in your [item](../desk/items). Visit **all** its points, even if the tier minimum is smaller. Each leg costs its Euclidean length rounded to the nearest integer. Sum those costs after closing the route.

## What earns a place

**Range of direction.** Imagine a compass marked every 15 degrees around a half circle. Each leg counts toward the nearest mark. A leg going back along the same bearing uses the same mark. A regular series of horizontal strips can cover the field without giving its curves much definition. If a bearing is underrepresented, look for short diagonal connections at the edge of a strip.

**A clean line.** The checker counts two nonadjacent legs that cross through one another’s interiors. A shared endpoint, a collinear overlap or contact without a proper crossing does not enter that count. If a long closing leg cuts across the drawing, change where the circuit enters and leaves that part of the field. Simply renumbering the start leaves the closing circuit identical.

**Avoidable detours.** For each pair of nonadjacent legs A–B and C–D, the checker prices the replacement A–C and B–D. Reversing the section B through C realizes that saving. A rejection gives the point indices for the best reversal and the excess over your allowance. Apply it and check again. A showcase permits no strictly improving reversal. Several locally settled routes on the same field can have different total lengths. A different start or relocating a short chain can help meet a tight length ceiling.

**Distance to other drawings.** Each leg casts one vote at its midpoint for its direction. The checker centers the field on an 8 × 8 grid with its aspect ratio intact. It splits that vote between nearby grid sites and between the two nearest of six direction marks, 30° apart. For each of the four quarter-turns and their reflections it adds up the absolute differences of the normalized vote counts. Half of the smallest sum, expressed as a percentage and rounded to two decimal places, is the distance. It measures how much line activity has changed location or direction. Reversing or shifting the start of a tour leaves the result unchanged. A title change contributes nothing.

A pair of new tours must meet the **higher** of their two distance requirements. Historical tours remain references for new additions. Their own distance requirement for publication is zero. Exact copies of any accepted cycle still fail the original copy check.

## Three practice fields

Each pair below uses its own independently sampled field. Each unfinished route visits every dot and meets the same length ceiling as its finished partner. The floor can still distinguish them. The [route and point files](../test/fixtures/routes) use different point counts from the corresponding desk items.

| Study | Finished circuit | Unfinished circuit |
| --- | --- | --- |
| Starter hourglass, 101 points, ceiling 5,990 | Length 4,801. Even its least-used band has three legs. | The nearest-neighbour walk reaches exactly 5,990 but crosses itself 12 times. One reversal saves 180 units. |
| Standard kite, 223 points, ceiling 6,752 | Length 6,310. Every direction has at least 12 legs. | The 6,317-unit route has no proper crossings, but one reversal saves seven units where only one is allowed. |
| Showcase kite, 490 points, ceiling 9,064 | Length 8,983. Every direction has at least 25 legs and no reversal saves a unit. | The 9,004-unit route leaves a 21-unit saving at a fold. A showcase must resolve it. |

## Check your plate

Read [the format](FORMAT.md), save the three-field JSON at your assigned path and run the local check, substituting your own ID.

```sh
node tools/desk-check/local.mjs tours/s007.json
```

The verdict reports the first failed requirement. A successful line begins with `ACCEPTED`. For the six teaching routes, run `node --test test/tour-quality.test.mjs` from the project root. These examples can be checked without filling a slot.

## Work limits and historical tours

The trusted base checkout supplies the point fields, the limits in `spec.quality`, the accepted comparisons and [the historical digest list](../desk/legacy.json). Only a byte-for-byte match in its published slot receives its original admission during catalogue revalidation. A fresh submission, including a re-addition at a former slot, faces the current floor. Every route still has to satisfy the original file, title, permutation, length and exact-cycle rules.

A file has at most 4,096 bytes and a field at most 768 points. Counting directions takes one visit per leg. Testing crossings and savings examines at most 293,760 unordered nonadjacent pairs per tour. Building the distance profile makes at most eight deposits per leg. Comparing a pair of profiles examines 384 entries in each of eight orientations. There are only 33 possible slot paths.

**Your name on a single-line drawing’s route**. The gallery displays your public handle beside the accepted tour that joins a field of dots into one continuous drawing. The credit stays with that route and appears on your contributor page.
