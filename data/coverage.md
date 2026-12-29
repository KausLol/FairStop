# Rent data

FairStop includes a [public snapshot](rents.public.csv). To use a separate local dataset, copy [rents.example.csv](rents.example.csv) to `data/rents.csv` if that file doesn't already exist. Git ignores the local copy. Add one row per station ID, locality and BHK size. Use the exact station ID from the API's `/catalog` response and keep East and West separate when the source distinguishes them.

Record monthly whole-flat asking rents in rupees, the source URL, the publication date in YYYY-MM-DD format, the listing type and confidence. Leave missing observations out. Never treat a missing value as zero. Restart the API after editing the CSV.

For Vercel, include only approved rows in `data/rents.public.csv`, with the same header. The API publishes all of these rows, including source links. A local checkout uses this public file when `data/rents.csv` is absent. Without either file, the app supports commute comparisons and shows “No rent data” in the Rent tab.

## Reference snapshot · 25 December 2026

19 hand-selected figures across 14 localities at 11 station IDs. Seven 1 BHK, eleven 2 BHK and one 3 BHK. All are monthly INR asking rents for a whole flat. Coverage by station is sparse, especially beyond the western suburbs. Of 213 station stop IDs in the active network, 202 have no figure of any size. A nearby station never inherits another station's price.

The [Ghar4Rent rent index, Mumbai](https://www.ghar4.rent/rent/mumbai) publishes locality figures and [explains how to quote them with credit](https://www.ghar4.rent/press). The linked page changes daily. The reference snapshot used individual figures based on five to nine posts each. No listings were collected or ranges converted into midpoints. Side-specific figures took precedence over combined areas. Names without East or West are locality-wide figures. Dadar refers to the Central station.

No independent second source was verified for the same locality, home size and reuse terms. All rows therefore have low confidence and identical low, typical and high values. With multiple comparable sources, use the minimum, median and maximum of their published figures and retain each source and date. The current interface expects a single source link per row.

## Excluded sources

- [FlatDhundo](https://www.flatdhundo.in/terms/) restricts copying and competing indexes. Reuse of their aggregates here is unclear.
- [ANAROCK MMR research](https://websitemedia.anarock.com/media/MMR_Q1_2026_Residential_Market_Viewpoints_79fde11927.pdf) provides ranges. I could not verify suitable reproduction terms or a matching typical figure.
- [Property Butler](https://propertybutler.in/methodology) publishes figures on its own inventory. I could not verify comparable configuration-specific medians for the selected localities.
- The excluded ranges include Andheri West 2 BHK and Thane 2 BHK. No effort was made to infer either one from another configuration or nearby locality.
