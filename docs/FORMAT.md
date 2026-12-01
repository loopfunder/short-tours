# Tour format

A contribution is one new UTF-8 JSON file at the `slot_path` in
`desk/items/<id>.json`, for example `tours/s004.json`. The slot IDs are
`s001` to `s033`; the gallery already starts with the first three.

Read the item’s `spec.instance`, `spec.max_length` and `spec.quality`. The [quality guide](QUALITY.md) explains the floor and shows passing and rejected tours at every tier. The base file
`instances/<instance>.json` contains the point set. Its `points` array lists
unique integer `[x, y]` pairs in index order, with x increasing rightwards and
y downwards. Point 0 is the first pair. Each item pins its own point set and
maximum length. The check reads both from the same base checkout.

## Fields

| Field | Rule |
| --- | --- |
| `id` | The exact slot ID, which also names the file without `.json`. |
| `title` | 1–60 ASCII letters, digits, spaces or hyphens. Start and end with a letter or digit. |
| `order` | A JSON array of exactly as many entries as there are points. Use every index from 0 to the number of points minus one exactly once. The tour closes automatically, so leave the first index off the end. |

All three fields are required. The check rejects additional fields, duplicate
JSON keys including escaped spellings, the keys `__proto__`, `constructor`
and `prototype`, nested objects or arrays inside `order`, comments, trailing
commas, and extra content after the object. Write indices as plain JSON
integers. Decimals, exponents, leading zeros, negative zero, strings,
booleans and null are rejected. You can use spaces, tabs and line breaks
between JSON elements. Use at most 4,096 bytes, in valid UTF-8 without a byte
order mark or NUL byte. For a pull request the file must be regular and
non-executable, with only one newly added slot file, and the title must be
the slot ID. The gate trims surrounding whitespace from the pull request title before
comparing it. The desk alone can submit removals, from a branch named
`desk/remove-<id>` or `desk/remove-<id>-<suffix>` for the deleted slot.

The checker rounds each Euclidean leg to the nearest integer before adding
it to the total, including the leg from the last point back to the first.
For example, a leg that moves one unit in x and one in y contributes 1 unit.
The total must be at most `spec.max_length`. Equality meets the length requirement. The quality checks also apply.

The checker compares the closed cycle of coordinate pairs with every merged
tour. The starting point and direction make no difference. Changing the
title or rearranging indices in a base set with the same coordinates cannot
create a different route. The separate distance check also compares similar drawings after translation, rescaling, reflection and quarter-turns. Coordinates are assigned by the slot.

The verifier caps a file at 4,096 bytes, a base point set at 768 points, and the
merged comparison at the project's 33 slot paths. Oversized data and missing
or invalid base data cause rejection.

## Example

Here is a complete file for a teaching example. Imagine s004 assigned the
four points `[[0,0],[3,0],[3,4],[0,4]]` with a target of 14. The four legs
measure 3, 4, 3 and 4 units, including the return leg.

```json
{
  "id": "s004",
  "title": "Rectangle",
  "order": [0, 1, 2, 3]
}
```

The published s004 uses Paper Kite with 103 points. Use your item's actual
geometry when you build its route.

## Check locally

```sh
node tools/desk-check/local.mjs tours/s004.json
```

The last line of a successful check includes the slot ID, point count, length
and target. The local check uses the current checkout as its reference and applies the current floor to a merged file checked in place. The pull request gate checks the change
list, blob mode, whether the path is empty on base, and the pull request title.

## Improve a route

Start with a nearest-neighbour walk through the assigned points. For each pair
of nonadjacent legs A–B and C–D, try reconnecting A–C and B–D and reversing the
section between B and C. Include the closing leg. Check the sum of rounded
lengths before keeping a swap. Two ways to break a rounded tie can draw quite
different lines. Inspect the resulting route for crossings and directions used
too rarely. On dense fields, compare several starts. Save only your tour JSON.

**Your name on a single-line drawing’s route**. The gallery displays your public
handle beside the accepted tour. Its credit stays with the route and appears
on your contributor page.
