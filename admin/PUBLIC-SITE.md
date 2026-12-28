# Public Vyapaar site

The landing page and merchant pages use the shared navigation, icons and public.css. Sign-in at /login and the signed-out state at /console share the same form. The dashboard at /demo uses in-memory fixtures.

## Preview and hosting

- /#preview walks through a sample order without sending any requests.
- /store/_preview is a six-product sample store. The underscore prevents collisions with normalised merchant slugs.
- /store lists published shops. /store?shop=ID and /store?slug=NAME load the current catalogue from the public API. The Next.js server also supports /store/NAME. For static exports the registration form shows the query version because an exported site cannot create a file for every future shop.
- /resources/videos uses the existing three-minute demo, with chapter navigation. Pricing and legal pages retain their provisional status.

## Artwork

The built-in image generation tool supplied the two illustrative photos. No fallback CLI was used. Matching WebP files and the converted, existing market-hero.png are under admin/public/market. The grocery icons come from the Android app, and the video is Vyapaar-Jury-Demo.mp4. Font licences are included with the fonts.

**admin/public/market/merchant.webp**

A single beautifully composed editorial hero photograph for an Indian neighbourhood shop website. Square 1:1 photograph, full bleed. A cheerful authentic Indian kirana shopkeeper, a handsome approachable man in his late thirties with wavy black hair and neat short beard, smiling genuinely and looking straight at the viewer, wearing a warm ochre mustard rolled-sleeve shirt with a dark forest-green canvas apron. He is behind his shop counter with his hands resting on a wooden crate of abundant fresh ripe red tomatoes and leafy coriander. Medium waist-up portrait, centrally framed with eyes at 37 percent height, some headroom, arms visible. Colourful orderly shelf rows of dry grocery jars, grains in glass jars, packets, an old-fashioned brass scale and small hanging greenery in the softly defocused background, lived-in Indian neighbourhood grocery interior. The photo is rich, joyful, real and warm, golden natural side light from a shop entrance to the left, radiant greens, orange and tomato reds. Premium art-directed small business portrait, true skin texture, natural film grain, fine details, gently shallow depth of field, no blown highlights. No text, no logos or graphics, no UI, no signage, no watermark, no writing on clothing.

**admin/public/market/pickup.webp**

A single realistic editorial photograph for an Indian small business product demo. Square photo, medium shot with some space around both subjects, capturing a friendly local grocer in his forties wearing a soft teal cotton shirt in a tiny neighbourhood kirana shop in Jammu, passing a small open plain kraft paper bag containing a simple rectangular loaf of packaged sliced bread to a young adult Indian woman in a warm saffron kurta. She's standing at the counter in three-quarter profile, smiling as she accepts the bag. Their eye lines meet. A shallow bin of potatoes at one edge of the wooden counter, softly out-of-focus rows of grocery packets and jars behind, daylight across their faces from the shop entrance. Warm natural film colours, documentary 35mm camera, genuine candid moment, ordinary lived-in environment. Keep faces and bag inside center 80%, hands relaxed and believable, no writing, graphics, logos or overlays.

## Shop-specific photography

Each business page uses its own editorial image. The built-in image generation tool produced the following illustrative scenes. They are served as local WebP files.

**admin/public/market/kirana.webp**

One premium natural editorial photograph for a merchant website, wide landscape 3:2 aspect ratio, full-bleed image. Indian neighbourhood kirana, intimate waist-up portrait of a middle aged Indian woman proprietor wearing a plum printed kurta with her hair tied back. She is weighing out yellow lentils into a paper pouch for an unseen regular. She looks up with a relaxed smile, natural afternoon light, jars of pulses and neatly stacked packets behind, warm ochre and faded brick-red hues. Focus on her face and the shop scales close to centre, ample headroom. Authentic India, beautiful natural textures, true skin tones, candid 35mm photography. No overlays, no lettering, no visible brand marks, no readable text, no watermark, no graphic elements, no collage.

**admin/public/market/grocery.webp**

One premium natural editorial photograph for a merchant website, wide landscape 3:2 aspect ratio, full-bleed image. A vibrant close, oblique overhead view of wooden crates of diverse fresh produce being sorted for a street-side Indian greengrocer. A realistic pair of hands gently places a bunch of leafy carrots on a mound of purple eggplant. Radish, limes, and green chillies in gorgeous contrasting green and aubergine tones, silver bowl scales to one side. Early hazy morning light; abundant and tactile. No faces. Authentic India, beautiful natural textures, true skin tones, candid 35mm photography. No overlays, no lettering, no visible brand marks, no readable text, no watermark, no graphic elements, no collage.

**admin/public/market/supermarket.webp**

One premium natural editorial photograph for a merchant website, wide landscape 3:2 aspect ratio, full-bleed image. An independent contemporary Indian supermarket, an Indian male employee in his twenties, blue collared shirt and indigo apron, scanning a packaged product with a small handheld barcode scanner in a neat softly illuminated aisle of colourful products. A shopping trolley in the mid-ground. Clear blue ceiling fixtures, airy cool light. Three-quarter wide candid shot at chest level. The employee is near the centre, face in profile, not looking at the lens. Authentic India, beautiful natural textures, true skin tones, candid 35mm photography. No overlays, no lettering, no visible brand marks, no readable text, no watermark, no graphic elements, no collage.

