# Open Participatory Mapping

A web app for mapping workshops. People mark a map together, on paper or on a table, and the app turns what they marked into data on a real map.

It has three parts:

1. [**Generate**](#1-generate-a-map) a map to print
2. [**Digitize**](#2-digitize-it) the map once people have filled it in
3. [**Do a workshop**](#3-do-a-workshop) around a map projected on a table

## 1. Generate a map

Choose a place, a map style, and what to show on it: transport, schools, parks, shops… The app makes a sheet to print, in A4 or A3, as a PDF or a Word file.

<p align="center">
  <img src="images/readme/sheet.jpg" width="640" alt="A printable map of Palaiseau, with eight black and white tags around it">
</p>

The black and white squares around the map are [AprilTags](https://april.eecs.umich.edu/software/apriltag). They tell the app where the sheet is in a photo.

## 2. Digitize it

People put stickers on the printed map and draw their routes with pens. Then take a photo of it, with any phone. The app straightens the photo, finds the stickers and the lines, and puts each one at its real place on the map. If it gets something wrong, you correct it with the drawing tools.

| The paper map | The digitized map |
| :---: | :---: |
| <img src="images/readme/paper-map.jpg" width="400" alt="Phone photo of the printed map, with stickers and pen lines on it"> | <img src="images/readme/digitized-map.jpg" width="400" alt="The same stickers and lines, drawn on the digital map"> |

With many photos, you can see everyone's answers together, as stickers, lines or a heat map. You can also export them as GeoJSON, for map programs like QGIS.

The photos are read in your browser. They are not sent anywhere.

## 3. Do a workshop

A projector shows the map on a table, and a camera above it (a webcam or a phone) watches the table. People work on the map with pieces of cardboard that have a tag printed on them.

<p align="center">
  <img src="images/Workshop.jpg" width="640" alt="The setup: cardboard objects with printed markers, a projector, a camera and a laptop, around a table with a projected map">
</p>

- **Pointers** draw, erase, move things and place stickers. Each person can have their own colour.
- **The street view card** shows the street at the place where it stands.

<!-- To add the real GIF, replace the file images/readme/apriltags.gif. Nothing to change here. -->
<p align="center">
  <img src="images/readme/apriltags.gif" width="640" alt="Using the tags on the projected map">
</p>

A workshop can have steps, each with its own map and instructions. What people draw is saved, and you can look at it later next to the digitized maps.

## Try it

You need [Python](https://www.python.org/downloads/) and an internet connection. In the folder of the app, run:

```
python -m http.server 5058 --bind 127.0.0.1
```

Then open <http://127.0.0.1:5058> in your browser.

Street view also needs a Google Maps key. You can paste it in **Tools**, above **Street view**.
