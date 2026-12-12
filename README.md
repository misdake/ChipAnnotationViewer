# ChipAnnotationViewer

[Open the viewer](https://misdake.github.io/ChipAnnotationViewer/) · [Explore Fiji](https://misdake.github.io/ChipAnnotationViewer/?chip=Fiji) · [Create an annotation](guide/contribute.md)

Explore tiled die photographs, measure features, and share annotated chip layouts.

- Arrange multiple chips on one canvas. Rotate, mirror, scale, reorder, and mask individual instances.
- Draw polygons, paths, rectangles, and labels. Use the grid and scale bar to check distances.
- Save annotations to ChipAnnotationServer and share a link. Readers can comment on a chip or on an annotation.
- Set the opening view and export area independently. Export JPEG or PNG with optional annotations, grid, and scale bar.

## Development

Use Node.js 24 and run `npm ci`. For local development, start a matching [ChipAnnotationServer](https://github.com/misdake/ChipAnnotationServer) and run `npm run dev`. The [example configuration](viewer_conf.dev.example.json) uses port 9000 for the viewer and 8082 for the API. To override it, create `viewer_conf.dev.json`.

| Command | Purpose |
| --- | --- |
| `npm test` | Compile and run unit tests |
| `npm run test:browser` | Build and test in Chrome with simulated services and touch input. Set `CHROME_PATH` if needed |
| `npm run build` | Build the production site in `dist/`. Serve the entire directory, including the dynamically loaded scripts |

See the [annotation JSON format](guide/annotation-json-format.md) for coordinates, masks, and storage conventions.

## Selected die shots

Use **Advanced chip browser** in the viewer to browse the full catalog.

- ATI/AMD GPU:
    - (Pre-DX10) [R420](https://misdake.github.io/ChipAnnotationViewer/?chip=R420), [R430](https://misdake.github.io/ChipAnnotationViewer/?chip=R430), [R520](https://misdake.github.io/ChipAnnotationViewer/?chip=R520), [R580](https://misdake.github.io/ChipAnnotationViewer/?chip=R580), [RV350](https://misdake.github.io/ChipAnnotationViewer/?chip=RV350), [RV570](https://misdake.github.io/ChipAnnotationViewer/?chip=RV570)
    - (TeraScale123) [R600](https://misdake.github.io/ChipAnnotationViewer/?chip=R600), [RV670](https://misdake.github.io/ChipAnnotationViewer/?chip=RV670), [RV770](https://misdake.github.io/ChipAnnotationViewer/?chip=RV770), [Barts](https://misdake.github.io/ChipAnnotationViewer/?chip=Barts), [Cayman](https://misdake.github.io/ChipAnnotationViewer/?chip=Cayman)
    - (GCN12345) [Pitcairn](https://misdake.github.io/ChipAnnotationViewer/?chip=Pitcairn), [Tahiti](https://misdake.github.io/ChipAnnotationViewer/?chip=Tahiti), [Hawaii](https://misdake.github.io/ChipAnnotationViewer/?chip=Hawaii), [Fiji](https://misdake.github.io/ChipAnnotationViewer/?chip=Fiji), [Polaris10](https://misdake.github.io/ChipAnnotationViewer/?chip=Polaris10), [Polaris11](https://misdake.github.io/ChipAnnotationViewer/?chip=Polaris11), [Polaris22](https://misdake.github.io/ChipAnnotationViewer/?chip=Polaris22), [Vega10](https://misdake.github.io/ChipAnnotationViewer/?chip=Vega10), [Vega20](https://misdake.github.io/ChipAnnotationViewer/?chip=Vega20)
    - (RDNA1) [Navi10](https://misdake.github.io/ChipAnnotationViewer/?chip=Navi10), [Navi14](https://misdake.github.io/ChipAnnotationViewer/?chip=Navi14)

- AMD CPU/APU:
    - (Pre-Zen) [K6](https://misdake.github.io/ChipAnnotationViewer/?chip=K6), [Zacate](https://misdake.github.io/ChipAnnotationViewer/?chip=Zacate), [Llano](https://misdake.github.io/ChipAnnotationViewer/?chip=Llano), [Kaveri](https://misdake.github.io/ChipAnnotationViewer/?chip=Kaveri)
    - (Zen - Zen2) [Zeppelin](https://misdake.github.io/ChipAnnotationViewer/?chip=Zeppelin), [Raven_Ridge](https://misdake.github.io/ChipAnnotationViewer/?chip=Raven_Ridge), [Matisse_IOD](https://misdake.github.io/ChipAnnotationViewer/?chip=Matisse_IOD), [Rome_IOD](https://misdake.github.io/ChipAnnotationViewer/?chip=Rome_IOD), [Zen2_CCD](https://misdake.github.io/ChipAnnotationViewer/?chip=Zen2_CCD), [Zen2_Core](https://misdake.github.io/ChipAnnotationViewer/?chip=Zen2_Core), [Renoir](https://misdake.github.io/ChipAnnotationViewer/?chip=Renoir)
- Intel CPU:
    - [P54C](https://misdake.github.io/ChipAnnotationViewer/?chip=P54C), [Coppermine](https://misdake.github.io/ChipAnnotationViewer/?chip=Coppermine), [Conroe](https://misdake.github.io/ChipAnnotationViewer/?chip=Conroe), [SandyBridge_4+2](https://misdake.github.io/ChipAnnotationViewer/?chip=SandyBridge_4%2B2), [SandyBridge_Core](https://misdake.github.io/ChipAnnotationViewer/?chip=SandyBridge_Core), [SandyBridge_IGP](https://misdake.github.io/ChipAnnotationViewer/?chip=SandyBridge_IGP), [IvyBridge_2+2](https://misdake.github.io/ChipAnnotationViewer/?chip=IvyBridge_2%2B2), [Skylake_Core](https://misdake.github.io/ChipAnnotationViewer/?chip=Skylake_Core), [Skylake_LCC](https://misdake.github.io/ChipAnnotationViewer/?chip=Skylake_LCC), [Kabylake_2+2](https://misdake.github.io/ChipAnnotationViewer/?chip=Kabylake_2%2B2)
- nVIDIA GPU:
    - (Pre-DX10) [NV40](https://misdake.github.io/ChipAnnotationViewer/?chip=NV40), [NV42](https://misdake.github.io/ChipAnnotationViewer/?chip=NV42), [NV43](https://misdake.github.io/ChipAnnotationViewer/?chip=NV43), [G70](https://misdake.github.io/ChipAnnotationViewer/?chip=G70), [G71](https://misdake.github.io/ChipAnnotationViewer/?chip=G71), [G72](https://misdake.github.io/ChipAnnotationViewer/?chip=G72), [G73](https://misdake.github.io/ChipAnnotationViewer/?chip=G73)
    - (Tesla) [G80](https://misdake.github.io/ChipAnnotationViewer/?chip=G80), [G84](https://misdake.github.io/ChipAnnotationViewer/?chip=G84), [G86](https://misdake.github.io/ChipAnnotationViewer/?chip=G86), [G92](https://misdake.github.io/ChipAnnotationViewer/?chip=G92), [G94](https://misdake.github.io/ChipAnnotationViewer/?chip=G94), [GT200](https://misdake.github.io/ChipAnnotationViewer/?chip=GT200), [GT218](https://misdake.github.io/ChipAnnotationViewer/?chip=GT218)
    - (Fermi) [GF100](https://misdake.github.io/ChipAnnotationViewer/?chip=GF100), [GF106](https://misdake.github.io/ChipAnnotationViewer/?chip=GF106), [GF108](https://misdake.github.io/ChipAnnotationViewer/?chip=GF108), [GF114](https://misdake.github.io/ChipAnnotationViewer/?chip=GF114)
    - (Kepler) [GK104](https://misdake.github.io/ChipAnnotationViewer/?chip=GK104), [GK106](https://misdake.github.io/ChipAnnotationViewer/?chip=GK106), [GK110](https://misdake.github.io/ChipAnnotationViewer/?chip=GK110)
    - (Maxwell) [GM107](https://misdake.github.io/ChipAnnotationViewer/?chip=GM107), [GM200](https://misdake.github.io/ChipAnnotationViewer/?chip=GM200), [GM204](https://misdake.github.io/ChipAnnotationViewer/?chip=GM204)
    - (Pascal) [GP102](https://misdake.github.io/ChipAnnotationViewer/?chip=GP102), [GP104](https://misdake.github.io/ChipAnnotationViewer/?chip=GP104), [GP106](https://misdake.github.io/ChipAnnotationViewer/?chip=GP106)
    - (Turing) [TU102](https://misdake.github.io/ChipAnnotationViewer/?chip=TU102), [TU104](https://misdake.github.io/ChipAnnotationViewer/?chip=TU104), [TU106](https://misdake.github.io/ChipAnnotationViewer/?chip=TU106), [TU116](https://misdake.github.io/ChipAnnotationViewer/?chip=TU116)
- Console:
    - (Microsoft) [Xbox_One](https://misdake.github.io/ChipAnnotationViewer/?chip=Xbox_One), [Xbox_Series_X](https://misdake.github.io/ChipAnnotationViewer/?chip=Xbox_Series_X)
    - (Sony) [RSX(PS3)](https://misdake.github.io/ChipAnnotationViewer/?chip=RSX), [PS4](https://misdake.github.io/ChipAnnotationViewer/?chip=PS4), [PS4Pro](https://misdake.github.io/ChipAnnotationViewer/?chip=PS4Pro)

## Related projects

- Image storage: <https://github.com/misdake/ChipAnnotationData>, [Data2](https://github.com/misdake/ChipAnnotationData2), [Data3](https://github.com/misdake/ChipAnnotationData3)
- Image processor: <https://github.com/misdake/ChipAnnotationTool>
