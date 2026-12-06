# Perception Rendering

Compare a detailed Stanford Bunny with a low-poly version. Drag the divider or move the spotlight to reveal more detail.

[Live demo](https://www.legoliu.me/lab/perception-rendering/)

![Perception Rendering preview](./cover.svg)

## Run locally

In the repository root, start a static server:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [http://localhost:8000](http://localhost:8000).

## How it works

The divider and spotlight clip the comparison layers. The orbit view uses WebGL 2 and a bundled mesh. Model source: [Stanford Computer Graphics Laboratory](https://graphics.stanford.edu/data/3Dscanrep/).