**admin/public/market/local.webp**

One premium natural editorial photograph for a merchant website, wide landscape 3:2 aspect ratio, full-bleed image. An independent Indian neighbourhood homeware shop, no food, no groceries. In the centre a thoughtful young Indian woman in a terracotta linen kurta at work folding a beautiful block-printed textile next to a collection of artisan ceramic cups and glazed blue, ochre and pink pottery for sale. Warm daylight, terracotta plaster wall, beautiful wooden shelves, tactile colours and natural shadows. Casual candid documentary moment, waist up, head fully in frame. Authentic India, beautiful natural textures, true skin tones, candid 35mm photography. No overlays, no lettering, no visible brand marks, no readable text, no watermark, no graphic elements, no collage.

**admin/public/market/branches.webp**

One premium natural editorial photograph for a merchant website, wide landscape 3:2 aspect ratio, full-bleed image. A cinematic street photograph from slightly above pedestrian eye level of a lively Indian neighbourhood market row at blue hour with adjacent brightly lit shops, green and blue striped shop awnings, glowing windows, one parked scooter, some small distant adult shoppers on the pavement. Architectural layers and depth with a few leafy tree branches on top. Warm amber meets deep cobalt, a sense of place. No legible signage. Authentic India, beautiful natural textures, true skin tones, candid 35mm photography. No overlays, no lettering, no visible brand marks, no readable text, no watermark, no graphic elements, no collage.

## Homepage gallery and panels

The built-in image generation tool supplied these five illustrative photographs. The site serves local WebP copies. The gallery features a grocer, a florist and a baker, and each shop task below has a separate image.

**admin/public/market/florist.webp**

Single square composition 1:1 full-bleed professional photograph. Candid warmly lit portrait of a young Indian flower shop owner in a turquoise blue kurta in her little flower shop in India. She is tying a bundle of vivid yellow and orange marigolds at the counter while smiling towards the camera. Show a sense of place with buckets of flowers and hanging garlands in the background, soft green and orange bokeh. Frame her waist-up centered, with ample headroom and her eyes one third from the top, include her hands gently holding the flowers. Editorial photography, natural colours, morning daylight, honest textures. No text, no labels, no packaging logos, no watermark, no illustration, no overlay, no collage.

**admin/public/market/baker.webp**

Single square composition 1:1 full-bleed professional photograph. Portrait of an Indian man in his early 40s with salt-and-pepper beard wearing a white cotton shirt and a deep indigo apron, in his small neighbourhood Indian bakery. Warm and softly sunlit shelves full of golden loaves behind. He is standing behind a wooden counter placing a freshly baked crusty brown loaf on a cutting board, looking down at the loaf with a relaxed smile. Waist up, ample headroom, centered composition, include his hands. Natural 50mm editorial photography, true skin tones, cinematic, heartwarming. No text, no labels, no packaging logos, no watermark, no illustration, no overlay, no collage.

**admin/public/market/stocking.webp**

Single landscape 3:2 full-bleed professional photograph. Indian neighbourhood shop product inventory. Cinematic close-up still life of tall ribbed wooden shelving filled with a neat row of large clear glass jars and silver lids containing red lentils, yellow chana dal, black beans, mung beans, almonds and grains, a shopkeeper's hand reaching from the right to straighten one jar. No face. Subject centered in the upper middle. Slight side perspective, rich muted green shop walls, atmospheric amber natural shop light from side, Indian grocery shop context, gently blurred dark foreground at bottom third. Authentic editorial photography, satisfying fine detail. No text, no labels, no packaging logos, no watermark, no illustration, no overlay, no collage.

**admin/public/market/catalogue.webp**

Single landscape 3:2 full-bleed professional photograph. Bird's eye view of a beautiful flat lay arrangement of half a dozen varieties of neatly stacked fresh produce in colourful rich organized triangular patches on deep blue painted wooden shop counter at an Indian market. Yellow lemons, cherry tomatoes, green leaves, sliced figs, orange carrots. Vivid, fresh market colours, tactile, soft beautiful diagonal shadows. A few imperfect leaves. No humans, no hands. Magazine quality editorial photography. No text, no labels, no packaging logos, no watermark, no illustration, no overlay, no collage.

**admin/public/market/packing.webp**

Single landscape 3:2 full-bleed professional photograph. Candid close-up editorial photograph of an Indian shop worker in a dark green cotton apron from chest to waist, packing a bunch of leafy greens and a long loaf of bread into a full kraft paper bag of fresh groceries on a warm wooden shop counter. Beautiful defined brown paper handles. Place the bag and the shopkeeper's hands in the centre of the shot. Shallow focus, intimate and warm sunlight, beautifully blurred teal-green small Indian shop interior shelves behind. No face in frame. No text, no labels, no packaging logos, no watermark, no illustration, no overlay, no collage.
