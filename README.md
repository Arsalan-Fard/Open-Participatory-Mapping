# Open Participatory Mapping

A browser-based web app for participatory mapping. Create printable paper-map surveys, automatically recognize and transform hand-drawn points (stickers) and lines into GIS data, visualize the collective results, and run collaborative workshops. To let multiple participants interact with the map in real time, we suggest our low-barrier tangible setup using a projector, a smartphone (or webcam) as an overhead camera, and printed markers.

1. [**Generate a map**](#1-generate-a-map) to print and share as a paper survey
2. [**Digitize it**](#2-digitize-it) into GIS data and explore collective results
3. [**Do a workshop**](#3-do-a-workshop) around a map projected on a table

## 1. Generate a map

Design a printable map sheet directly in the app:

- Choose a **map style** (Light, Streets, Satellite, OSM default, or your own uploaded image)
- Choose which **Points of Interest (POIs)** to display and how densely
- Set the **page size** (A4 or A3) and optionally add an adjustable **white margin** on the left for your survey questions, legend, icons, or a QR code
- Export as a print-ready **PDF** or editable **Word (`.docx`)** file

<p align="center">
  <img src="images/readme/sheet.gif" width="640" alt="Printable map of Palaiseau transitioning from a full-bleed map, to adding a white left margin, to a completed survey margin with instructions, legend icons, and a QR code">
</p>

The black and white squares around the map are [AprilTags](https://april.eecs.umich.edu/software/apriltag). They tell the app where the sheet is in a photo.

## 2. Digitize it

After participants answer your questions by placing stickers or drawing lines and areas on the printed map, take a photo with any phone and upload it to **Digitize**. The app aligns the photo using the AprilTags, detects the stickers, lines, and areas, and places them at their real geographic coordinates (you can also refine any detection with the drawing tools). Export all inputs as a **GeoJSON** file—preserving coordinates, shapes, and colours—ready for GIS software like QGIS. All photos are processed locally in your browser and never leave your device.

| The paper map | The digitized map |
| :---: | :---: |
| <img src="images/readme/paper-map.jpg" width="400" alt="Phone photo of the printed map, with stickers and pen lines on it"> | <img src="images/readme/digitized-map.jpg" width="400" alt="The same stickers and lines, drawn on the digital map"> |

Combine multiple digitized sheets, recorded workshop sessions, and imported CSV or GeoJSON datasets to explore the collective results. You can visualize them as smooth **density heatmaps** or colour-coded **hexagon grids** (with optional colour mixing), **filter** individual sheets or specific marker types and colours, recolour categories, and **annotate** the map directly with text, routes, or walking-reach zones.

<p align="center">
  <img src="images/readme/collective-results.gif" width="640" alt="Collective participatory mapping results switching between a smooth density heatmap and a colour-coded hexagon grid">
</p>

## 3. Discuss the data in a workshop

Run an interactive tabletop workshop to discuss the collected inputs (and any imported data) together in real time. Project the map onto a table and mount a smartphone (e.g. via IP Webcam) or webcam above it—no dedicated touch screen is required. You can prepare **Workshop steps** (each with its own map layer, view, and on-screen prompts) and click **Run** to record live sessions; everything participants draw is saved alongside the digitized paper maps in **Data**.

<p align="center">
  <img src="images/readme/Workshop.jpg" width="640" alt="The setup: cardboard objects with printed markers, a projector, a camera and a laptop, around a table with a projected map">
</p>

In **Workshop → Markers**, you can configure and print the AprilTag markers as a PDF and assemble the cardboard tools as guided in the app:

- **Cardboard pointer tool**: A folded cardboard token with a printed AprilTag on each wing and a colour per participant. Closed, it moves a cursor on the map; pinched open, it acts—drawing lines, placing stickers (hold still for a second), moving drawings, or erasing. Flipping the pointer over reveals a back pair of tags that opens a radial menu on the table to switch tools.

<p align="center">
  <img src="images/readme/pointer.jpg" width="640" alt="The folded cardboard pointer tool, showing the back held with an elastic band and the front with two printed AprilTags">
</p>

- **Street view Sheet**: Placing the Street View sheet on the projected map opens a live Google Street View window for that location, oriented in the direction the card points, so participants can inspect at ground level during the discussion.


The design and testing of these cardboard tools are described in our paper: [Toward Low-Barrier Participatory Mapping Workshops: Designing Marker-Based Tangible Interactions for Projected Tabletops](https://doi.org/10.1145/3821402.3830147) (NordiCHI 2026 Adjunct).

## Try it

Try it directly in your browser at **[https://arsalan-fard.github.io/Open-Participatory-Mapping/](https://arsalan-fard.github.io/Open-Participatory-Mapping/)** — nothing to install.

> Street view requires a Google Maps API key (with the Maps JavaScript API enabled), which you can paste under **Tools → Street view**.

## License

Free for non-commercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). That includes personal projects, schools and universities, public research, charities, and government institutions.

**For commercial use**, you need a separate license: contact [Arsalan-Fard](https://github.com/Arsalan-Fard) on GitHub.

The maps, satellite images and routes come from other services, which have their own terms.


## Citation

If you use this app in your research, please cite:

```bibtex
@inproceedings{masoudifard2026lowbarrier,
  title     = {Toward Low-Barrier Participatory Mapping Workshops: Designing Marker-Based Tangible Interactions for Projected Tabletops},
  author    = {Masoudifard, Arsalan and Bagheri, Nasim and Lotfi, Soheil and Huron, Samuel and Mavros, Panagiotis},
  booktitle = {Adjunct Proceedings of the 14th Nordic Conference on Human-Computer Interaction},
  series    = {NordiCHI '26 Adjunct},
  year      = {2026},
  pages     = {1--8},
  publisher = {ACM},
  doi       = {10.1145/3821402.3830147}
}
```
