# Sources

What the worlds rest on. The column **Checked** says how far each source was looked at when these pages
were written (December 2026):

- **read**: the passage that is used was read and compared with the code.
- **summary**: only an abstract, a summary or a catalogue entry was read.
- **found**: it exists under this title. Its content was not read, and the statement rests on what is
  generally said about it.

## Papers

| Source                                                                                                                                                                                                                                                                                                                 | Used for                                                                                                                                                       | Checked |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| <a id="weeks2002"></a>J. Weeks, _Real-time rendering in curved spaces_, IEEE Computer Graphics and Applications 22(6), 90–99, 2002 ([PDF](https://page.math.tu-berlin.de/~sullivan/L/03W/Vis/curved-sp.pdf))                                                                                                           | Drawing S³ and H³ with ordinary graphics cards; two passes for S³. The app's own matrix and depth differ from the paper's                                      | read    |
| <a id="coulon2020"></a>R. Coulon, E. Matsumoto, H. Segerman, S. Trettel, _Ray-marching Thurston geometries_, 2020 ([arXiv:2010.15801](https://arxiv.org/abs/2010.15801))                                                                                                                                               | Nil and Sol: flow in the moving frame, teleporting at the walls. The app's lattice in Sol is another one                                                       | read    |
| <a id="seifert1933"></a>C. Weber, H. Seifert, _Die beiden Dodekaederräume_, Mathematische Zeitschrift 37, 237–253, 1933 ([summary](https://en.wikipedia.org/wiki/Seifert%E2%80%93Weber_space))                                                                                                                         | The gluings by 1/10 and 3/10 of a turn, and the angle of 72°                                                                                                   | summary |
| <a id="barrow2001"></a>J. Barrow, J. Levin, _The twin paradox in compact spaces_, 2001 ([arXiv:gr-qc/0101014](https://arxiv.org/abs/gr-qc/0101014))                                                                                                                                                                    | The preferred frame of a closed space. Background, not used in the code                                                                                        | read    |
| <a id="visser2007"></a>M. Visser, _The Kerr spacetime: a brief introduction_, 2007 ([arXiv:0706.0622](https://arxiv.org/abs/0706.0622))                                                                                                                                                                                | Confirms the Kerr–Schild metric in `kerr.ts`, which came from gr_raytracer                                                                                     | read    |
| <a id="carter1968"></a>B. Carter, _Global structure of the Kerr family of gravitational fields_, Physical Review 174, 1559, 1968                                                                                                                                                                                       | Carter's constant                                                                                                                                              | found   |
| <a id="mino2003"></a>Y. Mino, _Perturbative approach to an orbital evolution around a supermassive black hole_, 2003 ([arXiv:gr-qc/0302075](https://arxiv.org/abs/gr-qc/0302075))                                                                                                                                      | Mino time. The paper writes K for Q + (L − aE)²                                                                                                                | read    |
| <a id="bardeen1972"></a>J. Bardeen, W. Press, S. Teukolsky, _Rotating black holes: locally nonrotating frames, energy extraction, and scalar synchrotron radiation_, Astrophysical Journal 178, 347, 1972 ([record](https://ui.adsabs.harvard.edu/abs/1972ApJ...178..347B/abstract))                                   | Radii of the ISCO and of the light orbit. The tests check known values                                                                                         | found   |
| <a id="page1974"></a>D. Page, K. Thorne, _Disk-accretion onto a black hole_, Astrophysical Journal 191, 499, 1974                                                                                                                                                                                                      | Flux of the disc. The formula in the code was checked by integrating the law numerically, not against the paper's text                                         | found   |
| <a id="li2005"></a>L.-X. Li, E. Zimmerman, R. Narayan, J. McClintock, _Multitemperature blackbody spectrum of a thin accretion disk around a Kerr black hole_, 2005 ([arXiv:astro-ph/0411583](https://arxiv.org/abs/astro-ph/0411583))                                                                                 | Limb darkening (eq. D20); what the disc leaves out                                                                                                             | read    |
| <a id="buchdahl1959"></a>H. Buchdahl, _General relativistic fluid spheres_, Physical Review 116, 1027, 1959 ([record](https://link.aps.org/doi/10.1103/PhysRev.116.1027))                                                                                                                                              | A star can not be smaller than 9/4 M                                                                                                                           | found   |
| <a id="james2015a"></a>O. James, E. von Tunzelmann, P. Franklin, K. Thorne, _Visualizing Interstellar's wormhole_, American Journal of Physics 83, 2015 ([arXiv:1502.03809](https://arxiv.org/abs/1502.03809))                                                                                                         | Both shapes of the wormhole (eqs. 1, 2 and 5), leaving gravity out                                                                                             | read    |
| <a id="james2015b"></a>The same authors, _Gravitational lensing by spinning black holes in astrophysics, and in the movie Interstellar_, Classical and Quantum Gravity 32, 065001, 2015 ([arXiv:1502.03808](https://arxiv.org/abs/1502.03808))                                                                         | Stars as points, brightened by how much a bundle of rays is squeezed. The app does it with ray differentials                                                   | read    |
| <a id="ellis1973"></a>H. Ellis, _Ether flow through a drainhole_, Journal of Mathematical Physics 14, 104, 1973                                                                                                                                                                                                        | Origin of the Ellis wormhole, as cited by James et al.                                                                                                         | found   |
| <a id="schuler2012"></a>C. Schüler, _An approximation to the Chapman grazing-incidence function for atmospheric scattering_, GPU Pro 3, 2012 ([record](https://www.taylorfrancis.com/chapters/edit/10.1201/b11642-11/approximation-chapman-grazing-incidence-function-atmospheric-scattering-christian-schu%C2%A8ler)) | How much air sunlight crosses on its way to a point                                                                                                            | found   |
| <a id="penrose1959"></a>R. Penrose, _The apparent shape of a relativistically moving sphere_, Proceedings of the Cambridge Philosophical Society 55, 1959 ([summary](https://math.ucr.edu/home/baez/physics/Relativity/SR/penrose.html))                                                                               | Fast things look turned, not flattened                                                                                                                         | summary |
| <a id="terrell1959"></a>J. Terrell, _Invisibility of the Lorentz contraction_, Physical Review 116, 1041, 1959 (same summary)                                                                                                                                                                                          | The same                                                                                                                                                       | summary |
| <a id="weiskopf2001"></a>D. Weiskopf, _Visualization of four-dimensional spacetimes_, thesis, Tübingen, 2001 ([PDF](https://bibliographie.uni-tuebingen.de/xmlui/bitstream/handle/10900/48159/pdf/01dissertation.pdf))                                                                                                 | The fifth power of the Doppler factor (eq. 4.8, where D is the inverse of ours); ordinary shadow methods leave out light delay and contraction (section 5.1.3) | read    |
| <a id="wyman2013"></a>C. Wyman, P.-P. Sloan, P. Shirley, _Simple analytic approximations to the CIE XYZ color matching functions_, Journal of Computer Graphics Techniques, 2013 ([page](https://research.nvidia.com/labs/rtr/publication/wyman2013simple/))                                                           | From spectrum to colour. The numbers in `blackbody.ts` are those of its table 1                                                                                | read    |
| <a id="downs2001"></a>L. Downs, T. Möller, C. Séquin, _Occlusion horizons for driving through urban scenery_, Symposium on Interactive 3D Graphics, 2001 ([record](https://lup.lub.lu.se/record/747790))                                                                                                               | Leaving out what houses hide                                                                                                                                   | summary |
| <a id="runions2007"></a>A. Runions, B. Lane, P. Prusinkiewicz, _Modeling trees with a space colonization algorithm_, 2007 ([PDF](https://www.algorithmicbotany.org/papers/colonization.egwnp2007.pdf))                                                                                                                 | How trees grow, and the formula for the thickness of branches                                                                                                  | read    |
| <a id="shinozaki1964"></a>K. Shinozaki and others, _A quantitative analysis of plant form: the pipe model theory_, Japanese Journal of Ecology 14, 97–105, 1964 ([record](https://www.jstage.jst.go.jp/article/seitai/14/3/14_KJ00001775191/_article))                                                                 | Origin of the pipe model, as cited by Runions et al.                                                                                                           | found   |
| <a id="cook2007"></a>R. Cook, J. Halstead, M. Planck, D. Ryu, _Stochastic simplification of aggregate detail_, SIGGRAPH 2007 ([PDF](https://graphics.pixar.com/library/StochasticSimplification/paper.pdf))                                                                                                            | Fewer, larger leaves far away                                                                                                                                  | read    |

## Data

**<a id="sunlight"></a>Sunlight.** ASTM G173-03, the reference spectrum of the sun at the ground: air mass 1.5, sun
48.19° from the vertical, made with the model SMARTS 2.9.2
([description](https://rredc.nrel.gov/solar/spectra/am1.5/)). Taken from the file `ASTMG173.csv` that the
Python package pvlib ships, and turned into `src/relativity/sunlight.json` by
`scripts/relativity/build_sunlight.py`.

**<a id="gr_raytracer"></a>[gr_raytracer](https://github.com/mdreem/gr_raytracer).** The reference program. From
it come the form of the Kerr metric, the groups and gluings of the closed spaces with their
orientation, the stereographic chart of S³, the way from spectrum to colour, and the simple figure.

## Assets

| What                                | From                                                                                                                         | Licence                                                  | Made by                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------- |
| People and their walks              | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), commit 0943055                                      | MIT ([text](../public/people/LICENSE.md))                | `scripts/people/build_people.py`       |
| Leaves and bark                     | [EZ-Tree](https://github.com/dgreenheck/ez-tree) 1.1.0                                                                       | MIT ([text](../public/scenery/LICENSE.md))               | `scripts/scenery/build_materials.py`   |
| <a id="planet-maps"></a>The planet  | NASA's maps (Blue Marble, night lights, height, water), from [three-globe](https://github.com/vasturiano/three-globe) 2.45.7 | Public domain, MIT ([text](../public/planet/LICENSE.md)) | `scripts/planet/build_earth.py`        |
| Walls, roofs, grass, doors, windows | Painted by a program                                                                                                         | this project                                             | `scripts/scenery/build_materials.py`   |
| Streets, city walls, cars           | Painted by a program ([note](../public/city/LICENSE.md))                                                                     | this project                                             | `scripts/city/build_materials.py`      |
| Simple figure                       | gr_raytracer's character                                                                                                     | see gr_raytracer                                         | `scripts/character/build_character.py` |
| Preview pictures in the gallery     | Screenshots of this app                                                                                                      | this project                                             |                                        |

The page itself credits the first three in the gallery and on each world's About card
(`src/shell/credits.ts`).

## Estimated numbers

These were chosen as typical values when the city was built, and have **no** single source. Measured
curves would replace them.

| Material       | Infrared | Ultraviolet | Temperature (K) |
| -------------- | -------- | ----------- | --------------- |
| leaves         | 6        | 0.5         | 297             |
| bark           | 2        | 0.5         | 299             |
| brick          | 1.8      | 0.4         | 301             |
| paint          | 0.95     | 0.12        | 300             |
| stone, plaster | 1.2      | 0.7         | 301             |
| asphalt        | 1.4      | 0.8         | 310             |
| glass          | 0.8      | 0.8         | 297             |
| cloth          | 2.5      | 0.5         | 301             |

Infrared and ultraviolet are multiples of the visible brightness (`MATERIAL_BANDS` in
`src/relativity/spectrum.ts`). For two of them the direction was checked afterwards: healthy leaves are dark
in blue and red and bright from 0.7 to 1.3 µm
([lesson of Humboldt State University](https://gsp.humboldt.edu/olm/Courses/GSP_216/online/lesson3/reflectance.html)),
and white paint with titanium dioxide absorbs strongly below 400 nm
([Lawrence Berkeley National Laboratory](https://coolcolors.lbl.gov/LBNL-Pigment-Database/assets/LBNL-commentary/white.pdf)).
Neither gives the numbers in the table.

Other estimates: beyond about 2.7 µm everything reflects 7 % and so glows with an emissivity of 0.93; the
clear sky overhead is as warm as 255 K; shade gets 60 % of its light from the sky.
