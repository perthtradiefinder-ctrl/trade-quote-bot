# Perth Paver Selector 2026 - draft build notes

Status: isolated development branch only. Do not merge to production yet.

## Customer-facing rules
- Never display supplier/store identity.
- Never display internal supplier/trade cost.
- Display public guide material price incl. GST where verified, otherwise `Price on Request`.
- Keep sale pricing visibly temporary and re-confirm before order.
- Keep delivery, installation, excavation, base, bedding and disposal outside the material-only guide price unless explicitly added later.
- Product photos are temporary supplier/store-hosted reference imagery for this draft. Replace with user-owned/licensed installed paving photos before commercial sale.

## Draft dataset
The generated draft currently contains 121 range/size cards representing 325 colour/format choices: 82 priced cards and 39 price-on-request cards. It combines current public Perth range/pricing research with the QuickQuote supplier review dataset.

## Interactive selector scope
- Search by range, colour and size.
- Filter by project, colour family, material and customer price band.
- Save favourites to a local shortlist.
- Select a colour per shortlisted product.
- Compare up to three products side-by-side.
- Area calculator uses measured area + 5% cutting/waste and the public guide $/m2 only.
- Print/save shortlist.

## Production integration
1. Replace temporary imagery with user-owned/licensed photos and add internal photo-rights metadata.
2. Move public catalogue records to a dedicated public catalogue view/table rather than exposing QuickQuote internal price-book data.
3. Preserve supplier identity, SKU, pack rules and supplier cost only in authenticated/internal data.
4. Add a controlled public-price publication field/version so customer guide prices cannot expose or silently inherit internal supplier cost.
5. Route `Request installed quote` into QuickQuote job intake with chosen range, colour, size, area and customer details.
6. Add analytics, shareable shortlist URLs and downloadable shortlist PDF.
7. Run mobile UAT and accessibility checks before any production release.

## Release gate
Do not sell or publicly launch the image edition until photography rights are cleared or the temporary images are replaced. Do not merge this branch until the selector is connected to the approved customer-facing catalogue data model and regression tested.
