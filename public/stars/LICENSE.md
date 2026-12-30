# The real stars

`hipparcos.bin` holds position, brightness and colour of 118,216 stars from the **Hipparcos catalogue**.

**Credit: ESA** (European Space Agency), [The Hipparcos and Tycho Catalogues](https://www.cosmos.esa.int/web/hipparcos/catalogues),
ESA SP-1200, 1997.

**Licence: [CC BY-NC 3.0 IGO](https://creativecommons.org/licenses/by-nc/3.0/igo/).** This file is not under the MIT licence of the
code. You may copy and change it with this credit, but **not for commercial purposes**. To use the app commercially, take the file out
(the sky "Invented stars" works without it) or ask ESA for a licence. ESA does not endorse this app.

**Changes.** The numbers come from `stars.14.json` in [d3-celestial](https://github.com/ofrohn/d3-celestial) 0.7.35, which took them from XHIP,
an extended compilation of the catalogue (Anderson and Francis 2012, [V/137D](https://cdsarc.cds.unistra.fr/viz-bin/cat/V/137D)).
`scripts/stars/build_stars.py` rounded them to six bytes per star and sorted them by brightness. The 1,279 stars without
a colour got a typical one.

d3-celestial is under this licence:

Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
