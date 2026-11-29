# Established systems and household decluttering

Research synthesis, 29 November 2026. These are design hypotheses, not measured outcomes for this app; project comparisons are documentation reviews, not hands-on tests. Sizes are relative to the current app.

## Psychology and sorting practice

- [Kahneman, Knetsch and Thaler](https://www.journals.uchicago.edu/doi/10.1086/261737) observed an **endowment effect**: ownership can increase valuation. Their work relates to **loss aversion**, where losses can weigh more than comparable gains. Neither proves that a sentimental attachment is a bias to overcome. [Arkes and Blumer](https://doi.org/10.1016/0749-5978(85)90049-4) describe **sunk cost**: past investment can influence continuation despite being irrecoverable. Do not equate an item's purchase price with its current value or dictate disposal.
- **Decision fatigue** is plausible as lived experience, but a general depleted-willpower mechanism is disputed: [Vohs et al.'s preregistered replication](https://pmc.ncbi.nlm.nih.gov/articles/PMC12422598/) found no effect in its primary analyses. [Chernev, Böckenholt and Goodman](https://doi.org/10.1016/j.jcps.2014.08.002) find **choice overload** depends on task difficulty and preferences, not simply option count. Allow stopping and deferring; retain meaningful choices.
- [Kivetz, Urminsky and Zheng](https://journals.sagepub.com/doi/pdf/10.1509/jmkr.43.1.39) observed a **goal gradient** in reward programs: effort increased nearer a goal. Household transfer is uncertain; factual progress may help, but artificial targets or pressure may hurt. The **Zeigarnik effect** proposes better recall of unfinished tasks; its reliability and application here are uncertain. A quiet resumable list is safer than exploiting unfinished-task anxiety.
- [Gollwitzer and Sheeran](https://doi.org/10.1016/S0065-2601(06)38002-1) review **implementation intentions**, concrete if–then plans. [Neal, Wood and Drolet](https://dornsife.usc.edu/wendy-wood/wp-content/uploads/sites/183/2023/10/Neal_Wood_and_Drolet_2013_JPSP.pdf) describe repeated actions cued by context; popular **habit loops** simplify this evidence, and rewards do not guarantee a habit. An optional plan such as “Saturday, photograph one box” is a hypothesis, not a prescription.
- [Marie Kondo's KonMari](https://konmari.com/about-the-konmari-method/) sorts by category and places sentimental items last. [Margareta Magnusson's Swedish death cleaning](https://time.com/4985533/death-cleaning-declutter/) considers the burden on others while allowing personal keepsakes. Four-box variants sort keep, donate, sell and discard; a [maybe box](https://www.kiplinger.com/real-estate/home-improvement/how-to-declutter-your-home) defers hard calls. These are practitioner methods, not validated treatment protocols. Timing and review dates should remain voluntary; a photo need not replace an object.

## Inventory practice

[WHO warehouse guidance](https://emanual.who.int/p17new/s09/Pages/9-3-4-Warehouse-and-Stock-Management.aspx) distinguishes receiving, inspection/quarantine and putaway into identifiable locations. Borrow an unknown location and a box address: record first, put away later. A household “maybe” decision is not the same as warehouse quarantine for suspect stock.

ABC analysis ranks stock by an economic or operational criterion to focus attention; it is ill-suited to valuing inherited memories. [GAO](https://www.gao.gov/assets/gao-02-447g.pdf) describes cycle counts: verify subsets over time instead of stopping for a complete count. Borrow an optional box-by-box check, not mandatory audits. A perpetual inventory updates with movements; a periodic one reconciles at intervals. This app can record known moves and allow occasional corrections without claiming perfect real-time accuracy.

Lot tracking groups interchangeable units; unit tracking distinguishes individual objects. Prefer individual records for unique possessions; skip batch genealogy unless a real need emerges. **5S** (sort, set in order, shine, standardize, sustain) offers useful physical organization, not a required household regime. FIFO uses oldest receipts first; FEFO uses earliest expiry first ([FSSC guidance](https://www.fssc.com/wp-content/uploads/2026/04/Guidance-Transport-and-Storage-Services-V1.0-Apr-2026.pdf)). Skip both for antiques; expiry ordering may matter for consumables, outside this scope.

## Projects to learn from

Licence descriptions refer to the linked repositories and may change; check the actual version before reuse.

| Project | Learn from | Avoid copying |
| --- | --- | --- |
| [Homebox](https://github.com/hay-kot/homebox) / [SysAdminsMedia continuation](https://github.com/sysadminsmedia/homebox) (AGPL-3.0) | Household items, locations and labels; compare forks separately. | Broad asset administration as a prerequisite to capture. |
| [Grocy](https://github.com/grocy/grocy) (MIT) | Household stock and expiry workflows. | Food, recipe and replenishment complexity for heirlooms. |
| [Snipe-IT](https://github.com/grokability/snipe-it) (AGPL-3.0) | Asset history and assignment. | IT procurement and employee checkout workflows. |
| [InvenTree](https://github.com/inventree/InvenTree) (MIT) | Parts, stock locations and traceability. | Manufacturing and purchasing machinery. |
| [Part-DB](https://github.com/Part-DB/Part-DB-server) (AGPL-3.0-or-later) | Searchable parts and storage locations. | Electronics-specific taxonomy. |
| [PartKeepr](https://github.com/partkeepr/PartKeepr) (GPL-3.0; verify version) | Component locations and stock. | Component-centric forms for unrelated objects. |
| [Shelf.nu](https://github.com/Shelf-nu/shelf.nu) (PolyForm Internal Use; source-available, not open source) | QR-linked equipment records. | Equipment booking and its restricted licence assumptions. |
| [Immich](https://github.com/immich-app/immich) (AGPL-3.0) | Mobile photo backup and browsing. | A full photo-library platform for item capture. |
| [PhotoPrism](https://github.com/photoprism/photoprism) (licensing varies by distribution) | Search and organization of photo collections. | Assuming image recognition establishes item identity or ownership. |
| [Sortly](https://www.sortly.com/) (proprietary) | Visual inventory applicable to moving and downsizing. | Subscription-oriented breadth; it is not an open-source estate tool. No suitable open-source estate-specific comparator was verified. |

## Inferred owner intent

- Make the pile approachable without first knowing what everything is.
- Find each object again, including when its identity is unknown.
- Preserve family agency and sentiment; postponement and keeping are legitimate.
- See actual space and money recovered independently, without a judgment score.
- Work in small sessions with a private, modest, intermittently connected setup.

## Ranked pragmatic changes

1. **S — Complete decision choices:** keep, sell, donate, discard and undecided; choosing an outcome never publishes a listing. Four-box practice supports explicit choices.
2. **S — Suggest optional location, size and asking price:** retain unknowns and link a box when known. WHO's location/putaway distinction supports recording before organizing.
3. **M — Show honest progress:** count recorded items and separately show cleared outcomes, actual money received and measured space only after departure. Kivetz et al. motivate feedback, not invented goals.
4. **M — Speed repeat capture:** save one photo as an item and make the next capture easy; identification and decisions can wait. Choice-overload evidence and Homebox's location model support a shorter first pass.
5. **S — Make undecided easy to revisit:** filter it without deadlines or automatic disposal; optionally use an existing physical box. Maybe-box practice and uncertainty around Zeigarnik support calm deferral.
6. **S — Offer an optional next-session plan:** a user-written if–then note, without reminders by default. Gollwitzer and Sheeran support testing this, not assuming it forms a habit.
