# P0 Task 1 — Sample construction notes

**Deliverable:** [`sample.csv`](sample.csv) — 200 parts, 25 per category across all 8 MVP categories.

**Built:** 2026-08-05, from live Newegg category listings sorted by best-selling, 96 items per page. Not from memory — per plan Task 1, memory over-samples popular parts and that is the bias this task exists to avoid.

**Composition verified:** all 32 category×tier cells match the plan exactly — 10 popular current-gen, 8 long-tail current-gen, 5 previous-generation, 2 near-EOL per category. No duplicate MPNs. No duplicate model names.

| Flag | Count | Plan requirement |
|---|---|---|
| `problematic` | 54 | ≥ 10 |
| `mpn_hard` | 48 | recorded as a finding |

Single-source caveat: everything was drawn from one retailer's catalog. That is fine for a *sample frame* — these are canonical products, not offers — but it means the sample inherits Newegg's assortment bias. Parts sold only at Micro Center or B&H are absent by construction. Worth stating plainly in the decision memo rather than discovering later.

---

## Findings from sampling itself

These are observations produced while building the frame, before any measurement. They bear directly on T2 (match precision) and on the schema.

### 1. MPN availability is wildly uneven by category

`mpn_hard` counts the parts whose MPN could not be resolved from the listing page inside the plan's two-minute budget:

| Category | mpn_hard / 25 |
|---|---|
| case | 17 |
| storage | 9 |
| cooler | 7 |
| psu | 6 |
| memory | 4 |
| cpu | 2 |
| gpu | 2 |
| motherboard | 1 |

Cases are the worst category by a wide margin — most listings carry only a marketing name. CPUs, GPUs, and motherboards are nearly free, because the MPN is embedded in the listing title or *is* the model name.

**Implication for T2:** match precision will be dominated by cases, storage, coolers, and PSUs. A precision figure averaged across all eight categories will look acceptable while the four hard categories are individually unusable. Task 4's audit sample must be stratified by category, not drawn uniformly, or it will hide exactly the failure it exists to find.

**Caveat on this number:** Newegg truncates long titles, so some of the 48 will resolve on the product detail page. The count measures "not resolvable from the listing in under two minutes," which is the operationally relevant quantity for automated matching — but it is an upper bound on true MPN unavailability, not a measurement of it.

### 2. Review counts are aggregated across variants, not per listing

Three distinct RTX 5070 Ti SKUs (Ventus 3X OC, Ventus 3X OC BLACK, FRIEREN EDITION OC) all report exactly 387 ratings. Lian Li A3-mATX Black and A3-mATX Wood Edition both report 84. GIGABYTE's entire X870 AORUS line reports 645.

Review count is a **product-family** signal, not a per-SKU one. It cannot be used as a per-listing popularity input for tiering, ranking, or as a proxy for sales volume. Tier assignment here used generation and model position instead.

### 3. Variant collisions are pervasive, in every category

Concrete cases now in the sample:

| Collision | Category |
|---|---|
| `100-100001404WOF` / `100-100001404WOZ` / `100-100001404` — one chip, three pack SKUs | cpu |
| `CMH32GX5M2E6000C36` vs `...C36W` — one character apart, different colourway | memory |
| `MAG Z890 TOMAHAWK WIFI` vs `MAG Z890 TOMAHAWK WIFI II` | motherboard |
| `RM750e` vs `RM750e (2025)` — same model name, different hardware revision | psu |
| `NH-D15 G2` / `G2 chromax.black` / `G2 LBC` — three SKUs, one base name | cooler |
| `SL-850G` vs `SL-850GW`, `MAG A750GL` vs `MAG A750GLS` | psu |
| `PH-ES614PTG_BK` vs `PH-ES614PC_BK` | case |
| Crucial P310 1TB listed twice under different SKU strings | storage |

Title-similarity matching will collapse these. Every one of them differs in a spec field the compatibility engine reads — colour is harmless, but `WIFI II`, `(2025)`, and `LBC` change board revision, connector generation, and cooler base geometry respectively.

### 4. Generation turnover is faster than assumed

RTX 40-series is essentially absent from GPU best-sellers; the list is RTX 50 / RX 9000 / Arc B with RTX 30 as the tail. Post-cutoff parts appeared throughout (Ryzen 7 9850X3D, Ryzen 9 9950X3D2 Dual Edition, Core Ultra 7 270K Plus, Arrow Lake Refresh) — confirming the plan's insistence on building this list from live pages rather than recall.

### 5. Multi-seller and condition variants are visible at frame-building time

Tray/OEM CPU listings, "NOT BOX EDITION", and marketplace-seller items all appeared in the best-seller pages. PRD §11.2's `UNIQUE(part_id, retailer_id, condition)` cannot represent two marketplace sellers offering the same condition of the same part. Task 4 is instructed to measure this share; the frame already suggests it is not negligible.

---

## What this does not establish

No offer coverage, match precision, or verification-rate number is claimed here. Nothing in this file is a T1–T4 measurement. Tasks 3–5 produce those, and they require source credentials that do not yet exist (Task 2).
